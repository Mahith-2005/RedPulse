import { useState, useEffect, useCallback, Suspense, lazy } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { connectSocket, api, timeSince, canDonorDonateToRecipient } from './lib.js';
import LoginPage from './components/LoginPage.jsx';
import Sidebar from './components/Sidebar.jsx';
import DashboardPage from './components/DashboardPage.jsx';
import RequestsPage from './components/RequestsPage.jsx';
import DonorsPage from './components/DonorsPage.jsx';
import BloodStockPage from './components/BloodStockPage.jsx';
import PredictionsPage from './components/PredictionsPage.jsx';
import ApprovalsPage from './components/ApprovalsPage.jsx';
import DonorPortalPage from './components/DonorPortalPage.jsx';
import EmergencyModal from './components/EmergencyModal.jsx';
import GlobalSpotlight from './components/GlobalSpotlight.jsx';
import AiAdvisor from './components/AiAdvisor.jsx';
import ErrorBoundary from './components/ErrorBoundary.jsx';
import DonorTrackingModal from './components/DonorTrackingModal.jsx';

// ── Toast System ────────────────────────────────────────────
let toastId = 0;
function useToasts() {
  const [toasts, setToasts] = useState([]);
  const addToast = useCallback((title, body, type = '', duration = 7000, meta = null) => {
    const id = ++toastId;
    setToasts(t => [...t, { id, title, body, type, duration, meta }]);
    // Emergency alerts remain persistent until accepted/delivered or dismissed by admin!
    if (type !== 'emergency') {
      setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), duration);
    }
  }, []);
  const removeToast = useCallback((id) => {
    setToasts(t => t.filter(x => x.id !== id));
  }, []);
  return { toasts, addToast, removeToast };
}

export default function App() {
  const [user, setUser] = useState(null);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isReady, setIsReady] = useState(false);
  
  const [activeRole, setActiveRole] = useState('ADMIN');
  const [pendingCount, setPendingCount] = useState(0);
  const [page, setPage] = useState('dashboard');
  const [connected, setConnected] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [emergencyPrefill, setEmergencyPrefill] = useState(null);
  const [showBroadcast, setShowBroadcast] = useState(false);
  const [activeTrackingRequest, setActiveTrackingRequest] = useState(null);
  
  const [requests, setRequests] = useState([]);
  const [donors, setDonors] = useState([]);
  const [hospitals, setHospitals] = useState([]);
  const [stats, setStats] = useState(null);
  const [tracking, setTracking] = useState(null);
  
  const { toasts, addToast, removeToast } = useToasts();

  const handleAcceptAndTrack = async (req) => {
    try {
      await api.respondToRequest(req.id, 'ACCEPTED');
      setRequests(p => p.map(r => r.id === req.id ? { ...r, status: 'MATCHED', donor_name: user?.name || 'Verified Volunteer' } : r));
      addToast('DISPATCH ACCEPTED', `You have accepted mission for ${req.hospital_name || 'Hospital'}. Navigation active!`, 'success');
    } catch (e) {
      console.warn('Accept alert error:', e.message);
    }
    setActiveTrackingRequest(req);
  };

  const handleLogout = () => {
    localStorage.removeItem('rp_token');
    localStorage.removeItem('rp_user_id');
    setIsAuthenticated(false);
    setUser(null);
    setRequests([]);
    setTracking(null);
    window.location.reload(); 
  };

  const handleLoginSuccess = (userData) => {
    setUser(userData);
    setIsAuthenticated(true);
    const assignedRole = userData?.role === 'DONOR' ? 'DONOR' : userData?.role === 'HOSPITAL' ? 'HOSPITAL' : 'ADMIN';
    setActiveRole(assignedRole);
    localStorage.setItem('rp_role', assignedRole);
    if (userData?.name) localStorage.setItem('rp_user_name', userData.name);
    if (assignedRole === 'DONOR') setPage('donor_portal');
    else setPage('dashboard');
  };

  useEffect(() => {
    const savedTheme = localStorage.getItem('rp_theme') || 'light';
    document.documentElement.setAttribute('data-theme', savedTheme);
  }, []);

  useEffect(() => {
    async function checkSession() {
      const token = localStorage.getItem('rp_token');
      if (!token) {
        setIsReady(true);
        return;
      }
      
      try {
        const [reqs, hosps, dons, st, pend] = await Promise.all([
          api.getRequests().catch(() => []),
          api.getAllHospitals().catch(() => []),
          api.getDonors().catch(() => []),
          api.getStats().catch(() => null),
          api.getPendingRegistrations().catch(() => []),
        ]);
        
        const savedRole = localStorage.getItem('rp_role') || 'ADMIN';
        setActiveRole(savedRole);

        let currentUser = null;
        if (savedRole === 'DONOR') {
          currentUser = dons.find(d => d.user_id === localStorage.getItem('rp_user_id')) || dons[0] || {
            id: localStorage.getItem('rp_user_id'),
            name: localStorage.getItem('rp_user_name') || 'Verified Volunteer Donor',
            role: 'DONOR',
          };
          setPage('donor_portal');
        } else {
          currentUser = hosps.find(h => h.user_id === localStorage.getItem('rp_user_id')) || hosps[0] || {
            id: '00000000-0000-0000-0000-000000000000',
            name: savedRole === 'ADMIN' ? 'System Administrator' : 'Authorized Hospital',
            lat: 19.076,
            lng: 72.8777,
            role: savedRole,
          };
          setPage('dashboard');
        }
        setUser(currentUser);
        
        setRequests(reqs);
        setHospitals(hosps);
        setDonors(dons);
        setStats(st);
        if (pend) setPendingCount(pend.length);
        setIsAuthenticated(true);
      } catch (err) {
        console.warn('[BOOT] Session invalid:', err.message);
        localStorage.removeItem('rp_token');
        localStorage.removeItem('rp_role');
        localStorage.removeItem('rp_user_name');
      } finally {
        setIsReady(true);
      }
    }
    checkSession();
  }, [isAuthenticated]);

  useEffect(() => {
    if (!isAuthenticated) return;
    
    const sock = connectSocket(() => setConnected(true));
    sock.on('disconnect', () => setConnected(false));
    
    sock.on('request_update', ({ requestId, status, ...rest }) => {
      setRequests(prev => prev.map(r => r.id === requestId ? { ...r, status, ...rest } : r));
      if (status === 'MATCHED' || status === 'FULFILLED' || status === 'CANCELLED') {
        // Clear resolved emergency alerts
        setToasts(prev => prev.filter(t => t.meta?.requestId !== requestId));
      }
    });

    sock.on('emergency_alert', (d) => {
      // Biological Blood Compatibility Check: donors only receive alerts for blood types they can safely donate to
      if (activeRole === 'DONOR') {
        const donorBg = user?.blood_group || user?.bloodGroup || 'O+';
        if (!canDonorDonateToRecipient(donorBg, d.bloodGroup)) {
          return; // Medically incompatible donor — do not notify
        }
      }
      addToast(`${d.urgency} EMERGENCY BROADCAST`, `${d.hospitalName} needs ${d.bloodGroup}`, 'emergency', 0, { requestId: d.requestId, bloodGroup: d.bloodGroup });
    });

    sock.on('blood_stock_update', ({ hospitalId, stock }) => {
      setHospitals(prev => prev.map(h => 
        h.id === hospitalId ? { ...h, blood_stock: stock } : h
      ));
    });

    sock.on('tracking_update', (d) => setTracking(d));

    sock.on('request_alert', (d) => {
      if (activeRole === 'DONOR' && !d.isInStock) {
        const donorBg = user?.blood_group || user?.bloodGroup || 'O+';
        if (!canDonorDonateToRecipient(donorBg, d.bloodGroup)) {
          return; // Incompatible donor
        }
      }
      const title = d.isInStock ? 'STOCK VERIFIED' : 'EMERGENCY BROADCAST';
      const body = d.isInStock ? `Delivered ${d.bloodGroup}` : `${d.hospitalName || 'Sector Hospital'} broadcasting for ${d.bloodGroup}`;
      addToast(title, body, d.isInStock ? 'success' : 'emergency', d.isInStock ? 7000 : 0, { bloodGroup: d.bloodGroup }); 
    });

    // ── Silent Refresh Protocol ─────────────────────────────
    // Perpetual 10-second sync cycle for all tactical data
    const syncInterval = setInterval(async () => {
      try {
        const [reqs, dons, st] = await Promise.all([
          api.getRequests().catch(() => requests),
          api.getDonors().catch(() => donors),
          api.getStats().catch(() => stats)
        ]);
        setRequests(reqs);
        setDonors(dons);
        setStats(st);
      } catch (err) {
        console.warn('[SILENT_SYNC] Refresh protocol failed');
      }
    }, 10000);

    return () => {
      sock.disconnect();
      clearInterval(syncInterval);
    };
  }, [isAuthenticated, addToast]);

  if (!isReady) {
    return (
      <div style={{ background: '#04050a', height: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', color: '#fff', gap: 16 }}>
        <div className="pulse-icon" style={{ fontSize: 40, animation: 'pulse 2s infinite' }}></div>
        <div style={{ fontSize: 14, fontWeight: 800, letterSpacing: 4, opacity: 0.5 }}>BOOTING MATRIX...</div>
      </div>
    );
  }

  if (!isAuthenticated) return <LoginPage onLoginSuccess={handleLoginSuccess} />;

  const activeEmergency = requests.find(r => r.status === 'MATCHING');
  const donorBg = user?.blood_group || user?.bloodGroup || 'O+';
  const isDonorCompatible = activeEmergency ? canDonorDonateToRecipient(donorBg, activeEmergency.blood_group) : false;
  const shouldShowEmergencyBanner = activeEmergency && (activeRole !== 'DONOR' || isDonorCompatible);

  return (
      <div className="layout">
        <GlobalSpotlight />
        <Sidebar 
          page={page} 
          setPage={setPage} 
          connected={connected} 
          user={user}
          activeRole={activeRole}
          pendingCount={pendingCount}
          onLogout={handleLogout}
        />
        
        <main className="main-content">
          {/* Persistent Emergency Alert HUD Banner — stays visible until accepted or fulfilled */}
          {shouldShowEmergencyBanner && activeEmergency && (
            <motion.div
              initial={{ opacity: 0, y: -12 }}
              animate={{ opacity: 1, y: 0 }}
              style={{
                marginBottom: 20,
                background: 'linear-gradient(90deg, rgba(255, 26, 60, 0.16) 0%, rgba(255, 26, 60, 0.06) 100%)',
                border: '1px solid rgba(255, 26, 60, 0.5)',
                borderRadius: '16px',
                padding: '16px 20px',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 14,
                boxShadow: '0 8px 30px rgba(255, 26, 60, 0.2)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                <div style={{
                  width: 12,
                  height: 12,
                  borderRadius: '50%',
                  background: 'var(--red)',
                  boxShadow: '0 0 14px var(--red)',
                  animation: 'pulse 1.2s infinite',
                }} />
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span style={{ fontSize: '10px', fontFamily: 'monospace', fontWeight: 900, color: 'var(--red-bright)', letterSpacing: '0.08em' }}>
                      ACTIVE EMERGENCY BROADCAST // PERSISTENT NOTIFICATION
                    </span>
                    <span style={{ fontSize: '10px', padding: '1px 6px', borderRadius: '4px', background: 'rgba(255,26,60,0.2)', color: 'var(--red)', fontWeight: 800 }}>
                      {activeEmergency.urgency}
                    </span>
                  </div>
                  <div style={{ fontSize: '15px', fontWeight: 900, color: 'var(--text-primary)', marginTop: 2 }}>
                    {activeEmergency.hospital_name || 'Hospital Facility'} requires{' '}
                    <span style={{ color: 'var(--red)' }}>
                      {activeEmergency.units_needed || 1} Unit(s) of {activeEmergency.blood_group}
                    </span>
                  </div>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: 2 }}>
                    Location: {activeEmergency.hospital_address || 'Sector Node'} • Created {timeSince(activeEmergency.created_at)} • Stays active until matched or delivered
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                {activeRole === 'DONOR' && (
                  <button
                    type="button"
                    onClick={() => handleAcceptAndTrack(activeEmergency)}
                    style={{
                      padding: '10px 22px',
                      borderRadius: '10px',
                      background: 'var(--green)',
                      color: '#040e1e',
                      fontWeight: 900,
                      fontSize: '12px',
                      border: 'none',
                      cursor: 'pointer',
                      boxShadow: '0 4px 16px rgba(0, 242, 173, 0.4)',
                    }}
                  >
                    Accept & Navigate to Hospital
                  </button>
                )}

                {activeRole === 'ADMIN' && (
                  <>
                    <button
                      type="button"
                      onClick={() => setPage('dashboard')}
                      style={{
                        padding: '8px 14px',
                        borderRadius: '8px',
                        background: 'transparent',
                        border: '1px solid var(--blue)',
                        color: 'var(--blue)',
                        fontWeight: 800,
                        fontSize: '11px',
                        cursor: 'pointer',
                      }}
                    >
                      Inspect Matrix
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await api.cancelRequest(activeEmergency.id);
                          setRequests(p => p.map(r => r.id === activeEmergency.id ? { ...r, status: 'CANCELLED' } : r));
                          addToast('BROADCAST CANCELLED', 'Admin terminated active emergency broadcast', 'normal');
                        } catch (err) {
                          addToast('CANCELLATION FAILED', err.message, 'error');
                        }
                      }}
                      style={{
                        padding: '8px 14px',
                        borderRadius: '8px',
                        background: 'rgba(255, 26, 60, 0.15)',
                        border: '1px solid var(--red)',
                        color: 'var(--red)',
                        fontWeight: 800,
                        fontSize: '11px',
                        cursor: 'pointer',
                      }}
                      title="Only Administrator can modify/cancel active emergency broadcast"
                    >
                      Cancel Broadcast (Admin Override)
                    </button>
                  </>
                )}
              </div>
            </motion.div>
          )}

          <ErrorBoundary>
            <AnimatePresence mode="wait">
              <motion.div 
                key={`${page}-${activeRole}`} 
                initial={{ opacity: 0, y: 10 }} 
                animate={{ opacity: 1, y: 0 }} 
                exit={{ opacity: 0, y: -10 }} 
                transition={{ duration: 0.3 }}
                style={{ display: 'flex', flexDirection: 'column', gap: 32 }}
              >
                {page === 'dashboard' && (
                  <DashboardPage 
                    requests={requests} 
                    stats={stats} 
                    tracking={tracking} 
                    onTrigger={() => setShowModal(true)} 
                  />
                )}
                {page === 'approvals' && (
                  <ApprovalsPage 
                    onApproved={async () => {
                      const [p, d] = await Promise.all([
                        api.getPendingRegistrations().catch(() => []),
                        api.getDonors().catch(() => []),
                      ]);
                      setPendingCount(p ? p.length : 0);
                      setDonors(d || []);
                      addToast('ACCESS GRANTED', 'Volunteer approved & credentials activated via AWS SES', 'normal');
                    }}
                  />
                )}
                {page === 'donor_portal' && (
                  <DonorPortalPage 
                    user={user} 
                    requests={requests} 
                    hospitals={hospitals} 
                  />
                )}
                {page === 'requests' && <RequestsPage requests={requests} onTrigger={() => { setEmergencyPrefill(null); setShowModal(true); }} />}
                {page === 'donors' && (
                  <DonorsPage 
                    donors={donors} 
                    onDonorCreated={(d) => setDonors(p => [d, ...p])} 
                    onDonorUpdated={(updated) => setDonors(p => p.map(d => d.id === updated.id ? { ...d, ...updated } : d))}
                    onDonorDeleted={(id) => setDonors(p => p.filter(d => d.id !== id))}
                  />
                )}
                {page === 'stock' && (
                  <BloodStockPage 
                    hospitals={hospitals} 
                    activeRole={activeRole}
                    onHospitalStockUpdated={(hospitalId, newStock) => {
                      setHospitals(prev => prev.map(h => h.id === hospitalId ? { ...h, blood_stock: newStock } : h));
                    }}
                    onHospitalCreated={(newHosp) => {
                      setHospitals(prev => [newHosp, ...prev]);
                      addToast('FACILITY REGISTERED', `${newHosp.name} successfully joined network`, 'normal');
                    }}
                    onHospitalUpdated={(updated) => {
                      setHospitals(prev => prev.map(h => h.id === updated.id ? { ...h, ...updated } : h));
                      addToast('FACILITY UPDATED', `${updated.name} parameters updated`, 'normal');
                    }}
                    onHospitalDeleted={(id) => {
                      setHospitals(prev => prev.filter(h => h.id !== id));
                      addToast('FACILITY REMOVED', 'Facility deregistered from sector', 'normal');
                    }}
                  />
                )}
                {page === 'predict' && <PredictionsPage user={user} />}
              </motion.div>
            </AnimatePresence>
          </ErrorBoundary>
        </main>

        {showModal && (
          <EmergencyModal 
            hospitals={hospitals} 
            prefillData={emergencyPrefill}
            onClose={() => { setShowModal(false); setEmergencyPrefill(null); }} 
            onCreated={(r) => { 
                setRequests(p => [r, ...p]); 
                addToast('BROADCAST SENT', `Emergency Broadcast Active: ${r.units_needed || 1} Unit(s) of ${r.blood_group}`, 'emergency', 7000);
            }} 
          />
        )}

        <div className="toast-container">
          <AnimatePresence>
            {toasts.map(t => (
              <motion.div 
                key={t.id} 
                className={`toast ${t.type}`}
                initial={{ x: 300, opacity: 0 }} 
                animate={{ x: 0, opacity: 1 }} 
                exit={{ x: 300, opacity: 0 }}
                transition={{ type: 'spring', damping: 20, stiffness: 100 }}
              >
                <div>
                   <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: 24, height: 24 }}>
                     {t.type === 'emergency' ? (
                       <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--red)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
                     ) : t.type === 'success' ? (
                       <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--green)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>
                     ) : (
                       <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--blue)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>
                     )}
                   </div>
                </div>
                <div style={{ flex: 1, paddingRight: 8 }}>
                  <div className="toast-title">{t.title}</div>
                  <div className="toast-body">{t.body}</div>
                </div>
                {t.type === 'emergency' && activeRole === 'ADMIN' && (
                  <button
                    onClick={() => removeToast(t.id)}
                    style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', fontSize: 16, padding: '0 4px', lineHeight: 1 }}
                    title="Dismiss notification (Admin override)"
                  >
                    ✕
                  </button>
                )}
                {t.type !== 'emergency' && (
                  <div className="toast-progress">
                    <motion.div 
                      className="toast-progress-fill"
                      initial={{ width: '100%' }}
                      animate={{ width: '0%' }}
                      transition={{ duration: t.duration / 1000, ease: 'linear' }}
                      style={{ color: t.type === 'emergency' ? 'var(--red)' : t.type === 'success' ? 'var(--green)' : 'var(--blue)' }}
                    />
                  </div>
                )}
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
        <AiAdvisor 
            user={user} 
            hospitals={hospitals}
            donors={donors}
            requests={requests}
            onNavigate={(targetPage) => setPage(targetPage)}
            onOpenModal={() => setShowModal(true)}
            onOrderCreated={(r) => {
                setRequests(p => [r, ...p]);
                addToast('REDPULSE: ORDER BROADCAST', `Broadcast Active: ${r.units_needed || 1} Unit(s) of ${r.blood_group}`, 'success', 8000);
            }}
            onCancelLatest={async () => {
                const latest = requests.find(r => r.status === 'OPEN' || r.status === 'MATCHING');
                if (latest) {
                    try {
                        await api.cancelRequest(latest.id);
                        setRequests(p => p.map(r => r.id === latest.id ? { ...r, status: 'CANCELLED' } : r));
                        addToast('REDPULSE: BROADCAST CANCELLED', 'Active order terminated successfully', 'success', 8000);
                        return true;
                    } catch (err) {
                        addToast('REDPULSE: CANCELLATION FAILED', err.message, 'error');
                        return false;
                    }
                }
                return false;
            }}
            onTriggerOrder={(data) => {
                setEmergencyPrefill(data);
                setShowModal(true);
            }} 
        />

        {activeTrackingRequest && (
          <DonorTrackingModal
            request={activeTrackingRequest}
            user={user}
            onClose={() => setActiveTrackingRequest(null)}
            onCompleted={(reqId) => {
              setRequests(p => p.map(r => r.id === reqId ? { ...r, status: 'FULFILLED' } : r));
              setActiveTrackingRequest(null);
              addToast('MISSION COMPLETED', 'Blood delivery confirmed at destination medical facility', 'success');
            }}
          />
        )}
      </div>
  );
}
