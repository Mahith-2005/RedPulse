import { useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { api } from '../lib'

const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-']
const MAX_STOCK = 20

function getStockClass(count) {
  if (count === 0) return 'critical'
  if (count <= 3) return 'low'
  return 'ok'
}

export default function BloodStockWidget({ hospitalId, stock = {}, onStockUpdated, readOnly = false }) {
  const [showRestockModal, setShowRestockModal] = useState(false)
  const [restockGroup, setRestockGroup] = useState('B-')
  const [restockUnits, setRestockUnits] = useState(5)
  const [restockReason, setRestockReason] = useState('DONATION_RECEIVED')
  const [restockNotes, setRestockNotes] = useState('')
  const [loading, setLoading] = useState(false)

  const handleQuickDelta = async (group, delta) => {
    if (readOnly) return
    const current = stock[group] ?? 0
    const next = Math.max(0, current + delta)
    if (next === current) return
    
    try {
      const newStock = { ...stock, [group]: next }
      await api.updateBloodStock(hospitalId, newStock)
      // Also log transaction in background
      api.recordStockTransaction(hospitalId, {
        bloodGroup: group,
        units: delta,
        deltaUnits: delta,
        type: delta > 0 ? 'DONATION_RECEIVED' : 'PATIENT_TRANSFUSION',
        notes: `Quick dashboard ${delta > 0 ? '+1 increment' : '-1 decrement'}`,
      }).catch(err => console.warn('Stock transaction log failed:', err))
      
      onStockUpdated?.(newStock)
    } catch (err) {
      console.error('Failed to update stock:', err)
    }
  }

  const handleExecuteRestock = async (e) => {
    e.preventDefault()
    setLoading(true)
    try {
      const units = Number(restockUnits) || 1
      const result = await api.recordStockTransaction(hospitalId, {
        bloodGroup: restockGroup,
        units: units,
        deltaUnits: units,
        type: restockReason,
        notes: restockNotes || `Admin inventory restock of ${units} units`,
      })
      if (result && (result.currentStock || result.stock)) {
        onStockUpdated?.(result.currentStock || result.stock)
      } else {
        const current = Number(stock[restockGroup]) || 0
        const newStock = { ...stock, [restockGroup]: current + units }
        await api.updateBloodStock(hospitalId, newStock)
        onStockUpdated?.(newStock)
      }
      setShowRestockModal(false)
      setRestockNotes('')
    } catch (err) {
      alert('Failed to restock blood: ' + (err.message || 'Unknown error'))
    } finally {
      setLoading(false)
    }
  }

  const totalUnits = Object.values(stock).reduce((a, b) => a + (Number(b) || 0), 0)

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
        <div style={{ fontSize: '12px', fontWeight: 800, color: 'var(--text-secondary)' }}>
          TOTAL INVENTORY: <span style={{ color: 'var(--red)', fontWeight: 900 }}>{totalUnits} Units</span>
        </div>
        {!readOnly && (
          <button
            onClick={() => setShowRestockModal(true)}
            style={{
              background: 'rgba(225, 29, 72, 0.08)',
              color: 'var(--red)',
              border: '1px solid rgba(225, 29, 72, 0.25)',
              padding: '6px 12px',
              borderRadius: '8px',
              fontSize: '11px',
              fontWeight: 800,
              cursor: 'pointer',
              transition: 'all 0.2s',
            }}
          >
            + RESTOCK / ADD UNITS
          </button>
        )}
      </div>

      <div className="blood-stock-grid">
        {BLOOD_GROUPS.map((bg) => {
          const count = stock[bg] ?? 0
          const pct = Math.min(100, (count / MAX_STOCK) * 100)
          const cls = getStockClass(count)
          return (
            <div key={bg} className="blood-stock-item" style={{ paddingBottom: readOnly ? 10 : undefined }}>
              <div className="stock-label">
                <span className="stock-group">{bg}</span>
                <span className="stock-count">{count} units</span>
              </div>
              <div className="stock-bar">
                <motion.div
                  className={`stock-fill ${cls}`}
                  initial={{ width: 0 }}
                  animate={{ width: `${pct}%` }}
                  transition={{ duration: 0.8, delay: 0.1 }}
                />
              </div>
              {!readOnly && (
                <div className="stock-controls">
                  <button className="stock-btn minus" onClick={() => handleQuickDelta(bg, -1)} title="Decrease 1 unit">−</button>
                  <button className="stock-btn plus" onClick={() => handleQuickDelta(bg, 1)} title="Add 1 unit">+</button>
                </div>
              )}
            </div>
          )
        })}
      </div>

      {/* ── Add / Restock Inventory Modal ── */}
      <AnimatePresence>
        {showRestockModal && (
          <div
            className="modal-overlay"
            onClick={() => setShowRestockModal(false)}
            style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.8)', zIndex: 1100, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
          >
            <motion.div
              className="glass"
              onClick={e => e.stopPropagation()}
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              style={{ width: '440px', padding: '28px', background: 'var(--bg-surface)', borderRadius: '20px', border: '1px solid var(--glass-border)', color: 'var(--text-primary)' }}
            >
              <div style={{ fontSize: '18px', fontWeight: 900, color: 'var(--green)', marginBottom: '6px' }}>
                ADD / RESTOCK BLOOD INVENTORY
              </div>
              <p style={{ fontSize: '12px', color: 'var(--text-secondary)', marginBottom: '18px' }}>
                Record new blood donor units, inter-hospital transfer, or routine bank intake.
              </p>

              <form onSubmit={handleExecuteRestock} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                  <div>
                    <label style={{ fontSize: '11px', fontWeight: 800, color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>
                      BLOOD GROUP
                    </label>
                    <select
                      value={restockGroup}
                      onChange={e => setRestockGroup(e.target.value)}
                      style={{ width: '100%', padding: '10px', background: 'var(--input-bg)', color: 'var(--text-primary)', border: '1px solid var(--glass-border)', borderRadius: '8px' }}
                    >
                      {BLOOD_GROUPS.map(g => <option key={g} value={g} style={{ background: 'var(--bg-surface)', color: 'var(--text-primary)' }}>{g}</option>)}
                    </select>
                  </div>
                  <div>
                    <label style={{ fontSize: '11px', fontWeight: 800, color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>
                      UNITS TO ADD
                    </label>
                    <input
                      type="number"
                      min="1"
                      max="100"
                      value={restockUnits}
                      onChange={e => setRestockUnits(e.target.value)}
                      style={{ width: '100%', padding: '10px', background: 'var(--input-bg)', color: 'var(--text-primary)', border: '1px solid var(--glass-border)', borderRadius: '8px' }}
                    />
                  </div>
                </div>

                <div>
                  <label style={{ fontSize: '11px', fontWeight: 800, color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>
                    TRANSACTION REASON
                  </label>
                  <select
                    value={restockReason}
                    onChange={e => setRestockReason(e.target.value)}
                    style={{ width: '100%', padding: '10px', background: 'var(--input-bg)', color: 'var(--text-primary)', border: '1px solid var(--glass-border)', borderRadius: '8px' }}
                  >
                    <option value="DONATION_RECEIVED" style={{ background: 'var(--bg-surface)', color: 'var(--text-primary)' }}>Blood Donation Camp / Walk-in Donor</option>
                    <option value="TRANSFER_IN" style={{ background: 'var(--bg-surface)', color: 'var(--text-primary)' }}>Inter-Hospital Transfer Received</option>
                    <option value="ROUTINE_PURCHASE" style={{ background: 'var(--bg-surface)', color: 'var(--text-primary)' }}>Blood Bank Central Supply</option>
                    <option value="AUDIT_ADJUSTMENT" style={{ background: 'var(--bg-surface)', color: 'var(--text-primary)' }}>Physical Stock Audit Correction</option>
                  </select>
                </div>

                <div>
                  <label style={{ fontSize: '11px', fontWeight: 800, color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>
                    BATCH / OPERATIONAL NOTES
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Donor Camp Batch #702 or Red Cross shipment"
                    value={restockNotes}
                    onChange={e => setRestockNotes(e.target.value)}
                    style={{ width: '100%', padding: '10px', background: 'var(--input-bg)', color: 'var(--text-primary)', border: '1px solid var(--glass-border)', borderRadius: '8px', fontSize: '12px' }}
                  />
                </div>

                <div style={{ display: 'flex', gap: '10px', marginTop: '10px' }}>
                  <button
                    type="button"
                    onClick={() => setShowRestockModal(false)}
                    style={{ flex: 1, padding: '10px', background: 'transparent', border: '1px solid var(--glass-border)', borderRadius: '8px', color: 'var(--text-secondary)', cursor: 'pointer', fontWeight: 700 }}
                  >
                    CANCEL
                  </button>
                  <button
                    type="submit"
                    disabled={loading}
                    style={{ flex: 2, padding: '10px', background: 'var(--green)', border: 'none', borderRadius: '8px', color: '#000', cursor: 'pointer', fontWeight: 900 }}
                  >
                    {loading ? 'CONFIRMING...' : `CONFIRM +${restockUnits} UNITS (${restockGroup})`}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  )
}

