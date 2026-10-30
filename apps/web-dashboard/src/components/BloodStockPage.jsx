import { useState } from 'react';
import BloodStockWidget from './BloodStock.jsx';
import AddHospitalModal from './AddHospitalModal.jsx';
import EditHospitalModal from './EditHospitalModal.jsx';

export default function BloodStockPage({
  hospitals = [],
  activeRole,
  onHospitalStockUpdated,
  onHospitalCreated,
  onHospitalUpdated,
  onHospitalDeleted
}) {
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingHospital, setEditingHospital] = useState(null);

  const isDonor = activeRole === 'DONOR';

  return (
    <>
      <header className="topbar">
        <div>
          <h2 className="topbar-title">Global Blood Bank Inventory</h2>
          <p className="topbar-subtitle">Real-time reserves across sector facilities with inter-hospital supply routing</p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          {isDonor ? (
            <span
              className="blood-badge"
              style={{
                background: 'rgba(0, 149, 255, 0.08)',
                color: 'var(--blue)',
                border: '1px solid rgba(0, 149, 255, 0.25)',
                fontWeight: 800,
                fontSize: '11px',
                padding: '6px 12px',
                borderRadius: '8px',
              }}
            >
              READ-ONLY INVENTORY VIEW
            </span>
          ) : (
            <button
              onClick={() => setShowAddModal(true)}
              style={{
                background: 'var(--blue)',
                color: '#fff',
                border: 'none',
                padding: '8px 16px',
                borderRadius: '8px',
                fontSize: '11px',
                fontWeight: 800,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: 6
              }}
            >
              <span>+</span> REGISTER NEW HOSPITAL
            </button>
          )}
          <span className="blood-badge" style={{ background: 'rgba(225, 29, 72, 0.08)', color: 'var(--red)', border: '1px solid rgba(225, 29, 72, 0.25)' }}>
            {hospitals.length} ACTIVE FACILITIES
          </span>
        </div>
      </header>

      {showAddModal && (
        <AddHospitalModal
          onClose={() => setShowAddModal(false)}
          onCreated={(newHosp) => {
            onHospitalCreated?.(newHosp);
            setShowAddModal(false);
          }}
        />
      )}

      {editingHospital && (
        <EditHospitalModal
          hospital={editingHospital}
          onClose={() => setEditingHospital(null)}
          onUpdated={(updated) => {
            onHospitalUpdated?.(updated);
            setEditingHospital(null);
          }}
          onDeleted={(id) => {
            onHospitalDeleted?.(id);
            setEditingHospital(null);
          }}
        />
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(420px, 1fr))', gap: 24, paddingBottom: 40 }}>
        {hospitals.map(h => (
          <div key={h.id} className="card glass" style={{ borderTop: '4px solid var(--red)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12 }}>
              <div style={{ flex: 1 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <div className="card-title" style={{ fontSize: 18, fontWeight: 900 }}>{h.name}</div>
                  {!isDonor && (
                    <button
                      onClick={() => setEditingHospital(h)}
                      style={{
                        background: 'rgba(225, 29, 72, 0.06)',
                        border: '1px solid rgba(225, 29, 72, 0.22)',
                        color: 'var(--red)',
                        padding: '3px 8px',
                        borderRadius: 6,
                        fontSize: 10,
                        fontWeight: 800,
                        cursor: 'pointer'
                      }}
                      title="Edit hospital profile, address, and stock"
                    >
                      EDIT
                    </button>
                  )}
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 4, fontWeight: 600 }}>
                  {h.address ? `${h.address}, ${h.city || ''}` : h.city || 'Sector Facility'}
                </div>
                {h.contact_phone && (
                  <div style={{ fontSize: 11, color: 'var(--text-secondary)', marginTop: 2, fontWeight: 500 }}>
                    Tel: {h.contact_phone}
                  </div>
                )}
              </div>
              <span style={{ fontSize: 10, color: 'var(--text-secondary)', fontFamily: 'var(--font-mono)', background: 'var(--input-bg)', border: '1px solid var(--glass-border)', padding: '4px 8px', borderRadius: '6px', fontWeight: 700 }}>
                {h.id.substring(0, 8)}
              </span>
            </div>
            <BloodStockWidget
              hospitalId={h.id}
              stock={h.blood_stock || {}}
              readOnly={isDonor}
              onStockUpdated={(newStock) => onHospitalStockUpdated?.(h.id, newStock)}
            />
          </div>
        ))}
      </div>
    </>
  );
}


