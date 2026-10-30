import { useState, useRef, useEffect } from 'react';
import { motion } from 'framer-motion';
import { api, geocodeAddress, reverseGeocode, fetchAddressSuggestions, resolveGooglePlaceLocation, getActiveContextCoords } from '../lib.js';
import LocationPickerModal from './LocationPickerModal.jsx';

const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];

export default function AddHospitalModal({ onClose, onCreated }) {
  const defaultCoords = getActiveContextCoords();
  const [loading, setLoading] = useState(false);
  const [geocoding, setGeocoding] = useState(false);
  const [geoStatus, setGeoStatus] = useState(null);
  const [error, setError] = useState('');
  const [showMapPicker, setShowMapPicker] = useState(false);

  // Address suggestions
  const [suggestions, setSuggestions] = useState([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [searchingSuggestions, setSearchingSuggestions] = useState(false);
  const debounceTimerRef = useRef(null);
  const suggestionsBoxRef = useRef(null);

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

  const [form, setForm] = useState({
    name: '',
    address: '',
    city: 'Hyderabad',
    state: 'Telangana',
    pincode: '500072',
    lat: defaultCoords.lat,
    lng: defaultCoords.lng,
    contactPhone: '',
    bloodStock: {
      'A+': 5, 'A-': 2, 'B+': 5, 'B-': 2,
      'AB+': 2, 'AB-': 1, 'O+': 5, 'O-': 2
    }
  });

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
        setError('Location not found on OpenStreetMap. Try refining the street or city.');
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
    if (!form.name.trim()) {
      setError('Facility name is required.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const created = await api.createHospital({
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
      onCreated?.(created);
      onClose();
    } catch (err) {
      setError(err.message || 'Failed to register hospital');
    } finally {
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
            <h2 style={{ fontSize: 20, fontWeight: 900, color: 'var(--blue)' }}>REGISTER HOSPITAL FACILITY</h2>
            <p style={{ fontSize: 12, color: 'var(--text-secondary)' }}>Add new blood bank node to the global emergency network</p>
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
              placeholder="e.g. Apex Multispeciality Hospital"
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
              <input
                type="text"
                placeholder="Street address (e.g. Kukatpally, Jubilee Hills, Miyapur...)"
                value={form.address}
                onChange={(e) => {
                  const val = e.target.value;
                  setForm(prev => ({ ...prev, address: val }));
                  if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
                  if (!val || val.trim().length < 2) {
                    setSuggestions([]);
                    setShowSuggestions(false);
                    return;
                  }
                  setShowSuggestions(true);
                  setSearchingSuggestions(true);
                  debounceTimerRef.current = setTimeout(async () => {
                    try {
                      const res = await fetchAddressSuggestions(val, { lat: form.lat, lng: form.lng });
                      setSuggestions(res || []);
                    } catch (_) {}
                    finally { setSearchingSuggestions(false); }
                  }, 220);
                }}
                onFocus={() => {
                  if (form.address && form.address.trim().length >= 2 && suggestions.length > 0) {
                    setShowSuggestions(true);
                  }
                }}
                className="form-input"
                style={{ width: '100%', padding: '8px 10px', fontSize: 12 }}
              />

              {showSuggestions && (
                <div
                  style={{
                    position: 'absolute',
                    top: '105%',
                    left: 0,
                    right: 0,
                    zIndex: 100,
                    background: 'var(--bg-surface)',
                    border: '1px solid var(--glass-border)',
                    borderRadius: 10,
                    boxShadow: '0 12px 32px rgba(0,0,0,0.5)',
                    maxHeight: 220,
                    overflowY: 'auto'
                  }}
                >
                  {searchingSuggestions ? (
                    <div style={{ padding: 10, fontSize: 11, color: 'var(--text-muted)', textAlign: 'center' }}>Searching nearby...</div>
                  ) : suggestions.length === 0 ? (
                    <div style={{ padding: 10, fontSize: 11, color: 'var(--text-muted)', textAlign: 'center' }}>No matches found</div>
                  ) : (
                    suggestions.map((item) => (
                      <div
                        key={item.id}
                        onClick={async () => {
                          setShowSuggestions(false);
                          if (item.placeId && (item.lat == null || item.lng == null)) {
                            const details = await resolveGooglePlaceLocation(item.placeId);
                            if (details) {
                              setForm(prev => ({
                                ...prev,
                                address: details.address || item.title,
                                city: details.city || prev.city,
                                state: details.state || prev.state,
                                pincode: details.pincode || prev.pincode,
                                lat: details.lat,
                                lng: details.lng,
                              }));
                              setGeoStatus(`Synced: ${details.displayName || item.title}`);
                            }
                          } else if (item.lat != null && item.lng != null) {
                            setForm(prev => ({
                              ...prev,
                              address: item.address || item.title,
                              city: item.city || prev.city,
                              state: item.state || prev.state,
                              pincode: item.pincode || prev.pincode,
                              lat: item.lat,
                              lng: item.lng,
                            }));
                            setGeoStatus(`Selected: ${item.title}`);
                          }
                        }}
                        style={{ padding: '8px 12px', borderBottom: '1px solid var(--glass-border)', cursor: 'pointer', fontSize: 11 }}
                        onMouseEnter={e => e.currentTarget.style.background = 'rgba(0,149,255,0.08)'}
                        onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                      >
                        <div style={{ fontWeight: 800, color: 'var(--text-primary)' }}>{item.title}</div>
                        <div style={{ color: 'var(--text-secondary)', fontSize: 10 }}>{item.formattedSubtitle || item.subtitle}</div>
                      </div>
                    ))
                  )}
                </div>
              )}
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
              placeholder="+91-22-XXXXXXXX"
              value={form.contactPhone}
              onChange={e => setForm({ ...form, contactPhone: e.target.value })}
              className="form-input"
              style={{ width: '100%', padding: '10px 12px' }}
            />
          </div>

          <div>
            <label style={{ fontSize: 11, fontWeight: 800, color: 'var(--green)', display: 'block', marginBottom: 8 }}>
              INITIAL BLOOD INVENTORY (UNITS)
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
              {loading ? 'REGISTERING...' : 'REGISTER FACILITY'}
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
          title={`Pin Location: ${form.name || 'New Facility'}`}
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
