import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { api, timeSince } from '../lib.js';

export default function ApprovalsPage({ onApproved }) {
  const [pending, setPending] = useState([]);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(null);
  const [statusMsg, setStatusMsg] = useState(null);

  const fetchPending = async () => {
    setLoading(true);
    try {
      const data = await api.getPendingRegistrations();
      setPending(data || []);
    } catch (err) {
      console.warn('Failed to load pending registrations:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchPending();
  }, []);

  const handleApprove = async (applicant) => {
    setActionLoading(applicant.user_id);
    setStatusMsg(null);
    try {
      const res = await api.approveRegistration(applicant.user_id, 'System Administrator');
      setStatusMsg({
        type: 'success',
        text: `✓ ${applicant.name} (${applicant.email}) approved! Access granted & confirmation email dispatched via AWS SES.`,
      });
      setPending(prev => prev.filter(p => p.user_id !== applicant.user_id));
      onApproved?.();
    } catch (err) {
      setStatusMsg({ type: 'error', text: `Failed to approve: ${err.message}` });
    } finally {
      setActionLoading(null);
    }
  };

  const handleReject = async (applicant) => {
    if (!window.confirm(`Are you sure you want to reject registration for ${applicant.name}?`)) return;
    setActionLoading(applicant.user_id);
    setStatusMsg(null);
    try {
      await api.rejectRegistration(applicant.user_id, 'Medical eligibility or address mismatch');
      setStatusMsg({ type: 'warning', text: `Registration for ${applicant.name} rejected.` });
      setPending(prev => prev.filter(p => p.user_id !== applicant.user_id));
    } catch (err) {
      setStatusMsg({ type: 'error', text: `Failed to reject: ${err.message}` });
    } finally {
      setActionLoading(null);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      <header className="topbar">
        <div>
          <h2 className="topbar-title">Registration Approvals & Verification</h2>
          <p className="topbar-subtitle">
            Review incoming donor and customer applications, verify medical & address credentials, and grant access
          </p>
        </div>
        <button
          onClick={fetchPending}
          disabled={loading}
          style={{
            padding: '10px 18px',
            borderRadius: '10px',
            background: 'var(--blue)',
            color: '#fff',
            border: 'none',
            fontWeight: 800,
            fontSize: '12px',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: 6,
          }}
        >
          {loading ? 'Refreshing...' : 'Refresh Queue'}
        </button>
      </header>

      {/* Status banner */}
      <AnimatePresence>
        {statusMsg && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            style={{
              padding: '12px 18px',
              borderRadius: '12px',
              fontSize: '13px',
              fontWeight: 700,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              background: statusMsg.type === 'success' ? 'rgba(0, 242, 173, 0.12)' : statusMsg.type === 'warning' ? 'rgba(255, 184, 0, 0.12)' : 'rgba(255, 26, 60, 0.12)',
              border: `1px solid ${statusMsg.type === 'success' ? 'rgba(0, 242, 173, 0.3)' : statusMsg.type === 'warning' ? 'rgba(255, 184, 0, 0.3)' : 'rgba(255, 26, 60, 0.3)'}`,
              color: statusMsg.type === 'success' ? 'var(--green)' : statusMsg.type === 'warning' ? 'var(--amber)' : 'var(--red)',
            }}
          >
            <span>{statusMsg.text}</span>
            <button
              onClick={() => setStatusMsg(null)}
              style={{ background: 'transparent', border: 'none', color: 'inherit', cursor: 'pointer', fontWeight: 800 }}
            >
              ×
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Queue summary */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '14px' }}>
        <div className="card glass" style={{ padding: '16px', borderRadius: '14px' }}>
          <div style={{ fontSize: '11px', fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
            Pending Applications
          </div>
          <div style={{ fontSize: '28px', fontWeight: 900, color: pending.length > 0 ? 'var(--amber)' : 'var(--green)', marginTop: '4px' }}>
            {pending.length}
          </div>
          <div style={{ fontSize: '11px', color: 'var(--text-secondary)', marginTop: '2px' }}>
            Awaiting administrator medical check
          </div>
        </div>

        <div className="card glass" style={{ padding: '16px', borderRadius: '14px' }}>
          <div style={{ fontSize: '11px', fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
            Verification Protocol
          </div>
          <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-primary)', marginTop: '6px' }}>
            Full Profile & Geolocation Audit
          </div>
          <div style={{ fontSize: '11px', color: 'var(--text-secondary)', marginTop: '2px' }}>
            Confirmation sent via Amazon SES on approval
          </div>
        </div>
      </div>

      {/* Applicants List */}
      <div className="card glass" style={{ padding: '20px', borderRadius: '16px' }}>
        <h3 style={{ fontSize: '14px', fontWeight: 800, margin: '0 0 16px 0', color: 'var(--text-primary)' }}>
          Queue of Registrations Awaiting Verification ({pending.length})
        </h3>

        {loading && (
          <div style={{ textAlign: 'center', padding: '40px', color: 'var(--text-secondary)', fontSize: '13px' }}>
            Connecting to core registry...
          </div>
        )}

        {!loading && pending.length === 0 && (
          <div style={{ textAlign: 'center', padding: '48px 16px', color: 'var(--text-secondary)' }}>
            <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '10px' }}>
              <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="var(--green)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                <polyline points="9 12 11 14 15 10" />
              </svg>
            </div>
            <div style={{ fontSize: '15px', fontWeight: 800, color: 'var(--text-primary)' }}>All Clear! No Pending Registrations</div>
            <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px' }}>
              Every submitted volunteer and donor account has been verified. New registrations will automatically appear here.
            </div>
          </div>
        )}

        {!loading && pending.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            {pending.map((app) => (
              <motion.div
                key={app.user_id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                style={{
                  background: 'var(--bg-elevated)',
                  border: '1px solid var(--glass-border)',
                  borderRadius: '14px',
                  padding: '18px 20px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '12px',
                  boxShadow: 'var(--card-shadow)',
                }}
              >
                {/* Header row */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 10 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <div style={{
                      width: 44,
                      height: 44,
                      borderRadius: '50%',
                      background: 'rgba(255, 26, 60, 0.15)',
                      border: '1px solid rgba(255, 26, 60, 0.35)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '16px',
                      fontWeight: 900,
                      color: 'var(--red)',
                    }}>
                      {app.blood_group || 'O+'}
                    </div>
                    <div>
                      <div style={{ fontSize: '16px', fontWeight: 800, color: 'var(--text-primary)' }}>
                        {app.name}
                      </div>
                      <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: 2 }}>
                        Submitted {timeSince(app.registered_at || app.donor_created_at)} • Role: <strong style={{ color: 'var(--blue)' }}>{app.role || 'DONOR'}</strong>
                      </div>
                    </div>
                  </div>

                  <span style={{
                    padding: '4px 10px',
                    borderRadius: '20px',
                    fontSize: '11px',
                    fontWeight: 800,
                    background: 'rgba(255, 184, 0, 0.15)',
                    color: 'var(--amber)',
                    border: '1px solid rgba(255, 184, 0, 0.3)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 4,
                  }}>
                    PENDING APPROVAL
                  </span>
                </div>

                {/* Details Grid */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '10px', background: 'var(--bg-surface)', border: '1px solid var(--glass-border)', padding: '14px 16px', borderRadius: '10px' }}>
                  <div>
                    <span style={{ fontSize: '10px', fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Email Address</span>
                    <div style={{ fontSize: '12px', color: 'var(--text-primary)', fontWeight: 600, wordBreak: 'break-all' }}>
                      {app.email}
                    </div>
                  </div>

                  <div>
                    <span style={{ fontSize: '10px', fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Phone Number</span>
                    <div style={{ fontSize: '12px', color: 'var(--text-primary)', fontWeight: 600 }}>
                      {app.phone || 'Not provided'}
                    </div>
                  </div>

                  <div>
                    <span style={{ fontSize: '10px', fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Blood Group</span>
                    <div style={{ fontSize: '13px', color: 'var(--red-bright)', fontWeight: 800 }}>
                      {app.blood_group || 'O+'}
                    </div>
                  </div>

                  <div>
                    <span style={{ fontSize: '10px', fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Location Coords</span>
                    <div style={{ fontSize: '11px', fontFamily: 'var(--font-mono)', color: 'var(--text-secondary)' }}>
                      {app.lat ? `${Number(app.lat).toFixed(4)}, ${Number(app.lng).toFixed(4)}` : 'Coordinates pending'}
                    </div>
                  </div>
                </div>

                {/* Physical Address */}
                {(app.address || app.city) && (
                  <div style={{ fontSize: '12px', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span>Physical Address:</span>
                    <strong style={{ color: 'var(--text-primary)' }}>
                      {[app.address, app.city, app.state, app.pincode].filter(Boolean).join(', ')}
                    </strong>
                  </div>
                )}

                {/* Action Buttons */}
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: 4 }}>
                  <button
                    type="button"
                    onClick={() => handleReject(app)}
                    disabled={actionLoading === app.user_id}
                    style={{
                      padding: '8px 16px',
                      borderRadius: '8px',
                      background: 'rgba(255, 26, 60, 0.1)',
                      color: 'var(--red)',
                      border: '1px solid rgba(255, 26, 60, 0.3)',
                      fontWeight: 700,
                      fontSize: '12px',
                      cursor: 'pointer',
                    }}
                  >
                    Reject Application
                  </button>

                  <button
                    type="button"
                    onClick={() => handleApprove(app)}
                    disabled={actionLoading === app.user_id}
                    style={{
                      padding: '8px 20px',
                      borderRadius: '8px',
                      background: 'var(--green)',
                      color: '#00281b',
                      border: 'none',
                      fontWeight: 900,
                      fontSize: '12px',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                      boxShadow: '0 4px 12px rgba(0, 242, 173, 0.25)',
                    }}
                  >
                    {actionLoading === app.user_id ? 'Authorizing...' : 'Approve & Grant Access'}
                  </button>
                </div>
              </motion.div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
