import { useState, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { api, geocodeAddress, reverseGeocode, getActiveContextCoords } from '../lib.js'
import LocationPickerModal from './LocationPickerModal.jsx'

const DEFAULT_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-']
const QUICK_UNITS = [1, 2, 3, 5, 10]

export default function EmergencyModal({ hospitals = [], prefillData = null, onClose, onCreated }) {
  // Mode: 'REGISTERED' | 'PIN_MAP' | 'CUSTOM_ADDRESS' | 'GPS'
  const [locationMode, setLocationMode] = useState('REGISTERED')
  const [showMapPicker, setShowMapPicker] = useState(false)

  const [form, setForm] = useState({
    hospitalId: prefillData?.hospitalId || hospitals[0]?.id || '',
    hospitalName: '',
    hospitalAddress: '',
    city: '',
    state: '',
    pincode: '',
    lat: null,
    lng: null,
    bloodGroup: prefillData?.bloodGroup || 'O+',
    urgency: prefillData?.urgency || 'CRITICAL',
    unitsNeeded: prefillData?.unitsNeeded ? Number(prefillData.unitsNeeded) : 1,
    patientName: '',
    patientPhone: '',
    notes: prefillData?.notes || '',
  })

  const [loading, setLoading] = useState(false)
  const [geocoding, setGeocoding] = useState(false)
  const [geoSuccess, setGeoSuccess] = useState(null)
  const [error, setError] = useState(null)

  // Real-time stock state
  const [targetStock, setTargetStock] = useState(null)
  const [alternativeHospitals, setAlternativeHospitals] = useState([])
  const [searchingAlternatives, setSearchingAlternatives] = useState(false)

  // Ensure form updates if hospitals or prefillData arrive after the modal mounts
  useEffect(() => {
    if (prefillData) {
      setForm(f => ({
        ...f,
        bloodGroup: prefillData.bloodGroup || f.bloodGroup,
        urgency: prefillData.urgency || f.urgency,
        unitsNeeded: prefillData.unitsNeeded ? Number(prefillData.unitsNeeded) : f.unitsNeeded,
        notes: prefillData.notes !== undefined ? prefillData.notes : f.notes,
        hospitalId: prefillData.hospitalId || f.hospitalId || hospitals[0]?.id || '',
        patientName: prefillData.patientName || f.patientName,
        patientPhone: prefillData.patientPhone || f.patientPhone,
      }))
    } else if (hospitals.length > 0 && !form.hospitalId) {
      setForm(f => ({ ...f, hospitalId: hospitals[0].id }))
    }
  }, [hospitals, prefillData])

  // Track target hospital stock whenever hospitalId or bloodGroup changes
  useEffect(() => {
    if (locationMode === 'REGISTERED' && form.hospitalId) {
      const selected = hospitals.find(h => h.id === form.hospitalId)
      if (selected) {
        const stockCount = selected.blood_stock?.[form.bloodGroup] ?? 0
        setTargetStock(stockCount)

        // If stock is less than needed, search alternative hospitals
        if (stockCount < form.unitsNeeded && selected.lat && selected.lng) {
          fetchAlternatives(form.bloodGroup, form.unitsNeeded, selected.lat, selected.lng, selected.id)
        } else {
          setAlternativeHospitals([])
        }
      }
    } else if (form.lat && form.lng) {
      fetchAlternatives(form.bloodGroup, form.unitsNeeded, form.lat, form.lng)
    }
  }, [form.hospitalId, form.bloodGroup, form.unitsNeeded, locationMode, hospitals])

  async function fetchAlternatives(group, units, lat, lng, excludeId = null) {
    setSearchingAlternatives(true)
    try {
      const results = await api.searchStockAcrossHospitals(group, units, lat, lng, excludeId)
      setAlternativeHospitals(results || [])
    } catch (err) {
      console.warn('Failed to fetch alternative hospital stocks:', err)
      setAlternativeHospitals([])
    } finally {
      setSearchingAlternatives(false)
    }
  }

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  const changeUnits = (delta) => {
    setForm(f => ({
      ...f,
      unitsNeeded: Math.max(1, Math.min(100, (Number(f.unitsNeeded) || 1) + delta))
    }))
  }

  // Geocode manual address
  async function handleGeocodeManualAddress() {
    const fullAddress = [form.hospitalAddress, form.city, form.state, form.pincode].filter(Boolean).join(', ')
    if (!fullAddress.trim()) {
      setError('Please enter at least an address or city before geocoding.')
      return
    }
    setGeocoding(true)
    setError(null)
    setGeoSuccess(null)
    try {
      const result = await geocodeAddress(fullAddress)
      if (result) {
        setForm(f => ({
          ...f,
          lat: result.lat,
          lng: result.lng,
        }))
        setGeoSuccess(`Geocoded: [${result.lat.toFixed(4)}, ${result.lng.toFixed(4)}]`)
        // Check stock around these coordinates
        fetchAlternatives(form.bloodGroup, form.unitsNeeded, result.lat, result.lng)
      } else {
        setError('Could not locate address on OpenStreetMap. Please verify street/city or use GPS.')
      }
    } catch (err) {
      setError('Geocoding service error. Try again.')
    } finally {
      setGeocoding(false)
    }
  }

  // Use Browser GPS
  async function handleUseGPS() {
    if (!navigator.geolocation) {
      setError('Geolocation is not supported by your browser.')
      return
    }
    setGeocoding(true)
    setError(null)
    setGeoSuccess(null)
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos.coords.latitude
        const lng = pos.coords.longitude
        setForm(f => ({ ...f, lat, lng }))
        setGeoSuccess(`GPS Acquired: [${lat.toFixed(4)}, ${lng.toFixed(4)}]`)
        try {
          const rev = await reverseGeocode(lat, lng)
          if (rev) {
            setForm(f => ({ ...f, hospitalAddress: rev }))
          }
        } catch (_) {}
        fetchAlternatives(form.bloodGroup, form.unitsNeeded, lat, lng)
        setGeocoding(false)
      },
      (err) => {
        setError(`GPS Error: ${err.message}. Please enter address manually.`)
        setGeocoding(false)
      },
      { enableHighAccuracy: true, timeout: 10000 }
    )
  }

  async function handleSubmit(e) {
    e.preventDefault()
    setLoading(true)
    setError(null)

    try {
      let reqLat = form.lat
      let reqLng = form.lng
      let hospitalId = form.hospitalId
      let hospitalName = form.hospitalName
      let hospitalAddress = form.hospitalAddress

      if (locationMode === 'REGISTERED') {
        if (!hospitalId) throw new Error('Please select a registered hospital.')
        const h = hospitals.find(x => x.id === hospitalId)
        if (!h) throw new Error('Invalid hospital selected.')
        reqLat = Number(h.lat)
        reqLng = Number(h.lng)
        hospitalName = h.name
        hospitalAddress = h.address || ''
      } else {
        // PIN_MAP, GPS, or CUSTOM_ADDRESS
        if (reqLat == null || reqLng == null) {
          throw new Error('Please pin your location on the map, geocode the address, or acquire GPS coordinates first.')
        }
        if (!hospitalName) {
          hospitalName = locationMode === 'PIN_MAP' ? 'Emergency Pinned Site' : 'Emergency Patient Site'
        }
      }

      const payload = {
        hospitalId: locationMode === 'REGISTERED' ? hospitalId : undefined,
        hospitalName: hospitalName || undefined,
        hospitalAddress: hospitalAddress || undefined,
        city: form.city || undefined,
        state: form.state || undefined,
        pincode: form.pincode || undefined,
        patientName: form.patientName || undefined,
        patientPhone: form.patientPhone || undefined,
        bloodGroup: form.bloodGroup,
        urgency: form.urgency,
        lat: Number(reqLat),
        lng: Number(reqLng),
        unitsNeeded: Number(form.unitsNeeded) || 1,
        notes: form.notes || '',
      }

      const result = await api.createRequest(payload)
      onCreated?.(result)
      onClose()
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  const selectedHospital = hospitals.find(h => h.id === form.hospitalId)
  const isFullStockAtTarget = locationMode === 'REGISTERED' && targetStock != null && targetStock >= form.unitsNeeded
  const isPartialStockAtTarget = locationMode === 'REGISTERED' && targetStock != null && targetStock > 0 && targetStock < form.unitsNeeded
  const isZeroStockAtTarget = locationMode === 'REGISTERED' && targetStock === 0

  return (
    <AnimatePresence>
      <motion.div
        className="modal-backdrop"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: 1000,
          background: 'rgba(0,0,0,0.88)',
          backdropFilter: 'blur(14px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '20px',
        }}
      >
        <motion.div
          className="modal glass emergency-modal-card"
          initial={{ scale: 0.92, opacity: 0, y: 30 }}
          animate={{ scale: 1, opacity: 1, y: 0 }}
          exit={{ scale: 0.92, opacity: 0 }}
          transition={{ type: 'spring', damping: 26, stiffness: 380 }}
          onClick={e => e.stopPropagation()}
          style={{
            width: '100%',
            maxWidth: '620px',
            maxHeight: '92vh',
            overflowY: 'auto',
            padding: '32px',
            background: 'var(--bg-surface)',
            border: '1px solid var(--glass-border)',
            borderRadius: '24px',
            boxShadow: 'var(--card-shadow)',
          }}
        >
          {/* Header */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
            <div style={{ fontSize: '24px', color: 'var(--red)', letterSpacing: '-0.5px', fontWeight: 900, display: 'flex', alignItems: 'center', gap: '10px' }}>
              TRIGGER EMERGENCY ALERT
            </div>
            <button
              onClick={onClose}
              style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', fontSize: '20px', cursor: 'pointer', padding: '4px 8px' }}
            >
              ✕
            </button>
          </div>
          <p style={{ color: 'var(--text-secondary)', marginBottom: '20px', fontSize: '13px', fontWeight: 500 }}>
            Broadcast real-time blood requirements, automatically route nearby hospital stock, and alert sector donors.
          </p>

          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
            
            {/* ── Location Mode Selector ── */}
            <div className="form-group">
              <label style={{ color: 'var(--text-muted)', display: 'block', marginBottom: '8px', fontSize: '11px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                Emergency Location Source
              </label>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '8px' }}>
                {[
                  { id: 'REGISTERED', label: 'Registered Hospital' },
                  { id: 'PIN_MAP', label: 'Pin on Map' },
                  { id: 'CUSTOM_ADDRESS', label: 'Custom Address' },
                  { id: 'GPS', label: 'Device GPS' },
                ].map(mode => (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => {
                      setLocationMode(mode.id)
                      setError(null)
                      setGeoSuccess(null)
                      if (mode.id === 'PIN_MAP') {
                        setShowMapPicker(true)
                      } else if (mode.id === 'GPS') {
                        handleUseGPS()
                      }
                    }}
                    style={{
                      padding: '10px 8px',
                      borderRadius: '10px',
                      fontSize: '12px',
                      fontWeight: 700,
                      cursor: 'pointer',
                      transition: 'all 0.2s',
                      background: locationMode === mode.id ? 'var(--red)' : 'rgba(255,255,255,0.05)',
                      color: locationMode === mode.id ? '#fff' : 'var(--text-secondary)',
                      border: locationMode === mode.id ? '1px solid var(--red-bright)' : '1px solid var(--glass-border)',
                    }}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Mode: Pin on Map */}
            {locationMode === 'PIN_MAP' && (
              <div style={{ background: 'rgba(255,255,255,0.02)', padding: '16px', borderRadius: '14px', border: '1px solid var(--glass-border)', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <div style={{ fontSize: '13px', fontWeight: 800, color: 'var(--red-bright)' }}>Interactive Google Map Pin</div>
                    <div style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>
                      {form.lat && form.lng ? `Pinned at: ${Number(form.lat).toFixed(4)}, ${Number(form.lng).toFixed(4)}` : 'Click the button to drop a pin at the emergency location'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowMapPicker(true)}
                    style={{ padding: '8px 14px', borderRadius: '8px', background: 'var(--red)', color: '#fff', border: 'none', fontWeight: 800, fontSize: '11px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4 }}
                  >
                    {form.lat ? 'Adjust Pin on Map' : 'Open Map & Pin'}
                  </button>
                </div>

                {form.lat && form.lng && (
                  <div style={{ background: 'rgba(255,26,60,0.08)', border: '1px solid rgba(255,26,60,0.25)', borderRadius: '10px', padding: '10px 12px' }}>
                    <div style={{ fontSize: '12px', fontWeight: 800, color: '#fff' }}>
                      {form.hospitalAddress || 'Selected Pinned Coordinate'}
                    </div>
                    {(form.city || form.state) && (
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: 2 }}>
                        {[form.city, form.state, form.pincode].filter(Boolean).join(', ')}
                      </div>
                    )}
                  </div>
                )}

                <div>
                  <label style={{ color: 'var(--text-muted)', display: 'block', marginBottom: '4px', fontSize: '11px', fontWeight: 800 }}>
                    Emergency Site / Facility Name (Optional)
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Apollo Jubilee Emergency Ward, Sector 3..."
                    value={form.hospitalName}
                    onChange={e => set('hospitalName', e.target.value)}
                    style={{ width: '100%', background: 'rgba(0,0,0,0.4)', color: '#fff', border: '1px solid var(--glass-border)', padding: '10px 12px', borderRadius: '10px', outline: 'none', fontSize: '12px' }}
                  />
                </div>
              </div>
            )}

            {/* Mode 1: Registered Hospital Selector */}
            {locationMode === 'REGISTERED' && (
              <div className="form-group" style={{ background: 'rgba(255,255,255,0.02)', padding: '16px', borderRadius: '14px', border: '1px solid var(--glass-border)' }}>
                <label style={{ color: 'var(--text-muted)', display: 'block', marginBottom: '6px', fontSize: '11px', fontWeight: 800 }}>
                  Target Hospital Facility
                </label>
                <select
                  className="form-input form-select"
                  value={form.hospitalId}
                  onChange={e => set('hospitalId', e.target.value)}
                  style={{ width: '100%', padding: '12px', borderRadius: '10px', outline: 'none', cursor: 'pointer', fontSize: '13px' }}
                >
                  {hospitals.length === 0 && <option value="">Loading registries...</option>}
                  {hospitals.map(h => (
                    <option key={h.id} value={h.id}>
                      {h.name} — {h.address || h.city || 'Sector Hub'}
                    </option>
                  ))}
                </select>

                {/* Target Hospital Live Stock Indicator */}
                {selectedHospital && (
                  <div style={{ marginTop: '12px', padding: '12px', borderRadius: '10px', background: isFullStockAtTarget ? 'rgba(0, 242, 173, 0.08)' : isPartialStockAtTarget ? 'rgba(255, 184, 0, 0.08)' : 'rgba(255, 26, 60, 0.08)', border: `1px solid ${isFullStockAtTarget ? 'rgba(0, 242, 173, 0.3)' : isPartialStockAtTarget ? 'rgba(255, 184, 0, 0.3)' : 'rgba(255, 26, 60, 0.3)'}` }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: '12px', fontWeight: 700, color: '#fff' }}>
                        {selectedHospital.name} Inventory for {form.bloodGroup}:
                      </span>
                      <span style={{ fontSize: '14px', fontWeight: 900, color: isFullStockAtTarget ? 'var(--green)' : isPartialStockAtTarget ? 'var(--amber)' : 'var(--red)' }}>
                        {targetStock ?? 0} Units Available
                      </span>
                    </div>
                    <div style={{ fontSize: '11px', marginTop: '4px', color: 'var(--text-secondary)' }}>
                      {isFullStockAtTarget && `Complete stock available on-site! Units will be reserved immediately.`}
                      {isPartialStockAtTarget && `Partial stock available (${targetStock} of ${form.unitsNeeded}). Will reserve ${targetStock} units & route shortage (${form.unitsNeeded - targetStock} units).`}
                      {isZeroStockAtTarget && `Zero units in target facility! RedPulse will search nearby hospitals and broadcast to donors.`}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Mode 2: GPS Location */}
            {locationMode === 'GPS' && (
              <div style={{ background: 'rgba(255,255,255,0.02)', padding: '16px', borderRadius: '14px', border: '1px solid var(--glass-border)', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <div style={{ fontSize: '13px', fontWeight: 800, color: '#fff' }}>GPS Sector Detection</div>
                    <div style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>
                      {form.lat && form.lng ? `Lat: ${Number(form.lat).toFixed(4)}, Lng: ${Number(form.lng).toFixed(4)}` : 'Coordinates not yet acquired'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleUseGPS}
                    disabled={geocoding}
                    style={{ padding: '8px 14px', borderRadius: '8px', background: 'var(--blue)', color: '#fff', border: 'none', fontWeight: 700, fontSize: '11px', cursor: 'pointer' }}
                  >
                    {geocoding ? 'Detecting...' : '↻ Re-detect GPS'}
                  </button>
                </div>
                {form.hospitalAddress && (
                  <div style={{ fontSize: '12px', color: 'var(--text-primary)', background: 'rgba(0,0,0,0.3)', padding: '8px 12px', borderRadius: '8px' }}>
                    {form.hospitalAddress}
                  </div>
                )}
              </div>
            )}

            {/* Mode 3: Custom Address with OpenStreetMap Nominatim */}
            {locationMode === 'CUSTOM_ADDRESS' && (
              <div style={{ background: 'rgba(255,255,255,0.02)', padding: '16px', borderRadius: '14px', border: '1px solid var(--glass-border)', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <div>
                  <label style={{ color: 'var(--text-muted)', display: 'block', marginBottom: '4px', fontSize: '11px', fontWeight: 800 }}>Hospital / Facility Name</label>
                  <input
                    type="text"
                    placeholder="e.g. City General Trauma Center or Field Unit 4"
                    value={form.hospitalName}
                    onChange={e => set('hospitalName', e.target.value)}
                    style={{ width: '100%', background: 'rgba(0,0,0,0.4)', color: '#fff', border: '1px solid var(--glass-border)', padding: '10px 12px', borderRadius: '10px', outline: 'none', fontSize: '12px' }}
                  />
                </div>
                <div>
                  <label style={{ color: 'var(--text-muted)', display: 'block', marginBottom: '4px', fontSize: '11px', fontWeight: 800 }}>Street Address</label>
                  <input
                    type="text"
                    placeholder="e.g. 124 Marine Drive, Nariman Point"
                    value={form.hospitalAddress}
                    onChange={e => set('hospitalAddress', e.target.value)}
                    style={{ width: '100%', background: 'rgba(0,0,0,0.4)', color: '#fff', border: '1px solid var(--glass-border)', padding: '10px 12px', borderRadius: '10px', outline: 'none', fontSize: '12px' }}
                  />
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr', gap: '8px' }}>
                  <div>
                    <label style={{ color: 'var(--text-muted)', display: 'block', marginBottom: '4px', fontSize: '11px', fontWeight: 800 }}>City</label>
                    <input
                      type="text"
                      placeholder="Mumbai"
                      value={form.city}
                      onChange={e => set('city', e.target.value)}
                      style={{ width: '100%', background: 'rgba(0,0,0,0.4)', color: '#fff', border: '1px solid var(--glass-border)', padding: '10px 12px', borderRadius: '10px', outline: 'none', fontSize: '12px' }}
                    />
                  </div>
                  <div>
                    <label style={{ color: 'var(--text-muted)', display: 'block', marginBottom: '4px', fontSize: '11px', fontWeight: 800 }}>State</label>
                    <input
                      type="text"
                      placeholder="MH"
                      value={form.state}
                      onChange={e => set('state', e.target.value)}
                      style={{ width: '100%', background: 'rgba(0,0,0,0.4)', color: '#fff', border: '1px solid var(--glass-border)', padding: '10px 12px', borderRadius: '10px', outline: 'none', fontSize: '12px' }}
                    />
                  </div>
                  <div>
                    <label style={{ color: 'var(--text-muted)', display: 'block', marginBottom: '4px', fontSize: '11px', fontWeight: 800 }}>Pincode</label>
                    <input
                      type="text"
                      placeholder="400021"
                      value={form.pincode}
                      onChange={e => set('pincode', e.target.value)}
                      style={{ width: '100%', background: 'rgba(0,0,0,0.4)', color: '#fff', border: '1px solid var(--glass-border)', padding: '10px 12px', borderRadius: '10px', outline: 'none', fontSize: '12px' }}
                    />
                  </div>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '4px', flexWrap: 'wrap', gap: 8 }}>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button
                      type="button"
                      onClick={() => setShowMapPicker(true)}
                      style={{ padding: '8px 14px', borderRadius: '8px', background: 'rgba(255, 26, 60, 0.15)', color: 'var(--red)', border: '1px solid rgba(255, 26, 60, 0.35)', fontWeight: 800, fontSize: '11px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4 }}
                    >
                      Pin on Map
                    </button>
                    <button
                      type="button"
                      onClick={handleGeocodeManualAddress}
                      disabled={geocoding}
                      style={{ padding: '8px 14px', borderRadius: '8px', background: 'rgba(255,255,255,0.1)', color: '#fff', border: '1px solid var(--glass-border)', fontWeight: 700, fontSize: '11px', cursor: 'pointer' }}
                    >
                      {geocoding ? 'Geocoding...' : 'Geocode Location'}
                    </button>
                  </div>
                  {geoSuccess && (
                    <span style={{ fontSize: '11px', color: 'var(--green)', fontWeight: 700 }}>
                      ✓ {geoSuccess}
                    </span>
                  )}
                </div>
              </div>
            )}

            {/* ── Alternative Hospitals Stock Routing Preview (When shortage occurs) ── */}
            {(isPartialStockAtTarget || isZeroStockAtTarget || locationMode !== 'REGISTERED') && alternativeHospitals.length > 0 && (
              <div style={{ background: 'rgba(0, 149, 255, 0.05)', padding: '14px', borderRadius: '14px', border: '1px solid rgba(0, 149, 255, 0.2)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                  <span style={{ fontSize: '12px', fontWeight: 800, color: 'var(--blue)' }}>
                    NEARBY HOSPITALS WITH COMPATIBLE {form.bloodGroup} STOCK
                  </span>
                  <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                    Auto-routed on Broadcast
                  </span>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  {alternativeHospitals.slice(0, 3).map((alt) => (
                    <div
                      key={alt.id}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        background: 'rgba(0, 0, 0, 0.3)',
                        padding: '8px 12px',
                        borderRadius: '8px',
                        border: '1px solid rgba(255,255,255,0.05)',
                        fontSize: '12px',
                      }}
                    >
                      <div>
                        <div style={{ fontWeight: 700, color: '#fff' }}>{alt.name}</div>
                        <div style={{ fontSize: '10px', color: 'var(--text-secondary)' }}>
                          {alt.distanceKm != null ? `${alt.distanceKm.toFixed(1)} km away` : alt.address || 'Sector'}
                        </div>
                      </div>
                      <div style={{ textAlign: 'right' }}>
                        <span style={{ color: 'var(--green)', fontWeight: 800, fontSize: '12px' }}>
                          {alt.exactStock} units ({form.bloodGroup})
                        </span>
                        {alt.totalCompatibleStock > alt.exactStock && (
                          <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>
                            +{alt.totalCompatibleStock - alt.exactStock} compatible
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* ── Blood Group & Urgency ── */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
              <div className="form-group">
                <label className="form-label" style={{ color: 'var(--text-muted)', display: 'block', marginBottom: '6px', fontSize: '11px', fontWeight: 800 }}>
                  Blood Group Required
                </label>
                <select
                  className="form-input form-select"
                  value={form.bloodGroup}
                  onChange={e => set('bloodGroup', e.target.value)}
                  style={{ width: '100%', padding: '12px', borderRadius: '12px', outline: 'none' }}
                >
                  {DEFAULT_GROUPS.map(bg => <option key={bg} value={bg}>{bg}</option>)}
                </select>
              </div>
              <div className="form-group">
                <label className="form-label" style={{ color: 'var(--text-muted)', display: 'block', marginBottom: '6px', fontSize: '11px', fontWeight: 800 }}>
                  Urgency Level
                </label>
                <select
                  className="form-input form-select"
                  value={form.urgency}
                  onChange={e => set('urgency', e.target.value)}
                  style={{ width: '100%', padding: '12px', borderRadius: '12px', outline: 'none' }}
                >
                  <option value="CRITICAL">CRITICAL (Immediate Life Hazard)</option>
                  <option value="HIGH">HIGH (Surgery / Urgent)</option>
                  <option value="NORMAL">NORMAL (Pre-scheduled / Backup)</option>
                </select>
              </div>
            </div>

            {/* ── Units Needed Controller ── */}
            <div className="form-group">
              <label className="form-label" style={{ color: 'var(--text-muted)', display: 'block', marginBottom: '6px', fontSize: '11px', fontWeight: 800 }}>
                Units Needed (Blood Volume / Bags)
              </label>
              <div className="unit-counter">
                <button
                  type="button"
                  className="unit-btn"
                  onClick={() => changeUnits(-1)}
                  disabled={form.unitsNeeded <= 1}
                  title="Decrease units"
                >
                  −
                </button>
                <input
                  type="number"
                  className="unit-input"
                  min="1"
                  max="100"
                  value={form.unitsNeeded}
                  onChange={e => set('unitsNeeded', Math.max(1, Math.min(100, parseInt(e.target.value) || 1)))}
                />
                <button
                  type="button"
                  className="unit-btn"
                  onClick={() => changeUnits(1)}
                  title="Increase units"
                >
                  +
                </button>
              </div>
              <div className="unit-quick-chips">
                {QUICK_UNITS.map(q => (
                  <button
                    key={q}
                    type="button"
                    className={`unit-chip ${Number(form.unitsNeeded) === q ? 'active' : ''}`}
                    onClick={() => set('unitsNeeded', q)}
                  >
                    {q} {q === 1 ? 'Unit' : 'Units'}
                  </button>
                ))}
              </div>
            </div>

            {/* ── Patient Details ── */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
              <div className="form-group">
                <label className="form-label" style={{ color: 'var(--text-muted)', display: 'block', marginBottom: '6px', fontSize: '11px', fontWeight: 800 }}>
                  Patient Full Name (Optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g. John Doe / ICU Patient #4"
                  value={form.patientName}
                  onChange={e => set('patientName', e.target.value)}
                  style={{ width: '100%', background: 'rgba(255,255,255,0.05)', color: '#fff', border: '1px solid var(--glass-border)', padding: '12px', borderRadius: '12px', outline: 'none', fontSize: '13px' }}
                />
              </div>
              <div className="form-group">
                <label className="form-label" style={{ color: 'var(--text-muted)', display: 'block', marginBottom: '6px', fontSize: '11px', fontWeight: 800 }}>
                  Emergency Contact / Phone
                </label>
                <input
                  type="text"
                  placeholder="e.g. +91 98765 43210"
                  value={form.patientPhone}
                  onChange={e => set('patientPhone', e.target.value)}
                  style={{ width: '100%', background: 'rgba(255,255,255,0.05)', color: '#fff', border: '1px solid var(--glass-border)', padding: '12px', borderRadius: '12px', outline: 'none', fontSize: '13px' }}
                />
              </div>
            </div>

            <div className="form-group">
              <label className="form-label" style={{ color: 'var(--text-muted)', display: 'block', marginBottom: '6px', fontSize: '11px', fontWeight: 800 }}>
                Operational Notes
              </label>
              <textarea
                className="form-input"
                placeholder="Specific clinical guidance, OT room number, or blood component instructions..."
                style={{ width: '100%', background: 'rgba(255,255,255,0.05)', color: '#fff', border: '1px solid var(--glass-border)', padding: '12px', borderRadius: '12px', minHeight: '60px', resize: 'none', outline: 'none', fontSize: '13px' }}
                value={form.notes}
                onChange={e => set('notes', e.target.value)}
              />
            </div>

            {error && (
              <motion.p
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                style={{ color: '#ff1a3c', fontSize: '13px', fontWeight: 800, textAlign: 'center', background: 'rgba(255,26,60,0.1)', padding: '10px', borderRadius: '12px', border: '1px solid rgba(255,26,60,0.2)' }}
              >
                {error}
              </motion.p>
            )}

            <div style={{ display: 'flex', gap: 16, marginTop: '8px' }}>
              <button
                type="button"
                onClick={onClose}
                style={{ flex: 1, padding: '14px', background: 'transparent', border: '1px solid var(--glass-border)', borderRadius: '12px', color: 'var(--text-secondary)', cursor: 'pointer', fontWeight: 800 }}
              >
                CANCEL
              </button>
              <button
                type="submit"
                className="emergency-btn"
                style={{ flex: 2 }}
                disabled={loading}
              >
                {loading
                  ? 'ROUTING & BROADCASTING...'
                  : isFullStockAtTarget
                  ? `FULFILL INTERNALLY (${form.unitsNeeded} ${form.unitsNeeded === 1 ? 'UNIT' : 'UNITS'})`
                  : `EXECUTE BROADCAST (${form.unitsNeeded} ${form.unitsNeeded === 1 ? 'UNIT' : 'UNITS'})`}
              </button>
            </div>
          </form>
        </motion.div>
      </motion.div>

      {showMapPicker && (
        <LocationPickerModal
          isOpen={showMapPicker}
          onClose={() => setShowMapPicker(false)}
          initialLat={form.lat || getActiveContextCoords().lat}
          initialLng={form.lng || getActiveContextCoords().lng}
          initialAddress={form.hospitalAddress}
          title="Pin Emergency Incident Location"
          onConfirm={(loc) => {
            setForm(prev => ({
              ...prev,
              lat: loc.lat,
              lng: loc.lng,
              hospitalAddress: loc.address || loc.fullAddress || prev.hospitalAddress,
              city: loc.city || prev.city,
              state: loc.state || prev.state,
              pincode: loc.pincode || prev.pincode,
              hospitalName: prev.hospitalName || loc.displayName || 'Emergency Pinned Site',
            }))
            setLocationMode('PIN_MAP')
            setGeoSuccess(`Map Pinned: [${loc.lat.toFixed(4)}, ${loc.lng.toFixed(4)}] ${loc.address || ''}`)
            fetchAlternatives(form.bloodGroup, form.unitsNeeded, loc.lat, loc.lng)
          }}
        />
      )}
    </AnimatePresence>
  )
}

