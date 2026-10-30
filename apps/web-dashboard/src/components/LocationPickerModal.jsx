import React, { useState, useEffect, useRef, useMemo } from 'react';
import { MapContainer, TileLayer, Marker, useMap, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { motion, AnimatePresence } from 'framer-motion';
import { reverseGeocode, fetchAddressSuggestions, resolveGooglePlaceLocation, getActiveContextCoords } from '../lib.js';

const GOOGLE_MAP_LAYERS = {
  roadmap: {
    id: 'roadmap',
    name: 'Roadmap',
    url: 'https://{s}.google.com/vt/lyrs=m&x={x}&y={y}&z={z}',
    subdomains: ['mt0', 'mt1', 'mt2', 'mt3'],
    maxZoom: 20
  },
  satellite: {
    id: 'satellite',
    name: 'Satellite',
    url: 'https://{s}.google.com/vt/lyrs=s,h&x={x}&y={y}&z={z}',
    subdomains: ['mt0', 'mt1', 'mt2', 'mt3'],
    maxZoom: 20
  },
  terrain: {
    id: 'terrain',
    name: 'Terrain',
    url: 'https://{s}.google.com/vt/lyrs=p&x={x}&y={y}&z={z}',
    subdomains: ['mt0', 'mt1', 'mt2', 'mt3'],
    maxZoom: 20
  }
};

const pinIcon = new L.DivIcon({
  className: 'custom-picker-pin',
  html: `
    <div style="position: relative; display: flex; flex-direction: column; align-items: center; transform: translate(-50%, -100%); cursor: grab;">
      <div style="
        background: #ff1a3c;
        color: #fff;
        font-family: monospace;
        font-weight: 900;
        font-size: 10px;
        padding: 3px 8px;
        border-radius: 6px;
        margin-bottom: 2px;
        box-shadow: 0 0 14px rgba(255, 26, 60, 0.7);
        border: 1px solid #fff;
        white-space: nowrap;
        animation: pulse 1.5s infinite;
      ">
        PIN LOCATION
      </div>
      <div style="
        background-color: #ff1a3c;
        width: 18px;
        height: 18px;
        border-radius: 50% 50% 50% 0;
        transform: rotate(-45deg);
        border: 2px solid #fff;
        box-shadow: 0 4px 12px rgba(0,0,0,0.5);
      "></div>
    </div>
  `,
  iconSize: [40, 50],
  iconAnchor: [20, 50]
});

function MapClickHandler({ onLocationSelect }) {
  useMapEvents({
    click(e) {
      if (e.latlng) {
        onLocationSelect(e.latlng.lat, e.latlng.lng);
      }
    }
  });
  return null;
}

function MapController({ center, zoom, flyTrigger }) {
  const map = useMap();
  useEffect(() => {
    if (center && !isNaN(center[0]) && !isNaN(center[1])) {
      map.flyTo(center, zoom || 15, { animate: true, duration: 1 });
    }
  }, [center, zoom, flyTrigger, map]);
  return null;
}

export default function LocationPickerModal({
  isOpen,
  onClose,
  initialLat,
  initialLng,
  initialAddress = '',
  title = 'Pin Exact Location on Map',
  subtitle = 'Drag the pin or click anywhere on Google Maps to pinpoint the exact location',
  onConfirm
}) {
  const defaultCoords = getActiveContextCoords();
  const initLat = initialLat != null && !isNaN(initialLat) ? Number(initialLat) : defaultCoords.lat;
  const initLng = initialLng != null && !isNaN(initialLng) ? Number(initialLng) : defaultCoords.lng;

  const [position, setPosition] = useState([initLat, initLng]);
  const [mapLayer, setMapLayer] = useState('roadmap');
  const [addressDetails, setAddressDetails] = useState({
    address: initialAddress || '',
    city: 'Hyderabad',
    state: 'Telangana',
    pincode: '',
    fullAddress: initialAddress || '',
    displayName: initialAddress || ''
  });
  const [geocoding, setGeocoding] = useState(false);
  const [flyTrigger, setFlyTrigger] = useState(0);

  // Search autocomplete inside map
  const [searchQuery, setSearchQuery] = useState('');
  const [suggestions, setSuggestions] = useState([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [searching, setSearching] = useState(false);
  const searchDebounce = useRef(null);

  // Load initial reverse geocode if no address provided
  useEffect(() => {
    if (isOpen) {
      const lat = initialLat != null && !isNaN(initialLat) ? Number(initialLat) : defaultCoords.lat;
      const lng = initialLng != null && !isNaN(initialLng) ? Number(initialLng) : defaultCoords.lng;
      setPosition([lat, lng]);
      handleCoordsChange(lat, lng, false);
    }
  }, [isOpen, initialLat, initialLng]);

  const handleCoordsChange = async (lat, lng, fly = true) => {
    setPosition([lat, lng]);
    if (fly) setFlyTrigger(t => t + 1);

    setGeocoding(true);
    try {
      const res = await reverseGeocode(lat, lng);
      if (res) {
        setAddressDetails({
          address: res.address || res.displayName || '',
          city: res.city || 'Hyderabad',
          state: res.state || 'Telangana',
          pincode: res.pincode || '',
          fullAddress: res.fullAddress || res.displayName || '',
          displayName: res.displayName || ''
        });
      }
    } catch (_) {}
    finally {
      setGeocoding(false);
    }
  };

  const handleSearchChange = (e) => {
    const val = e.target.value;
    setSearchQuery(val);
    if (searchDebounce.current) clearTimeout(searchDebounce.current);

    if (!val || val.trim().length < 2) {
      setSuggestions([]);
      setShowSuggestions(false);
      return;
    }

    setShowSuggestions(true);
    setSearching(true);
    searchDebounce.current = setTimeout(async () => {
      try {
        const results = await fetchAddressSuggestions(val, { lat: position[0], lng: position[1] });
        setSuggestions(results || []);
      } catch (_) {}
      finally {
        setSearching(false);
      }
    }, 220);
  };

  const handleSelectSuggestion = async (item) => {
    setShowSuggestions(false);
    setSearchQuery(item.title || item.address || '');

    if (item.placeId && (item.lat == null || item.lng == null)) {
      setGeocoding(true);
      try {
        const details = await resolveGooglePlaceLocation(item.placeId);
        if (details) {
          setPosition([details.lat, details.lng]);
          setFlyTrigger(t => t + 1);
          setAddressDetails({
            address: details.address || item.title,
            city: details.city || 'Hyderabad',
            state: details.state || 'Telangana',
            pincode: details.pincode || '',
            fullAddress: details.fullAddress || details.displayName || item.subtitle,
            displayName: details.displayName || item.title
          });
        }
      } catch (_) {}
      finally {
        setGeocoding(false);
      }
    } else if (item.lat != null && item.lng != null) {
      setPosition([Number(item.lat), Number(item.lng)]);
      setFlyTrigger(t => t + 1);
      setAddressDetails({
        address: item.address || item.title,
        city: item.city || 'Hyderabad',
        state: item.state || 'Telangana',
        pincode: item.pincode || '',
        fullAddress: item.subtitle || item.address || item.title,
        displayName: item.title
      });
    }
  };

  const handleUseGPS = () => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        handleCoordsChange(pos.coords.latitude, pos.coords.longitude, true);
      },
      () => {},
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const handleConfirm = () => {
    onConfirm?.({
      lat: Number(position[0].toFixed(5)),
      lng: Number(position[1].toFixed(5)),
      address: addressDetails.address,
      city: addressDetails.city || 'Hyderabad',
      state: addressDetails.state || 'Telangana',
      pincode: addressDetails.pincode,
      fullAddress: addressDetails.fullAddress || addressDetails.displayName || addressDetails.address
    });
    onClose();
  };

  if (!isOpen) return null;

  return (
    <div
      className="modal-overlay"
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 2000,
        background: 'rgba(0,0,0,0.85)',
        backdropFilter: 'blur(8px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '16px'
      }}
    >
      <motion.div
        className="glass"
        onClick={e => e.stopPropagation()}
        initial={{ scale: 0.94, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        exit={{ scale: 0.94, opacity: 0 }}
        style={{
          width: '100%',
          maxWidth: '920px',
          height: '88vh',
          display: 'flex',
          flexDirection: 'column',
          background: 'var(--bg-surface)',
          borderRadius: '24px',
          border: '1px solid var(--glass-border)',
          overflow: 'hidden',
          boxShadow: '0 24px 64px rgba(0,0,0,0.45)',
          color: 'var(--text-primary)'
        }}
      >
        {/* Header */}
        <div style={{ padding: '16px 24px', borderBottom: '1px solid var(--glass-border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'rgba(255,255,255,0.02)' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <h2 style={{ fontSize: '18px', fontWeight: 900, color: 'var(--blue)' }}>{title}</h2>
            </div>
            <p style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '2px' }}>{subtitle}</p>
          </div>
          <button
            onClick={onClose}
            style={{
              background: 'rgba(255,255,255,0.06)',
              border: '1px solid var(--glass-border)',
              borderRadius: '8px',
              color: 'var(--text-muted)',
              fontSize: '18px',
              padding: '6px 12px',
              cursor: 'pointer'
            }}
          >
            ✕
          </button>
        </div>

        {/* Toolbar: Search input, GPS, Layer controls */}
        <div style={{ padding: '10px 24px', borderBottom: '1px solid var(--glass-border)', display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center', background: 'rgba(0,0,0,0.1)' }}>
          {/* Autocomplete Search input inside Map */}
          <div style={{ flex: 1, minWidth: '260px', position: 'relative' }}>
            <div style={{ display: 'flex', alignItems: 'center', background: 'var(--bg-base)', border: '1px solid var(--glass-border)', borderRadius: '10px', padding: '0 12px' }}>
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" style={{ marginRight: '8px', flexShrink: 0 }}>
                <circle cx="11" cy="11" r="8" />
                <line x1="21" y1="21" x2="16.65" y2="16.65" />
              </svg>
              <input
                type="text"
                value={searchQuery}
                onChange={handleSearchChange}
                placeholder="Search location in Hyderabad (e.g. Kukatpally, Miyapur, Jubilee Hills)..."
                style={{
                  flex: 1,
                  background: 'transparent',
                  border: 'none',
                  padding: '10px 0',
                  color: 'var(--text-primary)',
                  fontSize: '13px',
                  outline: 'none'
                }}
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => { setSearchQuery(''); setSuggestions([]); }}
                  style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', fontSize: '12px' }}
                >
                  ✕
                </button>
              )}
            </div>

            {/* Suggestions Dropdown */}
            {showSuggestions && (
              <div
                style={{
                  position: 'absolute',
                  top: '105%',
                  left: 0,
                  right: 0,
                  zIndex: 2500,
                  background: 'var(--bg-surface)',
                  border: '1px solid var(--glass-border)',
                  borderRadius: '12px',
                  boxShadow: '0 12px 36px rgba(0,0,0,0.5)',
                  maxHeight: '260px',
                  overflowY: 'auto'
                }}
              >
                {searching ? (
                  <div style={{ padding: '12px', textAlign: 'center', fontSize: '12px', color: 'var(--text-muted)' }}>
                    Searching nearby locations...
                  </div>
                ) : suggestions.length === 0 ? (
                  <div style={{ padding: '12px', textAlign: 'center', fontSize: '12px', color: 'var(--text-muted)' }}>
                    No matching location found. You can click directly on the map.
                  </div>
                ) : (
                  suggestions.map((item) => (
                    <div
                      key={item.id}
                      onClick={() => handleSelectSuggestion(item)}
                      style={{
                        padding: '10px 14px',
                        borderBottom: '1px solid var(--glass-border)',
                        cursor: 'pointer',
                        transition: 'background 0.15s',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '10px'
                      }}
                      onMouseEnter={e => e.currentTarget.style.background = 'rgba(0, 149, 255, 0.08)'}
                      onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                    >
                      <div style={{ flex: 1, overflow: 'hidden' }}>
                        <div style={{ fontSize: '13px', fontWeight: 800, color: 'var(--text-primary)' }}>{item.title}</div>
                        <div style={{ fontSize: '11px', color: 'var(--text-secondary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {item.formattedSubtitle || item.subtitle}
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>

          {/* Quick Action Buttons */}
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <button
              type="button"
              onClick={handleUseGPS}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                padding: '8px 12px',
                background: 'rgba(0, 149, 255, 0.12)',
                color: 'var(--blue)',
                border: '1px solid rgba(0, 149, 255, 0.3)',
                borderRadius: '8px',
                fontSize: '11px',
                fontWeight: 800,
                cursor: 'pointer'
              }}
            >
              My GPS
            </button>

            {/* Quick Sector presets */}
            {[
              { label: 'Kukatpally', lat: 17.4933, lng: 78.3914 },
              { label: 'Miyapur', lat: 17.4968, lng: 78.3614 },
              { label: 'Jubilee Hills', lat: 17.4319, lng: 78.4073 },
              { label: 'Gachibowli', lat: 17.4401, lng: 78.3489 }
            ].map(preset => (
              <button
                key={preset.label}
                type="button"
                onClick={() => handleCoordsChange(preset.lat, preset.lng, true)}
                style={{
                  padding: '8px 10px',
                  background: 'rgba(255,255,255,0.04)',
                  color: 'var(--text-secondary)',
                  border: '1px solid var(--glass-border)',
                  borderRadius: '8px',
                  fontSize: '11px',
                  fontWeight: 700,
                  cursor: 'pointer'
                }}
              >
                {preset.label}
              </button>
            ))}

            {/* Map Layer Switcher */}
            <div style={{ display: 'flex', borderRadius: '8px', overflow: 'hidden', border: '1px solid var(--glass-border)' }}>
              {Object.keys(GOOGLE_MAP_LAYERS).map(lKey => (
                <button
                  key={lKey}
                  type="button"
                  onClick={() => setMapLayer(lKey)}
                  style={{
                    padding: '8px 10px',
                    border: 'none',
                    fontSize: '10px',
                    fontWeight: 800,
                    textTransform: 'uppercase',
                    cursor: 'pointer',
                    background: mapLayer === lKey ? 'var(--blue)' : 'rgba(255,255,255,0.05)',
                    color: mapLayer === lKey ? '#fff' : 'var(--text-muted)'
                  }}
                >
                  {GOOGLE_MAP_LAYERS[lKey].name}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Map Container */}
        <div style={{ flex: 1, position: 'relative', width: '100%', minHeight: '320px' }}>
          <MapContainer
            center={position}
            zoom={15}
            style={{ width: '100%', height: '100%', background: 'var(--bg-base)' }}
            zoomControl={false}
          >
            <TileLayer
              key={mapLayer}
              attribution='&copy; <a href="https://maps.google.com" target="_blank" rel="noopener noreferrer">Google Maps</a>'
              url={GOOGLE_MAP_LAYERS[mapLayer].url}
              subdomains={GOOGLE_MAP_LAYERS[mapLayer].subdomains}
              maxZoom={GOOGLE_MAP_LAYERS[mapLayer].maxZoom}
            />

            <MapController center={position} zoom={15} flyTrigger={flyTrigger} />
            <MapClickHandler onLocationSelect={(lat, lng) => handleCoordsChange(lat, lng, false)} />

            <Marker
              position={position}
              icon={pinIcon}
              draggable={true}
              eventHandlers={{
                dragend: (e) => {
                  const marker = e.target;
                  if (marker) {
                    const latlng = marker.getLatLng();
                    handleCoordsChange(latlng.lat, latlng.lng, false);
                  }
                }
              }}
            />
          </MapContainer>

          {/* Floating Instruction Overlay */}
          <div
            style={{
              position: 'absolute',
              top: '14px',
              left: '50%',
              transform: 'translateX(-50%)',
              zIndex: 1000,
              background: 'rgba(10, 14, 30, 0.88)',
              border: '1px solid rgba(255,26,60,0.4)',
              borderRadius: '20px',
              padding: '6px 16px',
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              boxShadow: '0 8px 24px rgba(0,0,0,0.4)',
              color: '#fff',
              fontSize: '11px',
              fontWeight: 800,
              letterSpacing: '0.4px',
              pointerEvents: 'none'
            }}
          >
            <span style={{ color: '#ff1a3c' }}>●</span> Click anywhere or drag marker to adjust pin
          </div>
        </div>

        {/* Footer: Resolved Address & Confirmation */}
        <div style={{ padding: '16px 24px', borderTop: '1px solid var(--glass-border)', background: 'rgba(255,255,255,0.02)', display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '16px' }}>
          <div style={{ flex: 1, minWidth: '300px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
              <span style={{ fontSize: '11px', fontWeight: 900, color: 'var(--red-bright)', letterSpacing: '0.5px' }}>
                PINNED COORDINATES:
              </span>
              <span style={{ fontFamily: 'monospace', fontSize: '12px', fontWeight: 800, color: 'var(--blue)', background: 'rgba(0,149,255,0.1)', padding: '2px 6px', borderRadius: '4px' }}>
                {position[0].toFixed(5)}, {position[1].toFixed(5)}
              </span>
              {geocoding && (
                <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>Resolving address...</span>
              )}
            </div>
            <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-primary)', lineHeight: 1.4 }}>
              {addressDetails.fullAddress || addressDetails.address || 'Address pending coordinate resolution...'}
            </div>
            <div style={{ fontSize: '11px', color: 'var(--text-secondary)', marginTop: '2px' }}>
              City: <strong>{addressDetails.city}</strong> • State: <strong>{addressDetails.state}</strong> {addressDetails.pincode ? `• PIN: ${addressDetails.pincode}` : ''}
            </div>
          </div>

          <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
            <button
              type="button"
              onClick={onClose}
              style={{
                padding: '10px 18px',
                borderRadius: '10px',
                border: '1px solid var(--glass-border)',
                background: 'transparent',
                color: 'var(--text-secondary)',
                fontWeight: 800,
                fontSize: '12px',
                cursor: 'pointer'
              }}
            >
              CANCEL
            </button>
            <button
              type="button"
              onClick={handleConfirm}
              style={{
                padding: '12px 24px',
                borderRadius: '10px',
                border: 'none',
                background: 'var(--blue)',
                color: '#fff',
                fontWeight: 900,
                fontSize: '13px',
                letterSpacing: '0.5px',
                cursor: 'pointer',
                boxShadow: '0 8px 20px rgba(0, 149, 255, 0.4)',
                display: 'flex',
                alignItems: 'center',
                gap: '8px'
              }}
            >
              <span>✓</span> CONFIRM PINNED LOCATION
            </button>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
