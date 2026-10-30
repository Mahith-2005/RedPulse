import { useState } from 'react';
import { motion } from 'framer-motion';
import AddDonorModal from './AddDonorModal';
import EditDonorModal from './EditDonorModal';
import { api } from '../lib.js';

export default function DonorsPage({ donors = [], onDonorCreated, onDonorUpdated, onDonorDeleted }) {
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingDonor, setEditingDonor] = useState(null);
  const [actionLoadingId, setActionLoadingId] = useState(null);

  const handleToggleStatus = async (donor) => {
    const nextStatus = donor.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    setActionLoadingId(donor.id);
    try {
      await api.updateDonor(donor.id, { status: nextStatus });
      onDonorUpdated?.({ ...donor, status: nextStatus });
    } catch (err) {
      alert('Failed to update status: ' + (err.message || 'Unknown error'));
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleDelete = async (donor) => {
    const confirmDelete = window.confirm(`Are you sure you want to remove donor node "${donor.name}" (${donor.blood_group}) from the matrix?`);
    if (!confirmDelete) return;

    setActionLoadingId(donor.id);
    try {
      await api.deleteDonor(donor.id);
      onDonorDeleted?.(donor.id);
    } catch (err) {
      alert('Failed to remove donor: ' + (err.message || 'Unknown error'));
    } finally {
      setActionLoadingId(null);
    }
  };

  const activeCount = donors.filter(d => d.status === 'ACTIVE').length;

  return (
    <>
      <header className="topbar">
        <div>
          <h2 className="topbar-title">Blood Donor Matrix</h2>
          <p className="topbar-subtitle">Network status of authenticated responders — Global Scanning Sector</p>
        </div>
        <div className="flex items-center gap-4">
          <button 
            className="btn btn-primary" 
            style={{ fontSize: 11, padding: '8px 16px', background: 'var(--blue)' }}
            onClick={() => setShowAddModal(true)}
          >
            + ADD NEW DONOR
          </button>
          <span className="blood-badge">{activeCount} ACTIVE / {donors.length} TOTAL NODES</span>
        </div>
      </header>

      {showAddModal && (
        <AddDonorModal 
          onClose={() => setShowAddModal(false)}
          onCreated={onDonorCreated}
        />
      )}

      {editingDonor && (
        <EditDonorModal 
          donor={editingDonor}
          onClose={() => setEditingDonor(null)}
          onUpdated={(updated) => {
            onDonorUpdated?.(updated);
            setEditingDonor(null);
          }}
        />
      )}

      <div className="donor-grid">
        {donors.map((donor, i) => {
          const score = parseFloat(donor.ai_score || 0.5);
          const scoreClass = score >= 0.8 ? 'score-high' : score >= 0.6 ? 'score-mid' : 'score-low';
          const isLoading = actionLoadingId === donor.id;
          
          return (
            <motion.div
              key={donor.id}
              className="card glass donor-card"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.05 }}
              whileHover={{ y: -6, borderColor: 'rgba(255,255,255,0.2)' }}
            >
              {donor.status === 'ACTIVE' && <div className="active-pulse" />}
              
              <div className="donor-card-header">
                <div className="donor-avatar-large">
                  {(donor.name || 'D')[0]}
                </div>
                <div>
                  <div className="donor-name-large">{donor.name}</div>
                  <div className="flex items-center gap-2 mt-1">
                    <span className="donor-group-badge">{donor.blood_group} TYPE</span>
                    <span className={`urgency-badge urgency-${donor.status === 'ACTIVE' ? 'NORMAL' : 'HIGH'}`} style={{ fontSize: 8 }}>
                      {donor.status}
                    </span>
                  </div>
                </div>
              </div>

              <div className="score-gauge">
                <div style={{ fontSize: 9, fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Reliability Rating</div>
                <div className={`score-value ${scoreClass}`}>{(score * 10).toFixed(1)}</div>
              </div>

              <div className="donor-stats-row">
                <div className="donor-stat-box">
                  <div className="donor-stat-label">Response Time</div>
                  <div className="donor-stat-value">{donor.avg_response_time_seconds ? `${Math.round(donor.avg_response_time_seconds)}s` : '42s'}</div>
                </div>
                <div className="donor-stat-box" style={{ textAlign: 'center' }}>
                  <div className="donor-stat-label">Accepted</div>
                  <div className="donor-stat-value" style={{ color: 'var(--green)' }}>{donor.total_accepted || '0'}</div>
                </div>
                <div className="donor-stat-box" style={{ textAlign: 'right' }}>
                  <div className="donor-stat-label">Phone</div>
                  <div className="donor-stat-value" style={{ fontSize: 11 }}>{donor.phone ? donor.phone.slice(-6) : 'VERIFIED'}</div>
                </div>
              </div>

              <div style={{ fontSize: 11, color: 'var(--text-secondary)', marginTop: 8, display: 'flex', alignItems: 'center', gap: 6, background: 'rgba(255,255,255,0.03)', padding: '6px 10px', borderRadius: '8px' }}>
                <span style={{ textOverflow: 'ellipsis', overflow: 'hidden', whiteSpace: 'nowrap' }}>
                  {donor.address ? `${donor.address}${donor.city ? `, ${donor.city}` : ''}` : donor.city ? donor.city : (donor.lat != null && donor.lng != null ? `GPS: ${Number(donor.lat).toFixed(3)}, ${Number(donor.lng).toFixed(3)}` : 'Location Pending')}
                </span>
              </div>

              <div style={{ fontSize: 10, color: 'var(--text-muted)', fontFamily: 'var(--font-mono)', opacity: 0.5, marginTop: 4 }}>
                NODE_UUID: {donor.id.substring(0, 8)}...
              </div>

              {/* Admin Tactical Action Controls */}
              <div className="donor-card-actions">
                <button 
                  onClick={() => handleToggleStatus(donor)}
                  disabled={isLoading}
                  className={`donor-action-btn status-toggle ${donor.status === 'ACTIVE' ? 'active' : 'inactive'}`}
                  title="Toggle responder availability status"
                >
                  <span>{donor.status === 'ACTIVE' ? 'SET INACTIVE' : 'ACTIVATE'}</span>
                </button>
                <button 
                  onClick={() => setEditingDonor(donor)}
                  disabled={isLoading}
                  className="donor-action-btn edit"
                  title="Modify donor node credentials"
                >
                  <span>EDIT</span>
                </button>
                <button 
                  onClick={() => handleDelete(donor)}
                  disabled={isLoading}
                  className="donor-action-btn delete"
                  title="Permanently remove donor from matrix"
                >
                  <span>DELETE</span>
                </button>
              </div>
            </motion.div>
          );
        })}
      </div>
    </>
  );
}
