import { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { api, geocodeAddress, reverseGeocode, fetchAddressSuggestions, resolveGooglePlaceLocation } from '../lib.js';
import LocationPickerModal from './LocationPickerModal.jsx';

const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];

export default function EditHospitalModal({ hospital, onClose, onUpdated, onDeleted }) {
  const [loading, setLoading] = useState(false);
  const [geocoding, setGeocoding] = useState(false);
  const [geoStatus, setGeoStatus] = useState(null);
  const [error, setError] = useState('');
  const [showMapPicker, setShowMapPicker] = useState(false);

  // ── Real-Time Address Autocomplete State ──
  const [suggestions, setSuggestions] = useState([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [searchingSuggestions, setSearchingSuggestions] = useState(false);
  const debounceTimerRef = useRef(null);
  const suggestionsBoxRef = useRef(null);

  // Handle clicking outside suggestions dropdown
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (suggestionsBoxRef.current && !suggestionsBoxRef.current.contains(event.target)) {
        setShowSuggestions(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    };
  }, []);

  let initialStock = hospital.blood_stock;
  if (typeof initialStock === 'string') {
    try { initialStock = JSON.parse(initialStock); } catch { initialStock = {}; }
  }
  initialStock = initialStock || {};

  const [form, setForm] = useState({
    name: hospital.name || '',
    address: hospital.address || '',
    city: hospital.city || 'Mumbai',
    state: hospital.state || 'Maharashtra',
    pincode: hospital.pincode || '',
    lat: hospital.lat != null ? Number(hospital.lat) : 19.0760,
    lng: hospital.lng != null ? Number(hospital.lng) : 72.8777,
    contactPhone: hospital.contact_phone || '',
    bloodStock: {
      'A+': initialStock['A+'] ?? 0,
      'A-': initialStock['A-'] ?? 0,
      'B+': initialStock['B+'] ?? 0,
      'B-': initialStock['B-'] ?? 0,
      'AB+': initialStock['AB+'] ?? 0,
      'AB-': initialStock['AB-'] ?? 0,
      'O+': initialStock['O+'] ?? 0,
      'O-': initialStock['O-'] ?? 0,
    }
  });

  const handleAddressChange = (e) => {
    const val = e.target.value;
    setForm(prev => ({ ...prev, address: val }));
    
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);

    if (!val || val.trim().length < 2) {
      setSuggestions([]);
      setShowSuggestions(false);
      setSearchingSuggestions(false);
      return;
    }

    setShowSuggestions(true);
    setSearchingSuggestions(true);

    debounceTimerRef.current = setTimeout(async () => {
      try {
        const results = await fetchAddressSuggestions(val, { lat: form.lat, lng: form.lng });
        setSuggestions(results);
      } catch (err) {
        console.warn('Autocomplete fetch error:', err);
      } finally {
        setSearchingSuggestions(false);
      }
    }, 220);
  };

  const handleSelectSuggestion = async (loc) => {
    // If it's a Google Place without direct lat/lng, resolve via Google Maps Geocoder
    if (loc.placeId && (loc.lat == null || loc.lng == null)) {
      setGeoStatus('Resolving location via Google Maps...');
      try {
        const details = await resolveGooglePlaceLocation(loc.placeId);
        if (details) {
          setForm(prev => ({
            ...prev,
            address: details.address || loc.title || prev.address,
            city: details.city || prev.city,
            state: details.state || prev.state,
            pincode: details.pincode || prev.pincode,
            lat: details.lat,
            lng: details.lng,
          }));
          setShowSuggestions(false);
          setGeoStatus(`✓ Google Maps Synced: ${details.displayName || loc.title} [${Number(details.lat).toFixed(4)}, ${Number(details.lng).toFixed(4)}]`);
          setError('');
          return;
        }
      } catch (err) {
        console.warn('Google Place resolve failed:', err);
      }
    }

    setForm(prev => ({
      ...prev,
      address: loc.address || loc.title || prev.address,
      city: loc.city || prev.city,
      state: loc.state || prev.state,
      pincode: loc.pincode || prev.pincode,
      lat: loc.lat != null ? Number(loc.lat) : prev.lat,
      lng: loc.lng != null ? Number(loc.lng) : prev.lng,
    }));
    setShowSuggestions(false);
    setGeoStatus(`✓ Synced: ${loc.title} [${Number(loc.lat).toFixed(4)}, ${Number(loc.lng).toFixed(4)}]`);
    setError('');
  };

  const setStock = (bg, val) => {
    setForm(prev => ({
      ...prev,
      bloodStock: {
        ...prev.bloodStock,
        [bg]: Math.max(0, parseInt(val) || 0)
      }
    }));
  };

  const handleGeocode = async () => {
    const full = [form.address, form.city, form.state, form.pincode].filter(Boolean).join(', ');
    if (!full.trim()) {
      setError('Please provide an address or city to geocode.');
      return;
    }
    setGeocoding(true);
    setError('');
    setGeoStatus(null);
    try {
      const res = await geocodeAddress(full);
      if (res) {
        setForm(prev => ({ ...prev, lat: res.lat, lng: res.lng }));
        setGeoStatus(`Geocoded: [${res.lat.toFixed(4)}, ${res.lng.toFixed(4)}]`);
      } else {
        setError('Location not found on OpenStreetMap. Try refining the address.');
      }
    } catch {
      setError('Geocoding service unavailable.');
    } finally {
      setGeocoding(false);
    }
  };

  const handleUseGPS = () => {
    if (!navigator.geolocation) {
      setError('Geolocation not supported in this browser.');
      return;
    }
    setGeocoding(true);
    setError('');
    setGeoStatus(null);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        setForm(prev => ({ ...prev, lat, lng }));
        setGeoStatus(`GPS Acquired: [${lat.toFixed(4)}, ${lng.toFixed(4)}]`);
        try {
          const rev = await reverseGeocode(lat, lng);
          if (rev) setForm(prev => ({ ...prev, address: rev }));
        } catch (_) {}
        setGeocoding(false);
      },
      (err) => {
        setError(`GPS Error: ${err.message}`);
        setGeocoding(false);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const updated = await api.updateHospital(hospital.id, {
        name: form.name,
        address: form.address,
        city: form.city,
        state: form.state,
        pincode: form.pincode,
        lat: Number(form.lat),
        lng: Number(form.lng),
        contactPhone: form.contactPhone,
        bloodStock: form.bloodStock
      });
      onUpdated?.({ ...hospital, ...form, ...updated });
      onClose();
    } catch (err) {
      setError(err.message || 'Failed to update hospital');
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async () => {
    const confirm = window.confirm(`Are you sure you want to delete facility "${hospital.name}" from the network?`);
    if (!confirm) return;
    setLoading(true);
    try {
      await api.deleteHospital(hospital.id);
      onDeleted?.(hospital.id);
      onClose();
    } catch (err) {
      alert('Failed to delete hospital: ' + (err.message || 'Unknown error'));
      setLoading(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.85)', zIndex: 1100, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
      <motion.div
        className="glass"
        onClick={e => e.stopPropagation()}
        initial={{ scale: 0.9, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        style={{ width: '100%', maxWidth: '640px', maxHeight: '90vh', overflowY: 'auto', padding: '32px', background: 'var(--bg-surface)', borderRadius: '24px', border: '1px solid var(--glass-border)', color: 'var(--text-primary)' }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <div>
            <h2 style={{ fontSize: 20, fontWeight: 900, color: 'var(--blue)' }}>EDIT HOSPITAL FACILITY</h2>
            <p style={{ fontSize: 12, color: 'var(--text-secondary)' }}>Modify facility credentials, address coordinates, and blood bank stock</p>
          </div>
          <button onClick={onClose} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: 20, cursor: 'pointer' }}>✕</button>
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="form-group">
            <label style={{ fontSize: 11, fontWeight: 800, color: 'var(--text-muted)', display: 'block', marginBottom: 4 }}>
              FACILITY NAME *
            </label>
            <input
              type="text"
              required
              value={form.name}
              onChange={e => setForm({ ...form, name: e.target.value })}
              className="form-input"
              style={{ width: '100%', padding: '10px 12px' }}
            />
          </div>

          <div style={{ padding: 14, background: 'rgba(255,255,255,0.02)', borderRadius: 12, border: '1px solid var(--glass-border)', display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 11, fontWeight: 800, color: 'var(--red-bright)' }}>LOCATION & ADDRESS</span>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={() => setShowMapPicker(true)}
                  style={{ background: 'rgba(255, 26, 60, 0.15)', color: 'var(--red)', border: '1px solid rgba(255, 26, 60, 0.35)', padding: '4px 10px', borderRadius: 6, fontSize: 10, fontWeight: 800, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4 }}
                >
                  Pin on Map
                </button>
                <button
                  type="button"
                  onClick={handleUseGPS}
                  disabled={geocoding}
                  style={{ background: 'rgba(0, 149, 255, 0.15)', color: 'var(--blue)', border: '1px solid rgba(0, 149, 255, 0.3)', padding: '4px 8px', borderRadius: 6, fontSize: 10, fontWeight: 800, cursor: 'pointer' }}
                >
                  {geocoding ? 'Locating...' : 'Use GPS'}
                </button>
                <button
                  type="button"
                  onClick={handleGeocode}
                  disabled={geocoding}
                  style={{ background: 'rgba(255, 26, 60, 0.15)', color: 'var(--red-bright)', border: '1px solid rgba(255, 26, 60, 0.3)', padding: '4px 8px', borderRadius: 6, fontSize: 10, fontWeight: 800, cursor: 'pointer' }}
                >
                  {geocoding ? 'Geocoding...' : 'Geocode'}
                </button>
              </div>
            </div>

            <div style={{ position: 'relative' }} ref={suggestionsBoxRef}>
              <div style={{ position: 'relative' }}>
                <input
                  type="text"
                  placeholder="Street address (e.g. Bandra West, Lilavati, KL University...)"
                  value={form.address}
                  onChange={handleAddressChange}
                  onFocus={() => {
                    if (form.address && form.address.trim().length >= 2 && suggestions.length > 0) {
                      setShowSuggestions(true);
                    }
                  }}
                  style={{ width: '100%', padding: '8px 10px', paddingRight: form.address ? '30px' : '10px', background: 'rgba(0,0,0,0.2)', color: 'var(--text-primary)', border: '1px solid var(--glass-border)', borderRadius: 8, fontSize: 12 }}
                />
                {form.address && (
                  <button
                    type="button"
                    onClick={() => {
                      setForm(prev => ({ ...prev, address: '' }));
                      setSuggestions([]);
                      setShowSuggestions(false);
                    }}
                    style={{
                      position: 'absolute',
                      right: '8px',
                      top: '50%',
                      transform: 'translateY(-50%)',
                      background: 'none',
                      border: 'none',
                      color: 'var(--text-muted)',
                      fontSize: '13px',
                      cursor: 'pointer',
                      padding: 0
                    }}
                  >
                    ✕
                  </button>
                )}
              </div>

              {/* ── Real-Time Location Suggestions ── */}
              <AnimatePresence>
                {showSuggestions && (
                  <motion.div
                    className="location-suggestions-dropdown"
                    initial={{ opacity: 0, y: -4, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -4, scale: 0.98 }}
                    transition={{ duration: 0.15 }}
                  >
                    <div className="suggestion-header">
                      <span className="suggestion-header-title">REAL-TIME LOCATION SUGGESTIONS</span>
                      <span className="suggestion-header-badge">OSM &amp; GOOGLE MAPS</span>
                    </div>

                    {suggestions.length === 0 && !searchingSuggestions ? (
                      <div className="suggestion-empty">
                        No locations found. Press Geocode or refine address.
                      </div>
                    ) : (
                      suggestions.map((loc, idx) => (
                        <div
                          key={loc.id || idx}
                          onClick={() => handleSelectSuggestion(loc)}
                          className="suggestion-item"
                        >
                          <span className="suggestion-icon">
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>
                          </span>
                          <div className="suggestion-body">
                            <div className="suggestion-title">
                              {loc.title}
                            </div>
                            <div className="suggestion-subtitle">
                              {loc.subtitle || loc.address}
                            </div>
                          </div>
                        </div>
                      ))
                    )}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr', gap: 8 }}>
              <input
                type="text"
                placeholder="City"
                value={form.city}
                onChange={e => setForm({ ...form, city: e.target.value })}
                className="form-input"
                style={{ width: '100%', padding: '8px 10px', fontSize: 12 }}
              />
              <input
                type="text"
                placeholder="State"
                value={form.state}
                onChange={e => setForm({ ...form, state: e.target.value })}
                className="form-input"
                style={{ width: '100%', padding: '8px 10px', fontSize: 12 }}
              />
              <input
                type="text"
                placeholder="Pincode"
                value={form.pincode}
                onChange={e => setForm({ ...form, pincode: e.target.value })}
                className="form-input"
                style={{ width: '100%', padding: '8px 10px', fontSize: 12 }}
              />
            </div>

            <div style={{ fontSize: 10, fontFamily: 'monospace', color: 'var(--text-muted)', display: 'flex', justifyContent: 'space-between' }}>
              <span>COORDS: {Number(form.lat).toFixed(4)}, {Number(form.lng).toFixed(4)}</span>
              {geoStatus && <span style={{ color: 'var(--green)' }}>✓ {geoStatus}</span>}
            </div>
          </div>

          <div className="form-group">
            <label style={{ fontSize: 11, fontWeight: 800, color: 'var(--text-muted)', display: 'block', marginBottom: 4 }}>
              EMERGENCY CONTACT PHONE
            </label>
            <input
              type="tel"
              value={form.contactPhone}
              onChange={e => setForm({ ...form, contactPhone: e.target.value })}
              className="form-input"
              style={{ width: '100%', padding: '10px 12px' }}
            />
          </div>

          {/* Blood Stock Matrix Management */}
          <div>
            <label style={{ fontSize: 11, fontWeight: 800, color: 'var(--green)', display: 'block', marginBottom: 8 }}>
              MANAGE BLOOD STOCK LEVELS (UNITS)
            </label>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8 }}>
              {BLOOD_GROUPS.map(bg => (
                <div key={bg} style={{ background: 'rgba(0,0,0,0.2)', padding: '6px 10px', borderRadius: 8, border: '1px solid var(--glass-border)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <span style={{ fontSize: 12, fontWeight: 800, color: 'var(--text-primary)' }}>{bg}</span>
                  <input
                    type="number"
                    min="0"
                    max="999"
                    value={form.bloodStock[bg] ?? 0}
                    onChange={e => setStock(bg, e.target.value)}
                    style={{ width: 45, padding: '4px', textAlign: 'center', background: 'rgba(255,255,255,0.08)', color: 'var(--green)', border: 'none', borderRadius: 4, fontWeight: 800 }}
                  />
                </div>
              ))}
            </div>
          </div>

          {error && (
            <div style={{ padding: '8px 12px', background: 'rgba(255,26,60,0.1)', border: '1px solid rgba(255,26,60,0.3)', borderRadius: 8, color: 'var(--red)', fontSize: 12, fontWeight: 700 }}>
              {error}
            </div>
          )}

          <div style={{ display: 'flex', gap: 12, marginTop: 8 }}>
            <button
              type="button"
              onClick={handleDelete}
              disabled={loading}
              style={{ padding: 12, background: 'rgba(255,26,60,0.15)', border: '1px solid rgba(255,26,60,0.3)', borderRadius: 10, color: 'var(--red)', cursor: 'pointer', fontWeight: 800 }}
            >
              DELETE FACILITY
            </button>
            <button
              type="button"
              onClick={onClose}
              style={{ flex: 1, padding: 12, background: 'transparent', border: '1px solid var(--glass-border)', borderRadius: 10, color: 'var(--text-secondary)', cursor: 'pointer', fontWeight: 800 }}
            >
              CANCEL
            </button>
            <button
              type="submit"
              disabled={loading}
              style={{ flex: 2, padding: 12, background: 'var(--blue)', border: 'none', borderRadius: 10, color: '#fff', cursor: 'pointer', fontWeight: 800 }}
            >
              {loading ? 'SAVING...' : 'SAVE CHANGES'}
            </button>
          </div>
        </form>
      </motion.div>

      {showMapPicker && (
        <LocationPickerModal
          isOpen={showMapPicker}
          onClose={() => setShowMapPicker(false)}
          initialLat={form.lat}
          initialLng={form.lng}
          initialAddress={form.address}
          title={`Pin Location: ${form.name || 'Hospital Facility'}`}
          onConfirm={(loc) => {
            setForm(prev => ({
              ...prev,
              lat: loc.lat,
              lng: loc.lng,
              address: loc.address || prev.address,
              city: loc.city || prev.city,
              state: loc.state || prev.state,
              pincode: loc.pincode || prev.pincode,
            }));
            setGeoStatus(`✓ Map Pinned: [${loc.lat.toFixed(4)}, ${loc.lng.toFixed(4)}] ${loc.address || ''}`);
          }}
        />
      )}
    </div>
  );
}
