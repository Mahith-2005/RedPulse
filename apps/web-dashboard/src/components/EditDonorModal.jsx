import { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { api, geocodeAddress, reverseGeocode, fetchAddressSuggestions, resolveGooglePlaceLocation, getActiveContextCoords } from '../lib.js';
import LocationPickerModal from './LocationPickerModal.jsx';

export default function EditDonorModal({ donor, onClose, onUpdated }) {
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

  const [formData, setFormData] = useState({
    name: donor.name || '',
    phone: donor.phone || '',
    bloodGroup: donor.blood_group || 'O+',
    status: donor.status || 'ACTIVE',
    address: donor.address || '',
    city: donor.city || '',
    state: donor.state || '',
    pincode: donor.pincode || '',
    lat: donor.lat != null ? Number(donor.lat) : undefined,
    lng: donor.lng != null ? Number(donor.lng) : undefined,
    locationSource: donor.location_source || 'MANUAL',
  });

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

  // Real-time suggestions on typing
  const handleAddressChange = (e) => {
    const val = e.target.value;
    setFormData(prev => ({ ...prev, address: val }));
    
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }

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
        const results = await fetchAddressSuggestions(val, { lat: formData.lat, lng: formData.lng });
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
          setFormData(prev => ({
            ...prev,
            address: details.address || loc.title || prev.address,
            city: details.city || prev.city || 'Mumbai',
            state: details.state || prev.state || 'Maharashtra',
            pincode: details.pincode || prev.pincode || '',
            lat: details.lat,
            lng: details.lng,
            locationSource: 'MANUAL',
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

    setFormData(prev => ({
      ...prev,
      address: loc.address || loc.title || prev.address,
      city: loc.city || prev.city || 'Mumbai',
      state: loc.state || prev.state || 'Maharashtra',
      pincode: loc.pincode || prev.pincode || '',
      lat: loc.lat != null ? Number(loc.lat) : prev.lat,
      lng: loc.lng != null ? Number(loc.lng) : prev.lng,
      locationSource: 'MANUAL',
    }));
    setShowSuggestions(false);
    setGeoStatus(`✓ Synced: ${loc.title} [${Number(loc.lat).toFixed(4)}, ${Number(loc.lng).toFixed(4)}]`);
    setError('');
  };

  const handleGeocode = async () => {
    const fullQuery = [formData.address, formData.city, formData.state, formData.pincode].filter(Boolean).join(', ');
    if (!fullQuery.trim()) {
      setError('Please enter an address or city to geocode.');
      return;
    }
    setGeocoding(true);
    setError('');
    setGeoStatus(null);
    try {
      const geo = await geocodeAddress(fullQuery);
      if (geo) {
        setFormData(prev => ({
          ...prev,
          lat: geo.lat,
          lng: geo.lng,
          locationSource: 'MANUAL',
        }));
        setGeoStatus(`OpenStreetMap Location: [${geo.lat.toFixed(4)}, ${geo.lng.toFixed(4)}]`);
      } else {
        setError('Could not locate address on OpenStreetMap. Verify spelling or city.');
      }
    } catch (err) {
      setError('Geocoding service error');
    } finally {
      setGeocoding(false);
    }
  };

  const handleUseGPS = () => {
    if (!navigator.geolocation) {
      setError('Geolocation not supported in this browser');
      return;
    }
    setGeocoding(true);
    setError('');
    setGeoStatus(null);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        setFormData(prev => ({
          ...prev,
          lat,
          lng,
          locationSource: 'GPS',
        }));
        setGeoStatus(`GPS Acquired: [${lat.toFixed(4)}, ${lng.toFixed(4)}]`);
        try {
          const rev = await reverseGeocode(lat, lng);
          if (rev) {
            setFormData(prev => ({ ...prev, address: rev }));
          }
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
      const updated = await api.updateDonor(donor.id, formData);
      onUpdated({ ...donor, ...formData, ...updated });
      onClose();
    } catch (err) {
      setError(err.message || 'Failed to update donor node');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <motion.div 
        className="modal-content glass"
        onClick={e => e.stopPropagation()}
        initial={{ scale: 0.9, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        style={{ maxWidth: '640px', width: '92%', maxHeight: '90vh', overflowY: 'auto' }}
      >
        <div className="modal-header">
          <div>
            <h2 className="modal-title">UPDATE DONOR PROFILE & LOCATION</h2>
            <p className="modal-subtitle">Modify credentials, physical address, and map geocoordinates</p>
          </div>
          <button className="close-btn" onClick={onClose}>&times;</button>
        </div>

        <form onSubmit={handleSubmit} className="emergency-form">
          <div className="form-grid">
            <div className="form-group">
              <label>Full Name</label>
              <input 
                type="text" 
                required 
                className="form-input"
                value={formData.name}
                onChange={e => setFormData({...formData, name: e.target.value})}
              />
            </div>
            
            <div className="form-group">
              <label>Blood Group</label>
              <select 
                className="form-input"
                value={formData.bloodGroup}
                onChange={e => setFormData({...formData, bloodGroup: e.target.value})}
              >
                {['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map(g => (
                  <option key={g} value={g}>{g}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="form-grid">
            <div className="form-group">
              <label>Contact Phone</label>
              <input 
                type="tel" 
                placeholder="+91 XXXXX XXXXX"
                className="form-input"
                value={formData.phone}
                onChange={e => setFormData({...formData, phone: e.target.value})}
              />
            </div>

            <div className="form-group">
              <label>Matrix Availability</label>
              <select 
                className="form-input"
                value={formData.status}
                onChange={e => setFormData({...formData, status: e.target.value})}
              >
                <option value="ACTIVE">ACTIVE (Responder Ready)</option>
                <option value="INACTIVE">INACTIVE (Standby / Cooldown)</option>
              </select>
            </div>
          </div>

          {/* ── Accurate Physical Location Section ── */}
          <div style={{ marginTop: '12px', padding: '16px', background: 'rgba(255,255,255,0.02)', borderRadius: '12px', border: '1px solid var(--glass-border)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
              <span style={{ fontSize: '12px', fontWeight: 800, color: 'var(--red-bright)', letterSpacing: '0.05em' }}>
                PHYSICAL ADDRESS & GEOCODING
              </span>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={() => setShowMapPicker(true)}
                  style={{ background: 'rgba(255, 26, 60, 0.15)', color: 'var(--red)', border: '1px solid rgba(255, 26, 60, 0.35)', padding: '5px 10px', borderRadius: '6px', fontSize: '11px', fontWeight: 800, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4 }}
                >
                  Pin on Map
                </button>
                <button
                  type="button"
                  onClick={handleUseGPS}
                  disabled={geocoding}
                  style={{ background: 'rgba(0, 149, 255, 0.15)', color: 'var(--blue)', border: '1px solid rgba(0, 149, 255, 0.3)', padding: '5px 10px', borderRadius: '6px', fontSize: '11px', fontWeight: 700, cursor: 'pointer' }}
                >
                  {geocoding ? 'Detecting...' : 'Use Device GPS'}
                </button>
                <button
                  type="button"
                  onClick={handleGeocode}
                  disabled={geocoding}
                  style={{ background: 'rgba(255, 26, 60, 0.15)', color: 'var(--red-bright)', border: '1px solid rgba(255, 26, 60, 0.3)', padding: '5px 10px', borderRadius: '6px', fontSize: '11px', fontWeight: 700, cursor: 'pointer' }}
                >
                  {geocoding ? 'Locating...' : 'Geocode Address'}
                </button>
              </div>
            </div>

            <div className="form-group" style={{ marginBottom: '10px', position: 'relative' }} ref={suggestionsBoxRef}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                <label style={{ margin: 0 }}>Street Address / Landmark</label>
                {searchingSuggestions ? (
                  <span style={{ fontSize: '11px', color: 'var(--blue)', display: 'flex', alignItems: 'center', gap: '4px', fontWeight: 600 }}>
                    <span style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--blue)', display: 'inline-block', animation: 'pulse 1s infinite' }}></span>
                    Searching locations...
                  </span>
                ) : (
                  <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>Type for live suggestions</span>
                )}
              </div>
              
              <div style={{ position: 'relative' }}>
                <input 
                  type="text" 
                  placeholder="e.g. KL University, Bandra West, Lilavati Hospital..."
                  className="form-input"
                  value={formData.address}
                  onChange={handleAddressChange}
                  onFocus={() => {
                    if (formData.address && formData.address.trim().length >= 2 && suggestions.length > 0) {
                      setShowSuggestions(true);
                    }
                  }}
                  style={{ paddingRight: formData.address ? '32px' : '12px' }}
                />
                {formData.address && (
                  <button
                    type="button"
                    onClick={() => {
                      setFormData(prev => ({ ...prev, address: '' }));
                      setSuggestions([]);
                      setShowSuggestions(false);
                    }}
                    style={{
                      position: 'absolute',
                      right: '10px',
                      top: '50%',
                      transform: 'translateY(-50%)',
                      background: 'none',
                      border: 'none',
                      color: 'var(--text-muted)',
                      fontSize: '14px',
                      cursor: 'pointer',
                      padding: 0
                    }}
                    title="Clear address"
                  >
                    ✕
                  </button>
                )}
              </div>

              {/* ── Real-Time Google Maps / OSM Suggestions Dropdown ── */}
              <AnimatePresence>
                {showSuggestions && (
                  <motion.div
                    className="location-suggestions-dropdown"
                    initial={{ opacity: 0, y: -6, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -6, scale: 0.98 }}
                    transition={{ duration: 0.15 }}
                  >
                    <div className="suggestion-header">
                      <span className="suggestion-header-title">REAL-TIME LOCATION SUGGESTIONS</span>
                      <span className="suggestion-header-badge">GOOGLE MAPS &amp; OSM</span>
                    </div>

                    {suggestions.length === 0 && !searchingSuggestions ? (
                      <div className="suggestion-empty">
                        No matching locations found. You can click &quot;Geocode Address&quot; or refine your search.
                      </div>
                    ) : (
                      suggestions.map((loc, idx) => (
                        <div
                          key={loc.id || idx}
                          onClick={() => handleSelectSuggestion(loc)}
                          className="suggestion-item"
                        >
                          <div className="suggestion-body">
                            <div className="suggestion-title">
                              {loc.title}
                            </div>
                            <div className="suggestion-subtitle">
                              {loc.subtitle || loc.address}
                            </div>
                          </div>
                          {loc.lat != null && (
                            <span className="suggestion-coords">
                              {Number(loc.lat).toFixed(2)}, {Number(loc.lng).toFixed(2)}
                            </span>
                          )}
                        </div>
                      ))
                    )}
                    
                    <div className="suggestion-footer">
                      Click any place to auto-fill street, city, state, pincode &amp; GPS coordinates
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr', gap: 10 }}>
              <div className="form-group">
                <label>City</label>
                <input 
                  type="text" 
                  placeholder="Mumbai"
                  className="form-input"
                  value={formData.city}
                  onChange={e => setFormData({...formData, city: e.target.value})}
                />
              </div>
              <div className="form-group">
                <label>State</label>
                <input 
                  type="text" 
                  placeholder="Maharashtra"
                  className="form-input"
                  value={formData.state}
                  onChange={e => setFormData({...formData, state: e.target.value})}
                />
              </div>
              <div className="form-group">
                <label>Pincode</label>
                <input 
                  type="text" 
                  placeholder="400050"
                  className="form-input"
                  value={formData.pincode}
                  onChange={e => setFormData({...formData, pincode: e.target.value})}
                />
              </div>
            </div>

            {/* Coordinates display & verification */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '10px', fontSize: '11px', fontFamily: 'var(--font-mono)', background: 'rgba(0,0,0,0.3)', padding: '8px 12px', borderRadius: '8px' }}>
              <span style={{ color: formData.lat != null ? 'var(--green)' : 'var(--text-muted)' }}>
                COORDS: {formData.lat != null ? `${Number(formData.lat).toFixed(4)}, ${Number(formData.lng).toFixed(4)}` : 'NOT_SET'} ({formData.locationSource})
              </span>
              {geoStatus && <span style={{ color: 'var(--green)' }}>✓ {geoStatus}</span>}
            </div>
          </div>

          <div style={{ fontSize: 11, color: 'var(--text-muted)', fontFamily: 'var(--font-mono)', marginTop: 8 }}>
            TARGET_NODE: {donor.id}
          </div>

          {error && <div className="error-message" style={{ color: 'var(--red)', background: 'rgba(255,26,60,0.1)', padding: '10px', borderRadius: '8px', marginTop: '8px', border: '1px solid rgba(255,26,60,0.2)' }}>{error}</div>}

          <div style={{ display: 'flex', gap: 12, marginTop: 16 }}>
            <button 
              type="button" 
              className="btn" 
              onClick={onClose}
              style={{ flex: 1, background: 'rgba(255,255,255,0.05)', color: 'var(--text-secondary)' }}
            >
              CANCEL
            </button>
            <button 
              type="submit" 
              className="emergency-btn" 
              disabled={loading}
              style={{ flex: 2, background: 'var(--blue)', borderColor: 'var(--blue-glow)' }}
            >
              {loading ? 'SYNCHRONIZING...' : 'SAVE CHANGES'}
            </button>
          </div>
        </form>
      </motion.div>

      {showMapPicker && (
        <LocationPickerModal
          isOpen={showMapPicker}
          onClose={() => setShowMapPicker(false)}
          initialLat={formData.lat}
          initialLng={formData.lng}
          initialAddress={formData.address}
          title={`Pin Location: ${formData.name || 'Donor Profile'}`}
          onConfirm={(loc) => {
            setFormData(prev => ({
              ...prev,
              lat: loc.lat,
              lng: loc.lng,
              address: loc.address || prev.address,
              city: loc.city || prev.city,
              state: loc.state || prev.state,
              pincode: loc.pincode || prev.pincode,
              locationSource: 'MANUAL',
            }));
            setGeoStatus(`✓ Map Pinned: [${loc.lat.toFixed(4)}, ${loc.lng.toFixed(4)}] ${loc.address || ''}`);
          }}
        />
      )}
    </div>
  );
}

