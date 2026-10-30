import { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { api, geocodeAddress, reverseGeocode, fetchAddressSuggestions, resolveGooglePlaceLocation, getActiveContextCoords } from '../lib.js';
import LocationPickerModal from './LocationPickerModal.jsx';

export default function AddDonorModal({ onClose, onCreated }) {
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

  const [formData, setFormData] = useState({
    name: '',
    email: '',
    password: '',
    phone: '',
    bloodGroup: 'O+',
    address: '',
    city: 'Hyderabad',
    state: 'Telangana',
    pincode: '500072',
    lat: defaultCoords.lat,
    lng: defaultCoords.lng,
  });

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

  const handleAddressChange = (e) => {
    const val = e.target.value;
    setFormData(prev => ({ ...prev, address: val }));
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
        const results = await fetchAddressSuggestions(val, { lat: formData.lat, lng: formData.lng });
        setSuggestions(results || []);
      } catch (err) {
        console.warn('Autocomplete fetch error:', err);
      } finally {
        setSearchingSuggestions(false);
      }
    }, 220);
  };

  const handleSelectSuggestion = async (loc) => {
    if (loc.placeId && (loc.lat == null || loc.lng == null)) {
      setGeoStatus('Resolving location via Google Maps...');
      try {
        const details = await resolveGooglePlaceLocation(loc.placeId);
        if (details) {
          setFormData(prev => ({
            ...prev,
            address: details.address || loc.title || prev.address,
            city: details.city || prev.city || 'Hyderabad',
            state: details.state || prev.state || 'Telangana',
            pincode: details.pincode || prev.pincode || '500072',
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

    setFormData(prev => ({
      ...prev,
      address: loc.address || loc.title || prev.address,
      city: loc.city || prev.city || 'Hyderabad',
      state: loc.state || prev.state || 'Telangana',
      pincode: loc.pincode || prev.pincode || '500072',
      lat: loc.lat != null ? Number(loc.lat) : prev.lat,
      lng: loc.lng != null ? Number(loc.lng) : prev.lng,
    }));
    setShowSuggestions(false);
    setGeoStatus(`✓ Location Synced: ${loc.title} [${Number(loc.lat).toFixed(4)}, ${Number(loc.lng).toFixed(4)}]`);
    setError('');
  };

  const handleGeocode = async () => {
    const fullQuery = [formData.address, formData.city, formData.state, formData.pincode].filter(Boolean).join(', ');
    if (!fullQuery.trim()) {
      setError('Please provide an address or city to geocode');
      return;
    }
    setGeocoding(true);
    setGeoStatus('Geocoding address...');
    try {
      const geo = await geocodeAddress(fullQuery, { lat: formData.lat, lng: formData.lng });
      if (geo && geo.lat && geo.lng) {
        setFormData(prev => ({
          ...prev,
          lat: geo.lat,
          lng: geo.lng,
          city: geo.city || prev.city,
          state: geo.state || prev.state,
          pincode: geo.pincode || prev.pincode,
        }));
        setGeoStatus(`✓ Geocoded: [${Number(geo.lat).toFixed(4)}, ${Number(geo.lng).toFixed(4)}]`);
        setError('');
      } else {
        setError('Location not found. Try pinning manually on the map.');
      }
    } catch (err) {
      setError('Geocoding failed: ' + err.message);
    } finally {
      setGeocoding(false);
    }
  };

  const handleUseGPS = () => {
    if (!navigator.geolocation) {
      setError('Geolocation is not supported by your browser');
      return;
    }
    setGeocoding(true);
    setGeoStatus('Acquiring device GPS fix...');
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const { latitude, longitude } = pos.coords;
        setFormData(prev => ({ ...prev, lat: latitude, lng: longitude }));
        try {
          const rev = await reverseGeocode(latitude, longitude);
          if (rev) {
            setFormData(prev => ({
              ...prev,
              address: rev.address || prev.address,
              city: rev.city || prev.city,
              state: rev.state || prev.state,
              pincode: rev.pincode || prev.pincode,
            }));
          }
        } catch (_) {}
        setGeoStatus(`✓ GPS Locked: [${latitude.toFixed(4)}, ${longitude.toFixed(4)}]`);
        setGeocoding(false);
      },
      (err) => {
        setError('GPS Acquisition Error: ' + err.message);
        setGeocoding(false);
      },
      { timeout: 10000, enableHighAccuracy: true }
    );
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');

    try {
      const res = await api.register({
        ...formData,
        role: 'DONOR'
      });
      onCreated(res.user);
      onClose();
    } catch (err) {
      setError(err.message || 'Failed to create donor');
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
            <h2 className="modal-title">REGISTER NEW DONOR</h2>
            <p className="modal-subtitle">Manually add a verified responder to the matrix</p>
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
                placeholder="John Doe"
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

          <div className="form-group">
            <label>Email Address</label>
            <input 
              type="email" 
              required 
              placeholder="donor@example.com"
              className="form-input"
              value={formData.email}
              onChange={e => setFormData({...formData, email: e.target.value})}
            />
          </div>

          <div className="form-grid">
            <div className="form-group">
              <label>Phone Number</label>
              <input 
                type="tel" 
                placeholder="+91 XXXXX XXXXX"
                className="form-input"
                value={formData.phone}
                onChange={e => setFormData({...formData, phone: e.target.value})}
              />
            </div>
            
            <div className="form-group">
              <label>Password</label>
              <input 
                type="password" 
                required 
                minLength={6}
                placeholder="••••••••"
                className="form-input"
                value={formData.password}
                onChange={e => setFormData({...formData, password: e.target.value})}
              />
            </div>
          </div>

          {/* ── Convenient Location & Pin on Map Section ── */}
          <div style={{ marginTop: '12px', padding: '16px', background: 'rgba(255,255,255,0.02)', borderRadius: '12px', border: '1px solid var(--glass-border)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
              <span style={{ fontSize: '12px', fontWeight: 800, color: 'var(--red-bright)', letterSpacing: '0.05em' }}>
                CONVENIENT DONOR LOCATION & MAP PIN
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
                <label style={{ margin: 0, fontSize: 11 }}>Street Address / Area / Landmark</label>
                {searchingSuggestions && (
                  <span style={{ fontSize: '11px', color: 'var(--blue)', display: 'flex', alignItems: 'center', gap: '4px', fontWeight: 600 }}>
                    Searching nearby...
                  </span>
                )}
              </div>
              <input
                type="text"
                placeholder="Type address or landmark (e.g. Kukatpally, Miyapur, Jubilee Hills...)"
                className="form-input"
                value={formData.address}
                onChange={handleAddressChange}
                onFocus={() => {
                  if (formData.address && formData.address.trim().length >= 2 && suggestions.length > 0) {
                    setShowSuggestions(true);
                  }
                }}
              />

              {/* Suggestions Dropdown */}
              <AnimatePresence>
                {showSuggestions && (
                  <motion.div
                    initial={{ opacity: 0, y: -8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -8 }}
                    style={{
                      position: 'absolute',
                      top: '100%',
                      left: 0,
                      right: 0,
                      zIndex: 1000,
                      background: 'var(--bg-surface)',
                      backdropFilter: 'blur(20px)',
                      border: '1px solid var(--glass-border)',
                      borderRadius: '8px',
                      marginTop: '4px',
                      maxHeight: '220px',
                      overflowY: 'auto',
                      boxShadow: '0 12px 30px rgba(0,0,0,0.5)',
                    }}
                  >
                    {suggestions.length === 0 ? (
                      <div style={{ padding: '10px 12px', fontSize: '12px', color: 'var(--text-muted)' }}>
                        {searchingSuggestions ? 'Searching locations in your vicinity...' : 'No suggestions found. Use "Pin on Map" to drop pin.'}
                      </div>
                    ) : (
                      suggestions.map((loc, i) => (
                        <div
                          key={loc.placeId || i}
                          onClick={() => handleSelectSuggestion(loc)}
                          style={{
                            padding: '8px 12px',
                            cursor: 'pointer',
                            borderBottom: i < suggestions.length - 1 ? '1px solid var(--glass-border)' : 'none',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            transition: 'background 0.15s ease',
                          }}
                          onMouseEnter={(e) => e.currentTarget.style.background = 'rgba(255,26,60,0.1)'}
                          onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}
                        >
                          <div style={{ overflow: 'hidden' }}>
                            <div style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-primary)', whiteSpace: 'nowrap', textOverflow: 'ellipsis', overflow: 'hidden' }}>
                              {loc.title}
                            </div>
                            <div style={{ fontSize: '10px', color: 'var(--text-muted)', whiteSpace: 'nowrap', textOverflow: 'ellipsis', overflow: 'hidden' }}>
                              {loc.subtitle || loc.address}
                            </div>
                          </div>
                          {loc.isGoogle && (
                            <span style={{ fontSize: '9px', background: 'rgba(0,149,255,0.15)', color: 'var(--blue)', padding: '2px 5px', borderRadius: '4px', fontWeight: 800 }}>
                              GOOGLE
                            </span>
                          )}
                        </div>
                      ))
                    )}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px', marginBottom: '8px' }}>
              <input
                type="text"
                placeholder="City"
                value={formData.city}
                onChange={e => setFormData({ ...formData, city: e.target.value })}
                className="form-input"
                style={{ padding: '8px 10px', fontSize: '12px' }}
              />
              <input
                type="text"
                placeholder="State"
                value={formData.state}
                onChange={e => setFormData({ ...formData, state: e.target.value })}
                className="form-input"
                style={{ padding: '8px 10px', fontSize: '12px' }}
              />
              <input
                type="text"
                placeholder="Pincode"
                value={formData.pincode}
                onChange={e => setFormData({ ...formData, pincode: e.target.value })}
                className="form-input"
                style={{ padding: '8px 10px', fontSize: '12px' }}
              />
            </div>

            <div style={{ fontSize: '11px', fontFamily: 'var(--font-mono)', color: 'var(--text-muted)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span>COORDS: {Number(formData.lat).toFixed(4)}, {Number(formData.lng).toFixed(4)}</span>
              {geoStatus && <span style={{ color: 'var(--green)' }}>{geoStatus}</span>}
            </div>
          </div>

          {error && <div className="error-message">{error}</div>}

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
              {loading ? 'INITIALIZING NODE...' : 'AUTHORIZE DONOR NODE'}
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
          title={`Pin Location: ${formData.name || 'New Donor'}`}
          onConfirm={(loc) => {
            setFormData(prev => ({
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
