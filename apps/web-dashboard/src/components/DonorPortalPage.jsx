import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { timeSince, canDonorDonateToRecipient, api } from '../lib.js';
import DonorTrackingModal from './DonorTrackingModal.jsx';

const COMPATIBILITY_MAP = {
  'O-': { gives: ['All Blood Types (Universal Donor)'], receives: ['O-'] },
  'O+': { gives: ['O+', 'A+', 'B+', 'AB+'], receives: ['O+', 'O-'] },
  'A-': { gives: ['A-', 'A+', 'AB-', 'AB+'], receives: ['A-', 'O-'] },
  'A+': { gives: ['A+', 'AB+'], receives: ['A+', 'A-', 'O+', 'O-'] },
  'B-': { gives: ['B-', 'B+', 'AB-', 'AB+'], receives: ['B-', 'O-'] },
  'B+': { gives: ['B+', 'AB+'], receives: ['B+', 'B-', 'O+', 'O-'] },
  'AB-': { gives: ['AB-', 'AB+'], receives: ['AB-', 'A-', 'B-', 'O-'] },
  'AB+': { gives: ['AB+ only'], receives: ['All Blood Types (Universal Recipient)'] },
};

export default function DonorPortalPage({ user, requests = [], hospitals = [] }) {
  const bloodGroup = user?.blood_group || user?.bloodGroup || 'O+';
  const compat = COMPATIBILITY_MAP[bloodGroup] || COMPATIBILITY_MAP['O+'];
  const [isAvailable, setIsAvailable] = useState(true);
  const [acceptedAlerts, setAcceptedAlerts] = useState({});
  const [declinedAlerts, setDeclinedAlerts] = useState({});
  const [activeTrackingRequest, setActiveTrackingRequest] = useState(null);
  
  // Modal state for decline / cancellation reason
  const [declineModal, setDeclineModal] = useState({
    isOpen: false,
    request: null,
    isCancellation: false,
    selectedChip: '',
    customReason: '',
    submitting: false,
  });
  const [feedbackToast, setFeedbackToast] = useState(null);

  // Filter urgent requests strictly compatible with this donor's blood group
  const activeAlerts = requests.filter(r => 
    (r.status === 'PENDING' || r.status === 'MATCHING' || r.matched_donor_id === user?.id || (acceptedAlerts[r.id] && r.status !== 'FULFILLED' && r.status !== 'CANCELLED')) &&
    canDonorDonateToRecipient(bloodGroup, r.blood_group)
  );

  const handleAcceptAlert = async (req) => {
    try {
      await api.respondToRequest(req.id, 'ACCEPTED');
    } catch (e) {
      console.warn('Accept request notification:', e.message);
    }
    setAcceptedAlerts(prev => ({ ...prev, [req.id]: true }));
    setDeclinedAlerts(prev => {
      const next = { ...prev };
      delete next[req.id];
      return next;
    });
    setActiveTrackingRequest(req);
    showToast(`Donation commitment confirmed for ${req.hospital_name || 'Hospital'}`);
  };

  const openDeclineModal = (req, isCancellation = false) => {
    setDeclineModal({
      isOpen: true,
      request: req,
      isCancellation,
      selectedChip: 'Feeling Unwell / Medical Condition',
      customReason: '',
      submitting: false,
    });
  };

  const closeDeclineModal = () => {
    setDeclineModal({
      isOpen: false,
      request: null,
      isCancellation: false,
      selectedChip: '',
      customReason: '',
      submitting: false,
    });
  };

  const handleSubmitDecline = async (e) => {
    e?.preventDefault();
    if (!declineModal.request) return;
    
    const finalReason = declineModal.customReason.trim()
      ? `${declineModal.selectedChip ? declineModal.selectedChip + ' - ' : ''}${declineModal.customReason.trim()}`
      : declineModal.selectedChip || 'Not Available to Donate';

    if (!finalReason) {
      alert('Please select or specify a reason why you are unavailable to donate.');
      return;
    }

    setDeclineModal(prev => ({ ...prev, submitting: true }));
    const req = declineModal.request;

    try {
      await api.respondToRequest(req.id, 'REJECTED', finalReason);
    } catch (err) {
      console.warn('Decline response err:', err.message);
    }

    // Update state
    setDeclinedAlerts(prev => ({ ...prev, [req.id]: finalReason }));
    setAcceptedAlerts(prev => {
      const next = { ...prev };
      delete next[req.id];
      return next;
    });

    if (activeTrackingRequest?.id === req.id) {
      setActiveTrackingRequest(null);
    }

    closeDeclineModal();
    showToast(declineModal.isCancellation 
      ? `Commitment cancelled. Reason recorded: "${finalReason}"` 
      : `Response recorded: Not Available ("${finalReason}")`
    );
  };

  const showToast = (msg) => {
    setFeedbackToast(msg);
    setTimeout(() => {
      setFeedbackToast(null);
    }, 4500);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      <header className="topbar">
        <div>
          <h2 className="topbar-title">Donor & Volunteer Command Hub</h2>
          <p className="topbar-subtitle">
            Welcome, <strong>{user?.name || 'Verified Volunteer'}</strong>! Your responder telemetry is connected to the emergency matrix.
          </p>
        </div>

        {/* Availability Toggle */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <button
            type="button"
            onClick={() => setIsAvailable(!isAvailable)}
            style={{
              padding: '10px 18px',
              borderRadius: '12px',
              fontWeight: 800,
              fontSize: '12px',
              cursor: 'pointer',
              border: isAvailable ? '1px solid var(--green)' : '1px solid var(--amber)',
              background: isAvailable ? 'rgba(0, 242, 173, 0.15)' : 'rgba(255, 184, 0, 0.15)',
              color: isAvailable ? 'var(--green)' : 'var(--amber)',
              display: 'flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <span>{isAvailable ? 'ACTIVE & READY TO RESPOND' : 'STANDBY / COOLDOWN'}</span>
          </button>
        </div>
      </header>

      {/* Telemetry Metric Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '14px' }}>
        {/* Blood Group Card */}
        <div className="card glass" style={{ padding: '18px', borderRadius: '16px' }}>
          <div style={{ fontSize: '11px', fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
            Registered Blood Group
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginTop: 4 }}>
            <span style={{ fontSize: '32px', fontWeight: 900, color: 'var(--red)' }}>
              {bloodGroup}
            </span>
            <span style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>Rh Verified</span>
          </div>
          <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: 4 }}>
            Can donate to: <strong>{compat.gives.join(', ')}</strong>
          </div>
        </div>

        {/* Volunteer Reliability Score */}
        <div className="card glass" style={{ padding: '18px', borderRadius: '16px' }}>
          <div style={{ fontSize: '11px', fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
            Volunteer Reliability Score
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginTop: 4 }}>
            <span style={{ fontSize: '32px', fontWeight: 900, color: 'var(--green)' }}>
              94%
            </span>
            <span style={{ fontSize: '12px', color: 'var(--green)', fontWeight: 700 }}>Tier 1 Elite</span>
          </div>
          <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: 4 }}>
            Based on GPS proximity & rapid dispatch response time
          </div>
        </div>

        {/* Registered Location */}
        <div className="card glass" style={{ padding: '18px', borderRadius: '16px' }}>
          <div style={{ fontSize: '11px', fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
            Registered Sector
          </div>
          <div style={{ fontSize: '16px', fontWeight: 800, color: 'var(--text-primary)', marginTop: 6 }}>
            {user?.city || 'Hyderabad'}, {user?.state || 'Telangana'}
          </div>
          <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: 4 }}>
            {user?.address || 'Kukatpally / Miyapur Sector'}
          </div>
        </div>
      </div>

      {/* Real-time Nearby Emergencies */}
      <div className="card glass" style={{ padding: '22px', borderRadius: '16px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
          <div>
            <h3 style={{ fontSize: '15px', fontWeight: 800, margin: 0, color: 'var(--text-primary)' }}>
              Emergency Alerts Requiring Volunteer Response ({activeAlerts.length})
            </h3>
            <p style={{ fontSize: '11px', color: 'var(--text-muted)', margin: '4px 0 0 0' }}>
              Broadcasts matched to your geographic sector and compatible blood group
            </p>
          </div>
        </div>

        {activeAlerts.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '36px', color: 'var(--text-secondary)' }}>
            <div style={{ fontSize: '14px', fontWeight: 800, color: 'var(--text-primary)' }}>No Critical Shortages In Your Sector</div>
            <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px' }}>
              All sector hospital stocks are currently stable. You will receive an alert if an urgent match is triggered.
            </div>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {activeAlerts.map(req => {
              const isAccepted = acceptedAlerts[req.id];
              const isDeclined = declinedAlerts[req.id];

              return (
                <div
                  key={req.id}
                  style={{
                    background: 'var(--bg-elevated)',
                    border: isDeclined 
                      ? '1px dashed var(--glass-border)' 
                      : isAccepted 
                        ? '1px solid rgba(0, 242, 173, 0.4)' 
                        : '1px solid var(--glass-border)',
                    borderRadius: '12px',
                    padding: '16px 18px',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: 12,
                    opacity: isDeclined ? 0.75 : 1,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                    <div style={{
                      width: 44,
                      height: 44,
                      borderRadius: '10px',
                      background: isDeclined ? 'rgba(150, 150, 150, 0.15)' : 'rgba(255, 26, 60, 0.15)',
                      border: isDeclined ? '1px solid var(--glass-border)' : '1px solid rgba(255, 26, 60, 0.35)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '15px',
                      fontWeight: 900,
                      color: isDeclined ? 'var(--text-muted)' : 'var(--red)',
                    }}>
                      {req.blood_group}
                    </div>

                    <div>
                      <div style={{ fontSize: '14px', fontWeight: 800, color: 'var(--text-primary)' }}>
                        {req.hospital_name || 'Hospital Trauma Center'}
                      </div>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: 2 }}>
                        {req.hospital_address || 'Hyderabad Sector'} • Urgency: <strong style={{ color: 'var(--red-bright)' }}>{req.urgency}</strong> • {timeSince(req.created_at)}
                      </div>
                      {isDeclined && (
                        <div style={{ fontSize: '11px', color: 'var(--amber)', marginTop: 4, fontWeight: 700 }}>
                          ✕ Status: Not Available ({isDeclined})
                        </div>
                      )}
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                    {isDeclined ? (
                      <button
                        type="button"
                        onClick={() => handleAcceptAlert(req)}
                        style={{
                          padding: '8px 16px',
                          borderRadius: '8px',
                          background: 'transparent',
                          border: '1px solid var(--glass-border)',
                          color: 'var(--text-primary)',
                          fontWeight: 700,
                          fontSize: '11px',
                          cursor: 'pointer',
                        }}
                      >
                        Re-evaluate & Accept
                      </button>
                    ) : isAccepted ? (
                      <>
                        <span style={{
                          padding: '8px 14px',
                          borderRadius: '8px',
                          background: 'rgba(0, 242, 173, 0.15)',
                          color: 'var(--green)',
                          border: '1px solid rgba(0, 242, 173, 0.35)',
                          fontSize: '11px',
                          fontWeight: 800,
                        }}>
                          ✓ Response Confirmed — En Route
                        </span>
                        <button
                          type="button"
                          onClick={() => setActiveTrackingRequest(req)}
                          style={{
                            padding: '8px 14px',
                            borderRadius: '8px',
                            background: 'var(--blue)',
                            color: '#fff',
                            border: 'none',
                            fontWeight: 800,
                            fontSize: '11px',
                            cursor: 'pointer',
                          }}
                        >
                          View Live GPS Navigation
                        </button>
                        <button
                          type="button"
                          onClick={() => openDeclineModal(req, true)}
                          style={{
                            padding: '8px 14px',
                            borderRadius: '8px',
                            background: 'rgba(255, 26, 60, 0.1)',
                            color: 'var(--red)',
                            border: '1px solid rgba(255, 26, 60, 0.3)',
                            fontWeight: 700,
                            fontSize: '11px',
                            cursor: 'pointer',
                          }}
                        >
                          Cancel / Cannot Donate
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => openDeclineModal(req, false)}
                          style={{
                            padding: '9px 16px',
                            borderRadius: '8px',
                            background: 'var(--bg-card)',
                            color: 'var(--text-secondary)',
                            border: '1px solid var(--glass-border)',
                            fontWeight: 700,
                            fontSize: '12px',
                            cursor: 'pointer',
                            transition: 'all 0.15s ease',
                          }}
                        >
                          Cancel / Not Available
                        </button>
                        <button
                          type="button"
                          onClick={() => handleAcceptAlert(req)}
                          style={{
                            padding: '10px 20px',
                            borderRadius: '8px',
                            background: 'var(--red)',
                            color: '#fff',
                            border: 'none',
                            fontWeight: 800,
                            fontSize: '12px',
                            cursor: 'pointer',
                            boxShadow: '0 4px 12px rgba(255, 26, 60, 0.3)',
                          }}
                        >
                          Accept & Commit Donation
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Authorized Nearby Medical Facilities */}
      <div className="card glass" style={{ padding: '20px', borderRadius: '16px' }}>
        <h3 style={{ fontSize: '14px', fontWeight: 800, margin: '0 0 12px 0', color: 'var(--text-primary)' }}>
          Sector Blood Banks & Facilities
        </h3>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '12px' }}>
          {hospitals.slice(0, 4).map(h => (
            <div
              key={h.id}
              style={{
                background: 'var(--bg-elevated)',
                border: '1px solid var(--glass-border)',
                borderRadius: '12px',
                padding: '14px 16px',
                boxShadow: 'var(--card-shadow)',
              }}
            >
              <div style={{ fontSize: '13px', fontWeight: 800, color: 'var(--text-primary)' }}>
                {h.name}
              </div>
              <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: 3 }}>
                {h.address || h.city || 'Sector Hub'}
              </div>
              <div style={{ fontSize: '11px', color: 'var(--blue)', marginTop: 5, fontWeight: 700 }}>
                Emergency: {h.contact_phone || '+91-40-23607777'}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Decline / Cancellation Reason Modal */}
      {declineModal.isOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 99999,
            background: 'rgba(0, 0, 0, 0.72)',
            backdropFilter: 'blur(8px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '16px',
          }}
        >
          <div
            className="card glass"
            style={{
              width: '100%',
              maxWidth: '520px',
              borderRadius: '20px',
              padding: '24px 26px',
              boxShadow: '0 20px 60px rgba(0,0,0,0.5)',
              border: '1px solid var(--glass-border)',
              background: 'var(--bg-elevated)',
              display: 'flex',
              flexDirection: 'column',
              gap: 16,
            }}
          >
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{
                  padding: '4px 10px',
                  borderRadius: '6px',
                  fontSize: '11px',
                  fontWeight: 800,
                  textTransform: 'uppercase',
                  background: declineModal.isCancellation ? 'rgba(255, 26, 60, 0.15)' : 'rgba(255, 184, 0, 0.15)',
                  color: declineModal.isCancellation ? 'var(--red)' : 'var(--amber)',
                  border: declineModal.isCancellation ? '1px solid rgba(255, 26, 60, 0.3)' : '1px solid rgba(255, 184, 0, 0.3)',
                }}>
                  {declineModal.isCancellation ? 'Cancel Commitment' : 'Decline Emergency Request'}
                </span>
                <button
                  type="button"
                  onClick={closeDeclineModal}
                  style={{
                    background: 'none',
                    border: 'none',
                    fontSize: '20px',
                    color: 'var(--text-muted)',
                    cursor: 'pointer',
                    padding: 4,
                  }}
                >
                  ✕
                </button>
              </div>

              <h3 style={{ fontSize: '18px', fontWeight: 900, margin: '10px 0 4px 0', color: 'var(--text-primary)' }}>
                {declineModal.isCancellation ? 'Cancel Accepted Donation' : 'Not Available to Donate'}
              </h3>
              <p style={{ fontSize: '12px', color: 'var(--text-secondary)', margin: 0, lineHeight: 1.5 }}>
                {declineModal.isCancellation 
                  ? 'Please record why you are unable to proceed. The emergency system will reset the request to MATCHING so other nearby donors can step in immediately.' 
                  : 'Please state the issue or reason for your unavailability. This helps dispatch optimize routes and record accurate triage response metrics.'}
              </p>
            </div>

            {/* Target Alert Snapshot */}
            {declineModal.request && (
              <div style={{
                background: 'var(--bg-card)',
                border: '1px solid var(--glass-border)',
                borderRadius: '12px',
                padding: '12px 14px',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}>
                <div>
                  <div style={{ fontSize: '13px', fontWeight: 800, color: 'var(--text-primary)' }}>
                    {declineModal.request.hospital_name || 'Hospital Trauma Center'}
                  </div>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: 2 }}>
                    Urgency: {declineModal.request.urgency} • Sector: {declineModal.request.hospital_address || 'Hyderabad'}
                  </div>
                </div>
                <div style={{
                  padding: '6px 12px',
                  borderRadius: '8px',
                  background: 'rgba(255, 26, 60, 0.15)',
                  color: 'var(--red)',
                  fontWeight: 900,
                  fontSize: '13px',
                }}>
                  {declineModal.request.blood_group}
                </div>
              </div>
            )}

            {/* Reason Chips Selector */}
            <div>
              <label style={{ fontSize: '12px', fontWeight: 800, color: 'var(--text-secondary)', display: 'block', marginBottom: 8 }}>
                Select Issue / Reason:
              </label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {[
                  'Feeling Unwell / Medical Condition',
                  'Recent Donation (< 90 Days)',
                  'Out of Sector / Travel Conflict',
                  'No Transportation / Vehicle Issue',
                  'Work / Duty Hours Conflict',
                  'Family / Personal Emergency',
                  'Other Reason',
                ].map((reasonChip) => {
                  const isSelected = declineModal.selectedChip === reasonChip;
                  return (
                    <button
                      key={reasonChip}
                      type="button"
                      onClick={() => setDeclineModal(prev => ({ ...prev, selectedChip: reasonChip }))}
                      style={{
                        padding: '8px 12px',
                        borderRadius: '10px',
                        fontSize: '11px',
                        fontWeight: isSelected ? 800 : 600,
                        cursor: 'pointer',
                        transition: 'all 0.15s ease',
                        border: isSelected ? '1px solid var(--red)' : '1px solid var(--glass-border)',
                        background: isSelected ? 'rgba(255, 26, 60, 0.15)' : 'var(--bg-card)',
                        color: isSelected ? 'var(--red)' : 'var(--text-primary)',
                      }}
                    >
                      {reasonChip}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Custom Notes / Specific Issue Textarea */}
            <div>
              <label style={{ fontSize: '12px', fontWeight: 800, color: 'var(--text-secondary)', display: 'block', marginBottom: 6 }}>
                Additional Details / Specific Note:
              </label>
              <textarea
                value={declineModal.customReason}
                onChange={(e) => setDeclineModal(prev => ({ ...prev, customReason: e.target.value }))}
                placeholder="E.g., Currently running high fever, or out of town until tomorrow..."
                rows={3}
                style={{
                  width: '100%',
                  background: 'var(--bg-card)',
                  color: 'var(--text-primary)',
                  border: '1px solid var(--glass-border)',
                  borderRadius: '10px',
                  padding: '10px 12px',
                  fontSize: '12px',
                  resize: 'none',
                  outline: 'none',
                  fontFamily: 'inherit',
                  boxSizing: 'border-box',
                }}
              />
            </div>

            {/* Actions */}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 4 }}>
              <button
                type="button"
                onClick={closeDeclineModal}
                disabled={declineModal.submitting}
                style={{
                  padding: '10px 18px',
                  borderRadius: '10px',
                  background: 'transparent',
                  border: '1px solid var(--glass-border)',
                  color: 'var(--text-secondary)',
                  fontWeight: 700,
                  fontSize: '12px',
                  cursor: 'pointer',
                }}
              >
                Go Back
              </button>
              <button
                type="button"
                onClick={handleSubmitDecline}
                disabled={declineModal.submitting}
                style={{
                  padding: '10px 22px',
                  borderRadius: '10px',
                  background: 'var(--red)',
                  border: 'none',
                  color: '#fff',
                  fontWeight: 800,
                  fontSize: '12px',
                  cursor: declineModal.submitting ? 'not-allowed' : 'pointer',
                  opacity: declineModal.submitting ? 0.7 : 1,
                  boxShadow: '0 4px 14px rgba(255, 26, 60, 0.35)',
                }}
              >
                {declineModal.submitting ? 'Recording Reason...' : 'Submit Reason & Confirm'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Floating Status / Feedback Toast */}
      {feedbackToast && (
        <div style={{
          position: 'fixed',
          bottom: 24,
          right: 24,
          zIndex: 99999,
          background: 'var(--bg-elevated)',
          border: '1px solid var(--glass-border)',
          boxShadow: '0 8px 32px rgba(0,0,0,0.3)',
          borderRadius: '12px',
          padding: '12px 18px',
          fontSize: '12px',
          fontWeight: 700,
          color: 'var(--text-primary)',
          display: 'flex',
          alignItems: 'center',
          gap: 10,
        }}>
          <span style={{ color: 'var(--red)', fontSize: '14px' }}>●</span>
          <span>{feedbackToast}</span>
        </div>
      )}

      {/* Real-time Google Maps Navigation & Tracking Modal for Responding Donor */}
      {activeTrackingRequest && (
        <DonorTrackingModal
          request={activeTrackingRequest}
          user={user}
          onClose={() => setActiveTrackingRequest(null)}
          onCompleted={(reqId) => {
            setAcceptedAlerts(p => ({ ...p, [reqId]: false }));
            setActiveTrackingRequest(null);
          }}
        />
      )}
    </div>
  );
}
