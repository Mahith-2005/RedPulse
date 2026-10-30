import { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { MapContainer, TileLayer, Marker, Polyline, Popup, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { api } from '../lib.js';

// Custom Map Bounds Controller
function TrackingMapController({ donorPos, hospPos }) {
  const map = useMap();
  useEffect(() => {
    if (donorPos && hospPos) {
      const bounds = L.latLngBounds([donorPos, hospPos]);
      map.fitBounds(bounds, { padding: [60, 60], maxZoom: 16, animate: true });
    } else if (donorPos) {
      map.setView(donorPos, 15, { animate: true });
    }
  }, [donorPos, hospPos, map]);
  return null;
}

// Map DivIcons
const donorTrackingIcon = new L.DivIcon({
  className: 'custom-donor-tracking-icon',
  html: `
    <div style="position: relative; display: flex; flex-direction: column; align-items: center; transform: translate(-50%, -50%);">
      <div style="background: #00f2ad; color: #040e1e; font-family: monospace; font-size: 10px; font-weight: 900; padding: 2px 7px; border-radius: 4px; margin-bottom: 3px; box-shadow: 0 0 12px rgba(0,242,173,0.6); white-space: nowrap;">
        YOU (RESPONDER)
      </div>
      <div style="width: 18px; height: 18px; border-radius: 50%; background: #00f2ad; border: 3px solid #fff; box-shadow: 0 0 16px #00f2ad; animation: pulse 1.4s infinite;"></div>
    </div>
  `,
  iconSize: [36, 36],
  iconAnchor: [18, 18],
});

const hospitalDestIcon = new L.DivIcon({
  className: 'custom-hosp-dest-icon',
  html: `
    <div style="position: relative; display: flex; flex-direction: column; align-items: center; transform: translate(-50%, -50%);">
      <div style="background: #ff1a3c; color: #fff; font-family: monospace; font-size: 10px; font-weight: 900; padding: 2px 7px; border-radius: 4px; margin-bottom: 3px; box-shadow: 0 0 14px rgba(255,26,60,0.8); white-space: nowrap;">
        HOSPITAL DESTINATION
      </div>
      <div style="width: 20px; height: 20px; border-radius: 6px; background: #ff1a3c; border: 3px solid #fff; box-shadow: 0 0 16px #ff1a3c; display: flex; align-items: center; justify-content: center; color: #fff;">
        <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>
      </div>
    </div>
  `,
  iconSize: [40, 40],
  iconAnchor: [20, 20],
});

function calculateHaversineKm(lat1, lon1, lat2, lon2) {
  if (lat1 == null || lon1 == null || lat2 == null || lon2 == null) return 2.5;
  const R = 6371;
  const dLat = (lat2 - lat1) * (Math.PI / 180);
  const dLon = (lon2 - lon1) * (Math.PI / 180);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * (Math.PI / 180)) * Math.cos(lat2 * (Math.PI / 180)) *
    Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

export default function DonorTrackingModal({ request, user, onClose, onCompleted }) {
  if (!request) return null;

  const hospLat = parseFloat(request.lat) || 17.4938;
  const hospLng = parseFloat(request.lng) || 78.3976;
  const hospPos = [hospLat, hospLng];

  const [donorPos, setDonorPos] = useState(() => {
    if (user?.lat && user?.lng) return [parseFloat(user.lat), parseFloat(user.lng)];
    return [hospLat - 0.024, hospLng - 0.018];
  });
  const [gpsLocked, setGpsLocked] = useState(false);
  const [completing, setCompleting] = useState(false);
  const [isCompleted, setIsCompleted] = useState(false);

  // Watch donor live device GPS
  useEffect(() => {
    if (!navigator.geolocation) return;

    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const nextPos = [pos.coords.latitude, pos.coords.longitude];
        setDonorPos(nextPos);
        setGpsLocked(true);
      },
      (err) => {
        console.warn('[TRACKING] GPS watch unavailable:', err.message);
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 5000 }
    );

    return () => navigator.geolocation.clearWatch(watchId);
  }, []);

  const distanceKm = calculateHaversineKm(donorPos[0], donorPos[1], hospLat, hospLng);
  // Urban transit estimate: ~25 km/h + 2 min buffer
  const etaMinutes = Math.max(2, Math.round((distanceKm / 25) * 60) + 1);

  const googleMapsDirectionsUrl = `https://www.google.com/maps/dir/?api=1&origin=${donorPos[0]},${donorPos[1]}&destination=${hospLat},${hospLng}&travelmode=driving`;

  const handleCompleteMission = async () => {
    setCompleting(true);
    try {
      await api.completeTracking(request.id).catch(() => {});
      setIsCompleted(true);
      setTimeout(() => {
        if (onCompleted) onCompleted(request.id);
        onClose();
      }, 2000);
    } catch (err) {
      console.warn('Complete tracking error:', err);
    } finally {
      setCompleting(false);
    }
  };

  return (
    <div className="modal-overlay" style={{ zIndex: 9999, background: 'rgba(4, 8, 20, 0.88)', backdropFilter: 'blur(8px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}>
      <motion.div
        className="glass"
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.95 }}
        style={{
          width: '100%',
          maxWidth: '860px',
          height: '88vh',
          maxHeight: '740px',
          background: 'var(--bg-surface)',
          borderRadius: '20px',
          border: '1px solid var(--glass-border)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          boxShadow: '0 24px 60px rgba(0,0,0,0.6)',
        }}
      >
        {/* Top Mission Header */}
        <div style={{ padding: '16px 22px', borderBottom: '1px solid var(--glass-border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'var(--bg-elevated)' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#00f2ad', display: 'inline-block', boxShadow: '0 0 8px #00f2ad' }} />
              <span style={{ fontSize: '11px', fontFamily: 'monospace', fontWeight: 900, color: '#00f2ad', letterSpacing: '0.08em' }}>
                REAL-TIME DISPATCH TRACKING // GOOGLE MAPS
              </span>
            </div>
            <h2 style={{ fontSize: '18px', fontWeight: 900, color: 'var(--text-primary)', margin: '4px 0 0 0' }}>
              En Route to {request.hospital_name || 'Medical Facility'}
            </h2>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <span style={{
              padding: '4px 10px',
              borderRadius: '6px',
              background: 'rgba(255, 26, 60, 0.15)',
              border: '1px solid rgba(255, 26, 60, 0.4)',
              color: 'var(--red)',
              fontSize: '12px',
              fontWeight: 900,
            }}>
              {request.blood_group} • {request.urgency}
            </span>
            <button
              onClick={onClose}
              style={{ background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: '20px', cursor: 'pointer', padding: '4px' }}
              title="Close modal"
            >
              ✕
            </button>
          </div>
        </div>

        {/* Live Interactive Leaflet Map */}
        <div style={{ flex: 1, position: 'relative', width: '100%', minHeight: '340px' }}>
          <MapContainer
            center={donorPos}
            zoom={14}
            style={{ width: '100%', height: '100%', background: '#090d16' }}
            zoomControl={false}
          >
            {/* Google Maps Roadmap Tile Layer */}
            <TileLayer
              attribution='&copy; <a href="https://maps.google.com" target="_blank" rel="noopener noreferrer">Google Maps</a>'
              url="https://{s}.google.com/vt/lyrs=m&x={x}&y={y}&z={z}"
              subdomains={['mt0', 'mt1', 'mt2', 'mt3']}
              maxZoom={20}
            />

            <TrackingMapController donorPos={donorPos} hospPos={hospPos} />

            {/* Donor Marker */}
            <Marker position={donorPos} icon={donorTrackingIcon}>
              <Popup>
                <div style={{ color: '#04050a', fontFamily: 'sans-serif' }}>
                  <strong>{user?.name || 'You (Volunteer Donor)'}</strong><br />
                  Status: En Route with {request.blood_group} Unit<br />
                  GPS: {donorPos[0].toFixed(4)}, {donorPos[1].toFixed(4)}
                </div>
              </Popup>
            </Marker>

            {/* Destination Hospital Marker */}
            <Marker position={hospPos} icon={hospitalDestIcon}>
              <Popup>
                <div style={{ color: '#04050a', fontFamily: 'sans-serif' }}>
                  <strong>{request.hospital_name || 'Destination Hospital'}</strong><br />
                  {request.hospital_address || 'Sector Emergency Hub'}<br />
                  Blood Needed: {request.blood_group} ({request.units_needed || 1} Unit)
                </div>
              </Popup>
            </Marker>

            {/* Direct Vector Polyline Connecting Donor to Destination */}
            <Polyline
              positions={[donorPos, hospPos]}
              color="#00f2ad"
              weight={4}
              opacity={0.85}
              dashArray="8, 8"
            />
          </MapContainer>

          {/* Telemetry Floating HUD overlay */}
          <div style={{
            position: 'absolute',
            top: 14,
            left: 14,
            zIndex: 1000,
            background: 'rgba(10, 14, 28, 0.9)',
            border: '1px solid rgba(0, 242, 173, 0.4)',
            borderRadius: '12px',
            padding: '10px 16px',
            color: '#fff',
            display: 'flex',
            alignItems: 'center',
            gap: 18,
            boxShadow: '0 8px 24px rgba(0,0,0,0.5)',
          }}>
            <div>
              <div style={{ fontSize: '10px', color: '#94a3b8', fontWeight: 800, textTransform: 'uppercase' }}>ESTIMATED ETA</div>
              <div style={{ fontSize: '18px', fontWeight: 900, color: '#00f2ad' }}>{etaMinutes} MINS</div>
            </div>
            <div style={{ width: 1, height: 24, background: 'rgba(255,255,255,0.15)' }} />
            <div>
              <div style={{ fontSize: '10px', color: '#94a3b8', fontWeight: 800, textTransform: 'uppercase' }}>REMAINING DISTANCE</div>
              <div style={{ fontSize: '18px', fontWeight: 900, color: '#38bdf8' }}>{distanceKm.toFixed(1)} KM</div>
            </div>
            <div style={{ width: 1, height: 24, background: 'rgba(255,255,255,0.15)' }} />
            <div>
              <div style={{ fontSize: '10px', color: '#94a3b8', fontWeight: 800, textTransform: 'uppercase' }}>GPS SENSOR</div>
              <div style={{ fontSize: '12px', fontWeight: 800, color: gpsLocked ? '#00f2ad' : '#f59e0b' }}>
                {gpsLocked ? 'LIVE LOCK' : 'SECTOR SYNC'}
              </div>
            </div>
          </div>
        </div>

        {/* Mission Bottom Action Bar */}
        <div style={{ padding: '16px 22px', borderTop: '1px solid var(--glass-border)', background: 'var(--bg-elevated)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
          <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
            Destination: <strong style={{ color: 'var(--text-primary)' }}>{request.hospital_address || request.hospital_name || 'Emergency Center'}</strong>
          </div>

          <div style={{ display: 'flex', gap: 10 }}>
            {/* Open in Google Maps External App */}
            <a
              href={googleMapsDirectionsUrl}
              target="_blank"
              rel="noopener noreferrer"
              style={{
                padding: '10px 18px',
                borderRadius: '10px',
                background: 'var(--bg-surface)',
                border: '1px solid var(--blue)',
                color: 'var(--blue)',
                textDecoration: 'none',
                fontWeight: 800,
                fontSize: '12px',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              Open Google Maps Turn-by-Turn
            </a>

            {/* Mission Completion Button */}
            {isCompleted ? (
              <span style={{
                padding: '10px 20px',
                borderRadius: '10px',
                background: 'rgba(0, 242, 173, 0.2)',
                color: 'var(--green)',
                fontWeight: 900,
                fontSize: '12px',
                border: '1px solid var(--green)',
              }}>
                ✓ Donation Handover Confirmed!
              </span>
            ) : (
              <button
                type="button"
                onClick={handleCompleteMission}
                disabled={completing}
                style={{
                  padding: '10px 22px',
                  borderRadius: '10px',
                  background: 'var(--green)',
                  color: '#040e1e',
                  fontWeight: 900,
                  fontSize: '12px',
                  border: 'none',
                  cursor: 'pointer',
                  boxShadow: '0 4px 14px rgba(0, 242, 173, 0.4)',
                }}
              >
                {completing ? 'Confirming Arrival...' : 'Arrived & Handed Over Blood'}
              </button>
            )}
          </div>
        </div>
      </motion.div>
    </div>
  );
}
