import { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { api, geocodeAddress, reverseGeocode, fetchAddressSuggestions, resolveGooglePlaceLocation, getActiveContextCoords } from '../lib.js';
import LocationPickerModal from './LocationPickerModal.jsx';

export default function LoginPage({ onLoginSuccess }) {
  const defaultCoords = getActiveContextCoords();
  const [isRegistering, setIsRegistering] = useState(false);
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [role, setRole] = useState('DONOR');
  const [bloodGroup, setBloodGroup] = useState('O+');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('Hyderabad');
  const [stateVal, setStateVal] = useState('Telangana');
  const [pincode, setPincode] = useState('500072');
  const [lat, setLat] = useState(defaultCoords.lat);
  const [lng, setLng] = useState(defaultCoords.lng);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [pendingSuccess, setPendingSuccess] = useState(null);

  // Location & Map Picker States
  const [showMapPicker, setShowMapPicker] = useState(false);
  const [geocoding, setGeocoding] = useState(false);
  const [geoStatus, setGeoStatus] = useState(null);

  // Address Auto-Suggestions
  const [suggestions, setSuggestions] = useState([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [searchingSuggestions, setSearchingSuggestions] = useState(false);
  const debounceTimerRef = useRef(null);
  const suggestionsBoxRef = useRef(null);

  useEffect(() => {
    function handleClickOutside(event) {
      if (suggestionsBoxRef.current && !suggestionsBoxRef.current.contains(event.target)) {
        setShowSuggestions(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleAddressChange = (e) => {
    const val = e.target.value;
    setAddress(val);
    if (!val || val.trim().length < 2) {
      setSuggestions([]);
      setShowSuggestions(false);
      return;
    }
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    debounceTimerRef.current = setTimeout(async () => {
      setSearchingSuggestions(true);
      try {
        const results = await fetchAddressSuggestions(val, { lat, lng });
        setSuggestions(results || []);
        setShowSuggestions(Array.isArray(results) && results.length > 0);
      } catch (err) {
        console.warn('Address suggestion query failed:', err);
      } finally {
        setSearchingSuggestions(false);
      }
    }, 280);
  };

  const selectSuggestion = async (loc) => {
    if (loc.isGooglePlace && loc.placeId) {
      try {
        const details = await resolveGooglePlaceLocation(loc.placeId);
        if (details) {
          setAddress(details.address || details.displayName || loc.title);
          setCity(details.city || city || 'Hyderabad');
          setStateVal(details.state || stateVal || 'Telangana');
          setPincode(details.pincode || pincode || '500072');
          setLat(details.lat != null ? Number(details.lat) : lat);
          setLng(details.lng != null ? Number(details.lng) : lng);
          setShowSuggestions(false);
          setGeoStatus(`✓ Location Synced: ${details.displayName || loc.title} [${Number(details.lat).toFixed(4)}, ${Number(details.lng).toFixed(4)}]`);
          setError(null);
          return;
        }
      } catch (err) {
        console.warn('Google Place resolve failed:', err);
      }
    }

    setAddress(loc.address || loc.title || address);
    setCity(loc.city || city || 'Hyderabad');
    setStateVal(loc.state || stateVal || 'Telangana');
    setPincode(loc.pincode || pincode || '500072');
    if (loc.lat != null) setLat(Number(loc.lat));
    if (loc.lng != null) setLng(Number(loc.lng));
    setShowSuggestions(false);
    setGeoStatus(`✓ Location Synced: ${loc.title} [${Number(loc.lat).toFixed(4)}, ${Number(loc.lng).toFixed(4)}]`);
    setError(null);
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
        setLat(latitude);
        setLng(longitude);
        try {
          const rev = await reverseGeocode(latitude, longitude);
          if (rev) {
            setAddress(rev.address || address);
            setCity(rev.city || city);
            setStateVal(rev.state || stateVal);
            setPincode(rev.pincode || pincode);
          }
        } catch (_) {}
        setGeoStatus(`✓ GPS Locked: [${latitude.toFixed(4)}, ${longitude.toFixed(4)}]`);
        setGeocoding(false);
        setError(null);
      },
      (err) => {
        setError('GPS permission denied or timeout: ' + err.message);
        setGeocoding(false);
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const handleGeocode = async () => {
    const fullQuery = [address, city, stateVal, pincode].filter(Boolean).join(', ');
    if (!fullQuery.trim()) {
      setError('Please provide an address or city to geocode');
      return;
    }
    setGeocoding(true);
    setGeoStatus('Geocoding address...');
    try {
      const geo = await geocodeAddress(fullQuery, { lat, lng });
      if (geo && geo.lat && geo.lng) {
        setLat(geo.lat);
        setLng(geo.lng);
        setCity(geo.city || city);
        setStateVal(geo.state || stateVal);
        setPincode(geo.pincode || pincode);
        setGeoStatus(`✓ Geocoded: [${Number(geo.lat).toFixed(4)}, ${Number(geo.lng).toFixed(4)}]`);
        setError(null);
      } else {
        setError('Location not found. Try pinning manually on the map.');
      }
    } catch (err) {
      setError('Geocoding failed: ' + err.message);
    } finally {
      setGeocoding(false);
    }
  };

  const handleMapConfirm = (loc) => {
    setLat(loc.lat);
    setLng(loc.lng);
    if (loc.address) setAddress(loc.address);
    if (loc.city) setCity(loc.city);
    if (loc.state) setStateVal(loc.state);
    if (loc.pincode) setPincode(loc.pincode);
    setGeoStatus(`✓ Map Pin Dropped: [${Number(loc.lat).toFixed(4)}, ${Number(loc.lng).toFixed(4)}]`);
    setShowMapPicker(false);
    setError(null);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      if (isRegistering) {
        const res = await api.register({
          email: identifier,
          password,
          name,
          phone,
          role,
          bloodGroup: role === 'DONOR' ? bloodGroup : undefined,
          address,
          city,
          state: stateVal,
          pincode,
          lat: lat != null ? Number(lat) : undefined,
          lng: lng != null ? Number(lng) : undefined,
        });

        if (res.pendingApproval) {
          setPendingSuccess({
            name,
            email: identifier,
            phone,
            bloodGroup,
            city,
          });
          return;
        }

        if (res.access_token) {
          localStorage.setItem('rp_token', res.access_token);
          localStorage.setItem('rp_user_id', res.user?.id || '');
          localStorage.setItem('rp_role', res.user?.role || role);
          if (res.user?.name) localStorage.setItem('rp_user_name', res.user.name);
          onLoginSuccess(res.user);
        }
      } else {
        // Login flow
        let res;
        if (identifier.includes('@')) {
          res = await api.login(identifier, password);
        } else {
          res = await api.loginByHospital(identifier, password);
        }

        localStorage.setItem('rp_token', res.access_token);
        localStorage.setItem('rp_user_id', res.user?.id || '');
        localStorage.setItem('rp_role', res.user?.role || (identifier.includes('@') ? 'DONOR' : 'HOSPITAL'));
        if (res.user?.name) localStorage.setItem('rp_user_name', res.user.name);
        onLoginSuccess(res.user);
      }
    } catch (err) {
      console.error('[AUTH] Error:', err);
      setError(err.message || 'Authentication failed. Please check your credentials.');
    } finally {
      setLoading(false);
    }
  };

  const fillQuickDemo = (email, pass, roleLabel) => {
    setIsRegistering(false);
    setPendingSuccess(null);
    setIdentifier(email);
    setPassword(pass);
    setError(null);
  };

  return (
    <div className="auth-page">
      <div style={{ position: 'absolute', width: '600px', height: '600px', background: 'radial-gradient(circle, var(--red-glow) 0%, transparent 70%)', opacity: 0.1, zIndex: 0 }} />

      <motion.div 
        className="auth-card glass"
        initial={{ opacity: 0, y: 40 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.8, ease: "easeOut" }}
        style={{ maxWidth: isRegistering ? '520px' : '440px', width: '92%' }}
      >
        <div className="auth-header">
          <div className="logo-icon" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="var(--red)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
            </svg>
          </div>
          <h1 style={{ fontSize: 32, fontWeight: 800, letterSpacing: -1 }}>Red<span>Pulse</span></h1>
          <p style={{ color: 'var(--text-secondary)', marginTop: 8, fontSize: 14 }}>
            {pendingSuccess
              ? 'Registration Under Administrative Review'
              : isRegistering
              ? 'New Volunteer & Donor Registration'
              : 'Emergency Response Network Login'}
          </p>
        </div>

        {/* ── Pending Verification Notification Screen ── */}
        <AnimatePresence>
          {pendingSuccess ? (
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              style={{
                background: 'rgba(0, 242, 173, 0.05)',
                border: '1px solid rgba(0, 242, 173, 0.3)',
                borderRadius: '16px',
                padding: '24px 20px',
                textAlign: 'center',
                display: 'flex',
                flexDirection: 'column',
                gap: '14px',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', margin: '4px auto' }}>
                <svg width="42" height="42" viewBox="0 0 24 24" fill="none" stroke="var(--green)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="12" r="10" />
                  <polyline points="12 6 12 12 16 14" />
                </svg>
              </div>
              <h2 style={{ fontSize: '18px', fontWeight: 800, color: 'var(--green)', margin: 0 }}>
                Request Submitted for Admin Review
              </h2>
              <p style={{ fontSize: '13px', color: 'var(--text-primary)', margin: 0, lineHeight: 1.6 }}>
                Thank you, <strong>{pendingSuccess.name}</strong>! Your registration application has been submitted to the sector medical committee.
              </p>

              <div style={{ background: 'var(--bg-elevated)', border: '1px solid var(--glass-border)', borderRadius: '10px', padding: '14px', fontSize: '12px', textAlign: 'left', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <div><strong>Blood Group:</strong> <span style={{ color: 'var(--red-bright)', fontWeight: 800 }}>{pendingSuccess.bloodGroup}</span></div>
                <div><strong>Registered Email:</strong> <span style={{ color: 'var(--text-primary)' }}>{pendingSuccess.email}</span></div>
                <div><strong>Sector City:</strong> <span style={{ color: 'var(--text-primary)' }}>{pendingSuccess.city}</span></div>
                <div><strong>Status:</strong> <span style={{ color: 'var(--amber)', fontWeight: 800 }}>PENDING ADMINISTRATOR VERIFICATION</span></div>
              </div>

              <div style={{
                background: 'rgba(255, 184, 0, 0.1)',
                border: '1px solid rgba(255, 184, 0, 0.3)',
                borderRadius: '10px',
                padding: '12px',
                fontSize: '12px',
                color: 'var(--amber)',
                textAlign: 'left',
                lineHeight: 1.5,
              }}>
                <strong>Verification Next Steps:</strong><br />
                Our administration team verifies your medical and contact details. A confirmation email has been dispatched via <strong>AWS Cloud (Amazon SES)</strong>. Once your application is approved by the admin, you will receive an approval notice and will be granted full access to log in.
              </div>

              <button
                type="button"
                onClick={() => {
                  setPendingSuccess(null);
                  setIsRegistering(false);
                  setIdentifier(pendingSuccess.email);
                  setPassword('');
                }}
                className="emergency-btn"
                style={{ width: '100%', marginTop: '6px', background: 'var(--blue)' }}
              >
                RETURN TO LOGIN
              </button>
            </motion.div>
          ) : (
            <form className="auth-form" onSubmit={handleSubmit}>
              {isRegistering && (
                <div className="form-group">
                  <label>Full Name</label>
                  <input 
                    type="text" className="auth-input" placeholder="e.g. Satya Nadella"
                    value={name} onChange={(e) => setName(e.target.value)} required disabled={loading}
                  />
                </div>
              )}

              <div className="form-group">
                <label>{isRegistering ? 'Email Address' : 'Hospital ID or Email'}</label>
                <input 
                  type="text" className="auth-input" placeholder="name@example.com"
                  value={identifier} onChange={(e) => setIdentifier(e.target.value)} required disabled={loading}
                />
              </div>

              <div className="form-group">
                <label>Password</label>
                <input 
                  type="password" className="auth-input" placeholder="••••••••"
                  value={password} onChange={(e) => setPassword(e.target.value)} required disabled={loading}
                />
              </div>

              {isRegistering && (
                <>
                  <div className="form-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                    <div className="form-group">
                      <label>Phone Number</label>
                      <input 
                        type="tel" className="auth-input" placeholder="+91-XXXXXXXXXX"
                        value={phone} onChange={(e) => setPhone(e.target.value)} required disabled={loading}
                      />
                    </div>

                    <div className="form-group">
                      <label>Blood Group</label>
                      <select 
                        className="auth-input" value={bloodGroup} 
                        onChange={(e) => setBloodGroup(e.target.value)} disabled={loading}
                      >
                        {['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map(bg => (
                          <option key={bg} value={bg}>{bg}</option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* ── Convenient Location & Pin on Map Section ── */}
                  <div style={{ marginTop: '4px', padding: '14px', background: 'var(--bg-elevated)', borderRadius: '12px', border: '1px solid var(--glass-border)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px', flexWrap: 'wrap', gap: 6 }}>
                      <span style={{ fontSize: '11px', fontWeight: 800, color: 'var(--red-bright)', letterSpacing: '0.05em' }}>
                        CONVENIENT DONOR LOCATION
                      </span>
                      <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          onClick={() => setShowMapPicker(true)}
                          style={{
                            background: 'rgba(255, 26, 60, 0.12)',
                            color: 'var(--red)',
                            border: '1px solid rgba(255, 26, 60, 0.35)',
                            padding: '4px 8px',
                            borderRadius: '6px',
                            fontSize: '11px',
                            fontWeight: 800,
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            gap: 4
                          }}
                        >
                          Pin on Map
                        </button>
                        <button
                          type="button"
                          onClick={handleUseGPS}
                          disabled={geocoding}
                          style={{
                            background: 'rgba(0, 149, 255, 0.12)',
                            color: 'var(--blue)',
                            border: '1px solid rgba(0, 149, 255, 0.3)',
                            padding: '4px 8px',
                            borderRadius: '6px',
                            fontSize: '11px',
                            fontWeight: 700,
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            gap: 4
                          }}
                        >
                          {geocoding ? 'Detecting...' : 'Use Device GPS'}
                        </button>
                        <button
                          type="button"
                          onClick={handleGeocode}
                          disabled={geocoding}
                          style={{
                            background: 'rgba(255, 26, 60, 0.12)',
                            color: 'var(--red-bright)',
                            border: '1px solid rgba(255, 26, 60, 0.3)',
                            padding: '4px 8px',
                            borderRadius: '6px',
                            fontSize: '11px',
                            fontWeight: 700,
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            gap: 4
                          }}
                        >
                          {geocoding ? 'Locating...' : 'Geocode Address'}
                        </button>
                      </div>
                    </div>

                    <div className="form-group" style={{ position: 'relative' }} ref={suggestionsBoxRef}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                        <label style={{ fontSize: 10, margin: 0 }}>Street Address / Landmark</label>
                        {searchingSuggestions && (
                          <span style={{ fontSize: '10px', color: 'var(--blue)', fontWeight: 600 }}>
                            Searching nearby...
                          </span>
                        )}
                      </div>
                      <input 
                        type="text" 
                        className="auth-input" 
                        placeholder="Type address or landmark (e.g. Kukatpally, Miyapur, ECIL...)"
                        value={address} 
                        onChange={handleAddressChange} 
                        onFocus={() => {
                          if (address && address.trim().length >= 2 && suggestions.length > 0) {
                            setShowSuggestions(true);
                          }
                        }}
                        required 
                        disabled={loading}
                      />

                      {/* Real-time Address Suggestions Dropdown */}
                      <AnimatePresence>
                        {showSuggestions && (
                          <motion.div
                            initial={{ opacity: 0, y: -6 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: -6 }}
                            className="location-suggestions-dropdown glass"
                            style={{
                              position: 'absolute',
                              top: '100%',
                              left: 0,
                              right: 0,
                              zIndex: 1000,
                              marginTop: 4,
                              maxHeight: '220px',
                              overflowY: 'auto',
                              borderRadius: '10px',
                              border: '1px solid var(--glass-border)',
                              background: 'var(--bg-surface)',
                              boxShadow: '0 12px 30px rgba(0,0,0,0.15)',
                            }}
                          >
                            {suggestions.map((s, idx) => (
                              <div
                                key={s.id || idx}
                                onClick={() => selectSuggestion(s)}
                                style={{
                                  padding: '10px 14px',
                                  cursor: 'pointer',
                                  borderBottom: '1px solid var(--glass-border)',
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: 8,
                                  transition: 'background 0.15s',
                                }}
                                onMouseEnter={(e) => e.currentTarget.style.background = 'rgba(0,149,255,0.08)'}
                                onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}
                              >
                                <div style={{ flex: 1, minWidth: 0 }}>
                                  <div style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                    {s.title}
                                  </div>
                                  <div style={{ fontSize: '10px', color: 'var(--text-muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                    {s.subtitle || s.address}
                                  </div>
                                </div>
                              </div>
                            ))}
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>

                    {geoStatus && (
                      <div style={{ fontSize: '11px', color: 'var(--green)', marginTop: 8, fontWeight: 700 }}>
                        {geoStatus}
                      </div>
                    )}
                  </div>

                  <div className="form-grid" style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr', gap: 8 }}>
                    <div className="form-group">
                      <label>City</label>
                      <input 
                        type="text" className="auth-input" placeholder="Hyderabad"
                        value={city} onChange={(e) => setCity(e.target.value)} required disabled={loading}
                      />
                    </div>
                    <div className="form-group">
                      <label>State</label>
                      <input 
                        type="text" className="auth-input" placeholder="Telangana"
                        value={stateVal} onChange={(e) => setStateVal(e.target.value)} required disabled={loading}
                      />
                    </div>
                    <div className="form-group">
                      <label>Pincode</label>
                      <input 
                        type="text" className="auth-input" placeholder="500072"
                        value={pincode} onChange={(e) => setPincode(e.target.value)} required disabled={loading}
                      />
                    </div>
                  </div>
                </>
              )}

              {error && (
                <motion.div 
                  initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }}
                  style={{
                    color: 'var(--red)',
                    background: 'rgba(255, 26, 60, 0.1)',
                    border: '1px solid rgba(255, 26, 60, 0.3)',
                    borderRadius: '8px',
                    padding: '10px 14px',
                    fontSize: '12px',
                    fontWeight: 700,
                    textAlign: 'left',
                    margin: '10px 0',
                    lineHeight: 1.5,
                  }}
                >
                  {error}
                </motion.div>
              )}

              <motion.button 
                type="submit" className="emergency-btn mt-4" style={{ width: '100%' }}
                whileHover={{ scale: 1.02 }} whileTap={{ scale: 0.98 }} disabled={loading}
              >
                {loading ? 'PROCESSING...' : (isRegistering ? 'SUBMIT FOR VERIFICATION' : 'ENTER COMMAND CENTER')}
              </motion.button>
            </form>
          )}
        </AnimatePresence>

        {!pendingSuccess && (
          <>
            <button 
              onClick={() => { setIsRegistering(!isRegistering); setError(null); }}
              style={{ background: 'none', border: 'none', color: 'var(--text-secondary)', fontSize: 13, marginTop: 16, cursor: 'pointer', fontWeight: 600 }}
            >
              {isRegistering ? 'Already registered? Sign In' : "New Volunteer / Donor? Register Here"}
            </button>

            {/* Quick Demo Switcher for Evaluation */}
            <div style={{ marginTop: 24, padding: '12px', background: 'rgba(255,255,255,0.02)', borderRadius: 12, border: '1px solid var(--glass-border)' }}>
              <div style={{ fontSize: 10, fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: 8, letterSpacing: '0.05em' }}>
                Quick Presentation Test Logins
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', justifyContent: 'center' }}>
                <button
                  type="button"
                  onClick={() => fillQuickDemo('admin@demo.com', 'demo123', 'ADMIN')}
                  style={{ background: 'rgba(255,180,0,0.12)', border: '1px solid rgba(255,180,0,0.35)', color: '#d97706', padding: '5px 10px', borderRadius: 6, fontSize: 11, fontWeight: 800, cursor: 'pointer' }}
                >
                  Admin
                </button>
                <button
                  type="button"
                  onClick={() => fillQuickDemo('cityhosp@demo.com', 'demo123', 'HOSPITAL')}
                  style={{ background: 'rgba(0,149,255,0.12)', border: '1px solid rgba(0,149,255,0.3)', color: 'var(--blue)', padding: '5px 10px', borderRadius: 6, fontSize: 11, fontWeight: 800, cursor: 'pointer' }}
                >
                  Hospital
                </button>
                <button
                  type="button"
                  onClick={() => fillQuickDemo('donor1@demo.com', 'demo123', 'DONOR')}
                  style={{ background: 'rgba(255,26,60,0.12)', border: '1px solid rgba(255,26,60,0.3)', color: 'var(--red)', padding: '5px 10px', borderRadius: 6, fontSize: 11, fontWeight: 800, cursor: 'pointer' }}
                >
                  Approved Donor
                </button>
              </div>
            </div>
          </>
        )}

        <div style={{ marginTop: 16, fontSize: 11, color: 'var(--text-muted)', fontWeight: 800, textTransform: 'uppercase', letterSpacing: 1 }}>
          AWS SES Cloud Telemetry • RedPulse v2.4
        </div>
      </motion.div>

      {showMapPicker && (
        <LocationPickerModal
          isOpen={showMapPicker}
          onClose={() => setShowMapPicker(false)}
          initialLat={lat}
          initialLng={lng}
          initialAddress={address}
          title="Pin Convenient Donor Location"
          subtitle="Click anywhere or drag the pin to drop your exact donor location"
          onConfirm={handleMapConfirm}
        />
      )}
    </div>
  );
}

