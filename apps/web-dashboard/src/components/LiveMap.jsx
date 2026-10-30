import { useState, useEffect, useRef } from 'react';
import { MapContainer, TileLayer, Marker, Popup, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { api } from '../lib.js';

// ── Icons for Industrial HUD ─────────────────────────────────
const createDonorIcon = (bloodGroup = 'O+', status = 'ACTIVE') => {
  const isInactive = status === 'INACTIVE';
  const color = isInactive ? '#ffb800' : '#00f2ad';
  const pulseClass = isInactive ? '' : 'donor-pulse-active';

  return new L.DivIcon({
    className: 'custom-donor-icon',
    html: `
      <div style="position: relative; display: flex; flex-direction: column; align-items: center; transform: translate(-50%, -50%);">
        <div style="
          background: #0a0e1e;
          border: 1.5px solid ${color};
          color: ${color};
          font-family: monospace;
          font-weight: 800;
          font-size: 9px;
          padding: 1px 4px;
          border-radius: 4px;
          margin-bottom: 2px;
          box-shadow: 0 0 8px ${color}88;
          white-space: nowrap;
        ">
          ${bloodGroup}
        </div>
        <div style="
          background-color: ${color};
          width: 12px;
          height: 12px;
          border-radius: 50%;
          border: 2px solid #fff;
          box-shadow: 0 0 12px ${color};
        "></div>
      </div>
    `,
    iconSize: [30, 30],
    iconAnchor: [15, 20]
  });
};

const emergencyIcon = new L.DivIcon({
  className: 'custom-emergency-icon',
  html: `
    <div style="position: relative; display: flex; flex-direction: column; align-items: center; transform: translate(-50%, -50%);">
      <div style="
        background: rgba(255, 26, 60, 0.9);
        color: #fff;
        font-family: monospace;
        font-weight: 900;
        font-size: 10px;
        padding: 2px 6px;
        border-radius: 4px;
        margin-bottom: 3px;
        box-shadow: 0 0 14px rgba(255, 26, 60, 0.8);
        animation: pulse 1.2s infinite;
      ">
        EMERGENCY
      </div>
      <div style="
        background-color: #ff1a3c;
        width: 16px;
        height: 16px;
        border-radius: 50%;
        border: 2px solid #fff;
        box-shadow: 0 0 18px #ff1a3c;
      "></div>
    </div>
  `,
  iconSize: [40, 40],
  iconAnchor: [20, 24]
});

const vehicleIcon = new L.DivIcon({
  className: 'custom-vehicle-icon',
  html: `<div style="display:flex;align-items:center;justify-content:center;width:28px;height:28px;background:#0284c7;border:2px solid #fff;border-radius:6px;box-shadow:0 0 12px #38bdf8;color:#fff;"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 17h4V5H2v12h3m9 0a2 2 0 1 0 4 0 2 2 0 1 0-4 0m-9 0a2 2 0 1 0 4 0 2 2 0 1 0-4 0m9-5h4l3 3v2h-7V12z"/><path d="M6 9h4M8 7v4"/></svg></div>`,
  iconSize: [30, 30],
  iconAnchor: [15, 15]
});

const youIcon = new L.DivIcon({
  className: 'custom-you-icon',
  html: `
    <div style="position: relative; display: flex; flex-direction: column; align-items: center; transform: translate(-50%, -50%);">
      <div style="background: #0095ff; color: #fff; font-family: monospace; font-size: 9px; font-weight: 800; padding: 1px 5px; border-radius: 4px; margin-bottom: 2px;">
        YOU
      </div>
      <div style="background-color: #0095ff; width: 14px; height: 14px; border-radius: 50%; border: 2px solid #fff; box-shadow: 0 0 16px #0095ff;"></div>
    </div>
  `,
  iconSize: [30, 30],
  iconAnchor: [15, 15]
});

const hospitalIcon = new L.DivIcon({
  className: 'custom-hospital-icon',
  html: `
    <div style="position: relative; display: flex; flex-direction: column; align-items: center; transform: translate(-50%, -50%);">
      <div style="
        background: #0f172a;
        border: 1.5px solid #38bdf8;
        color: #38bdf8;
        font-family: monospace;
        font-weight: 800;
        font-size: 9px;
        padding: 1px 5px;
        border-radius: 4px;
        margin-bottom: 2px;
        box-shadow: 0 0 10px rgba(56, 189, 248, 0.5);
        white-space: nowrap;
      ">
        HOSPITAL
      </div>
      <div style="
        background-color: #0284c7;
        width: 14px;
        height: 14px;
        border-radius: 4px;
        border: 2px solid #fff;
        box-shadow: 0 0 14px #38bdf8;
        display: flex;
        align-items: center;
        justify-content: center;
        color: #fff;
      ">
        <svg width="8" height="8" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>
      </div>
    </div>
  `,
  iconSize: [30, 30],
  iconAnchor: [15, 15]
});

// ── Map Controller & Bounds Component ─────────────────────────────
function MapController({ center, zoom, bounds, targetFlyTo, flyTrigger }) {
  const map = useMap();

  useEffect(() => {
    if (targetFlyTo && !isNaN(targetFlyTo[0]) && !isNaN(targetFlyTo[1])) {
      map.flyTo(targetFlyTo, 16, { animate: true, duration: 1.2 });
    }
  }, [targetFlyTo, flyTrigger, map]);

  useEffect(() => {
    if (bounds && bounds.isValid && bounds.isValid()) {
      map.fitBounds(bounds, { padding: [50, 50], maxZoom: 15, animate: true });
    } else if (center) {
      map.setView(center, zoom || 14, { animate: true });
    }
  }, [center, zoom, bounds, map]);

  return null;
}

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
    url: 'https://{s}.google.com/vt/lyrs=y&x={x}&y={y}&z={z}',
    subdomains: ['mt0', 'mt1', 'mt2', 'mt3'],
    maxZoom: 20
  },
  traffic: {
    id: 'traffic',
    name: 'Traffic',
    url: 'https://{s}.google.com/vt/lyrs=m,traffic&x={x}&y={y}&z={z}',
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

export default function LiveMap({ requests = [], selectedRequest = null, trackingData }) {
  const [center, setCenter] = useState([19.0760, 72.8777]); // Default sector center
  const [userPos, setUserPos] = useState(null);
  const [donors, setDonors] = useState([]);
  const [hospitals, setHospitals] = useState([]);
  const [zoom, setZoom] = useState(13);
  const [autoFocus, setAutoFocus] = useState(true);
  const [fitBoundsTrigger, setFitBoundsTrigger] = useState(null);
  const [targetFlyTo, setTargetFlyTo] = useState(null);
  const [flyTrigger, setFlyTrigger] = useState(0);
  const [activeMapLayer, setActiveMapLayer] = useState('roadmap');

  // Detect and watch user's device location
  useEffect(() => {
    if (navigator.geolocation) {
      const watchId = navigator.geolocation.watchPosition(
        (pos) => {
          const newPos = [pos.coords.latitude, pos.coords.longitude];
          setUserPos(newPos);
        },
        (err) => {
          console.warn('[MAP] Geolocation watch unavailable or denied:', err.message);
        },
        { enableHighAccuracy: true, timeout: 10000 }
      );
      return () => navigator.geolocation.clearWatch(watchId);
    }
  }, []);

  // Sync donors and hospitals from database
  useEffect(() => {
    async function loadMapData() {
      try {
        const [donorsData, hospitalsData] = await Promise.all([
          api.getDonors().catch(() => []),
          api.getAllHospitals().catch(() => []),
        ]);

        setHospitals(hospitalsData || []);
        
        // Map donors with accurate coordinates or deterministic dispersion
        const mapped = (donorsData || []).map((d, index) => {
          let lat = parseFloat(d.lat);
          let lng = parseFloat(d.lng);

          if (isNaN(lat) || isNaN(lng)) {
            const baseCenter = userPos || center;
            const angle = (index * (360 / Math.max(donorsData.length, 1))) * (Math.PI / 180);
            const radiusKm = 1.2 + (index % 4) * 0.8;
            lat = baseCenter[0] + (radiusKm / 111) * Math.sin(angle);
            lng = baseCenter[1] + (radiusKm / (111 * Math.cos(baseCenter[0] * Math.PI / 180))) * Math.cos(angle);
          }

          return { ...d, lat, lng };
        });

        setDonors(mapped);
      } catch (err) {
        console.warn('[MAP] Map data sync failed:', err);
      }
    }

    loadMapData();
    const interval = setInterval(loadMapData, 15000);
    return () => clearInterval(interval);
  }, [userPos, center]);

  // Compute bounding box across all active nodes (Donors + Hospitals + Requests + Operator)
  const computeAllBounds = () => {
    const allPoints = [];
    if (userPos) allPoints.push(userPos);
    donors.forEach(d => {
      if (!isNaN(d.lat) && !isNaN(d.lng)) allPoints.push([d.lat, d.lng]);
    });
    hospitals.forEach(h => {
      if (!isNaN(h.lat) && !isNaN(h.lng)) allPoints.push([parseFloat(h.lat), parseFloat(h.lng)]);
    });
    requests.forEach(r => {
      if (!isNaN(r.lat) && !isNaN(r.lng)) allPoints.push([parseFloat(r.lat), parseFloat(r.lng)]);
    });

    return allPoints.length > 0 ? L.latLngBounds(allPoints) : null;
  };

  // Autofocus trigger: automatically centers and fits all nodes when data loads or changes
  useEffect(() => {
    if (!autoFocus) return;
    if (selectedRequest?.lat && selectedRequest?.lng) return; // Selected alert takes priority

    const bounds = computeAllBounds();
    if (bounds) {
      setFitBoundsTrigger(bounds);
    }
  }, [donors, hospitals, requests, autoFocus]);

  // When an emergency request is selected from the Live Alerts list, fly right to it
  useEffect(() => {
    if (selectedRequest) {
      const lat = parseFloat(selectedRequest.lat);
      const lng = parseFloat(selectedRequest.lng);
      if (!isNaN(lat) && !isNaN(lng)) {
        setTargetFlyTo([lat, lng]);
        setFlyTrigger(t => t + 1);
      }
    }
  }, [selectedRequest]);

  // Update center if active tracking courier data arrives
  useEffect(() => {
    if (trackingData?.lat && trackingData?.lng) {
      const courierPos = [parseFloat(trackingData.lat), parseFloat(trackingData.lng)];
      setTargetFlyTo(courierPos);
      setFlyTrigger(t => t + 1);
    }
  }, [trackingData]);

  // Focus actions
  const handleToggleAutoFocus = () => {
    setAutoFocus(prev => {
      const next = !prev;
      if (next) {
        const bounds = computeAllBounds();
        if (bounds) setFitBoundsTrigger(bounds);
      }
      return next;
    });
  };

  const handleFocusAll = () => {
    const bounds = computeAllBounds();
    if (bounds) {
      setFitBoundsTrigger(bounds);
    }
  };

  const handleFocusHospitals = () => {
    const hospitalPoints = hospitals
      .map(h => [parseFloat(h.lat), parseFloat(h.lng)])
      .filter(([lat, lng]) => !isNaN(lat) && !isNaN(lng));
    if (hospitalPoints.length > 0) {
      setFitBoundsTrigger(L.latLngBounds(hospitalPoints));
    }
  };

  const handleFocusAlert = () => {
    const target = selectedRequest || requests[0];
    if (target?.lat && target?.lng) {
      setTargetFlyTo([parseFloat(target.lat), parseFloat(target.lng)]);
      setFlyTrigger(t => t + 1);
    }
  };

  const flyToCoord = (lat, lng) => {
    setTargetFlyTo([lat, lng]);
    setFlyTrigger(t => t + 1);
  };

  const totalActiveNodes = donors.length + hospitals.length + requests.length;

  return (
    <div className="live-map-wrapper" style={{ height: '520px', width: '100%', position: 'relative', background: 'var(--bg-base)', borderRadius: '12px', overflow: 'hidden', border: '1px solid var(--glass-border)' }}>
      <MapContainer 
        center={center} 
        zoom={zoom} 
        style={{ width: '100%', height: '100%', background: 'transparent' }}
        zoomControl={false}
      >
        {/* Authentic Google Maps Tile Layer */}
        <TileLayer
          key={activeMapLayer}
          attribution='&copy; <a href="https://maps.google.com" target="_blank" rel="noopener noreferrer">Google Maps</a>'
          url={GOOGLE_MAP_LAYERS[activeMapLayer].url}
          subdomains={GOOGLE_MAP_LAYERS[activeMapLayer].subdomains}
          maxZoom={GOOGLE_MAP_LAYERS[activeMapLayer].maxZoom}
          className="google-map-tiles"
        />

        <MapController 
          center={center} 
          zoom={zoom} 
          bounds={fitBoundsTrigger} 
          targetFlyTo={targetFlyTo} 
          flyTrigger={flyTrigger} 
        />

        {/* Current User Marker */}
        {userPos && (
          <Marker position={userPos} icon={youIcon}>
            <Popup>
              <div style={{ color: '#04050a', fontFamily: 'sans-serif' }}>
                <strong>COMMAND OPERATOR (YOU)</strong><br/>
                Coordinates: {userPos[0].toFixed(4)}, {userPos[1].toFixed(4)}<br/>
                <button 
                  onClick={() => flyToCoord(userPos[0], userPos[1])}
                  style={{ marginTop: '6px', padding: '4px 8px', fontSize: '11px', background: '#0095ff', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 700 }}
                >
                  Focus Operator
                </button>
              </div>
            </Popup>
          </Marker>
        )}

        {/* Active Interception Tracking Vehicle */}
        {trackingData?.lat && trackingData?.lng && (
          <Marker 
            position={[parseFloat(trackingData.lat), parseFloat(trackingData.lng)]} 
            icon={vehicleIcon}
          >
            <Popup>
              <div style={{ color: '#04050a', fontFamily: 'sans-serif' }}>
                <strong>ACTIVE COURIER UNIT</strong><br/>
                ETA: {trackingData.eta_seconds ? `${Math.round(trackingData.eta_seconds / 60)} min` : 'En Route'}<br/>
                <button 
                  onClick={() => flyToCoord(parseFloat(trackingData.lat), parseFloat(trackingData.lng))}
                  style={{ marginTop: '6px', padding: '4px 8px', fontSize: '11px', background: '#0284c7', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 700 }}
                >
                  Focus Courier
                </button>
              </div>
            </Popup>
          </Marker>
        )}

        {/* Registered Hospitals Network Markers */}
        {hospitals.map(h => {
          const lat = parseFloat(h.lat);
          const lng = parseFloat(h.lng);
          if (isNaN(lat) || isNaN(lng)) return null;
          const totalUnits = Object.values(h.blood_stock || {}).reduce((a, b) => a + (Number(b) || 0), 0);

          return (
            <Marker key={h.id} position={[lat, lng]} icon={hospitalIcon}>
              <Popup>
                <div style={{ color: '#04050a', fontFamily: 'sans-serif', minWidth: '170px' }}>
                  <div style={{ fontWeight: 800, fontSize: '13px', color: '#0284c7' }}>{h.name}</div>
                  <div style={{ fontSize: '11px', marginTop: '4px' }}>
                    <strong>Address:</strong> {h.address ? `${h.address}, ${h.city || ''}` : h.city || 'Sector Hub'}<br/>
                    <strong>Total Stock:</strong> <span style={{ color: totalUnits > 10 ? '#00b887' : '#e67e22', fontWeight: 800 }}>{totalUnits} Units</span><br/>
                    <div style={{ marginTop: '4px', fontSize: '10px', color: '#4a5568', background: '#edf2f7', padding: '3px 6px', borderRadius: '4px' }}>
                      A+: {h.blood_stock?.['A+'] ?? 0} | B+: {h.blood_stock?.['B+'] ?? 0} | O+: {h.blood_stock?.['O+'] ?? 0} | O-: {h.blood_stock?.['O-'] ?? 0}
                    </div>
                    <button 
                      onClick={() => flyToCoord(lat, lng)}
                      style={{ marginTop: '6px', width: '100%', padding: '4px 8px', fontSize: '11px', background: '#0284c7', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 700 }}
                    >
                      Focus Hospital
                    </button>
                  </div>
                </div>
              </Popup>
            </Marker>
          );
        })}

        {/* Registered Donors Markers */}
        {donors.map(d => (
          <Marker 
            key={d.id} 
            position={[d.lat, d.lng]} 
            icon={createDonorIcon(d.blood_group, d.status)}
          >
            <Popup>
              <div style={{ color: '#04050a', fontFamily: 'sans-serif', minWidth: '150px' }}>
                <div style={{ fontWeight: 800, fontSize: '13px', color: '#1a1f3c' }}>{d.name}</div>
                <div style={{ fontSize: '11px', marginTop: '4px' }}>
                  <strong>Blood Group:</strong> {d.blood_group}<br/>
                  <strong>Status:</strong> <span style={{ color: d.status === 'ACTIVE' ? '#00b887' : '#e67e22', fontWeight: 'bold' }}>{d.status}</span><br/>
                  <strong>Location:</strong> {d.address ? `${d.address}${d.city ? `, ${d.city}` : ''}` : d.city || 'GPS Sector Node'}<br/>
                  {d.location_source && <span style={{ fontSize: '10px', color: '#718096' }}>Source: {d.location_source}</span>}<br/>
                  <strong>Reliability:</strong> {((d.ai_score || 0.5) * 10).toFixed(1)}/10<br/>
                  <button 
                    onClick={() => flyToCoord(d.lat, d.lng)}
                    style={{ marginTop: '6px', width: '100%', padding: '4px 8px', fontSize: '11px', background: '#0f172a', color: '#00f2ad', border: '1px solid #00f2ad', borderRadius: '4px', cursor: 'pointer', fontWeight: 700 }}
                  >
                    Focus Donor
                  </button>
                </div>
              </div>
            </Popup>
          </Marker>
        ))}

        {/* Emergency Broadcast Request Markers */}
        {requests.map(req => {
          const reqLat = parseFloat(req.lat);
          const reqLng = parseFloat(req.lng);
          if (isNaN(reqLat) || isNaN(reqLng)) return null;

          return (
            <Marker 
              key={req.id} 
              position={[reqLat, reqLng]} 
              icon={emergencyIcon}
            >
              <Popup>
                <div style={{ color: '#04050a', fontFamily: 'sans-serif', minWidth: '170px' }}>
                  <strong style={{ color: '#ff1a3c', fontSize: '13px' }}>EMERGENCY BROADCAST</strong><br/>
                  <div style={{ fontSize: '11px', marginTop: '4px' }}>
                    <strong>Blood Group:</strong> {req.blood_group}<br/>
                    <strong>Units Needed:</strong> {req.units_needed || 1} Unit(s)<br/>
                    <strong>Facility:</strong> {req.hospital_name || 'Emergency Center'}<br/>
                    {req.patient_name && <div><strong>Patient:</strong> {req.patient_name}</div>}
                    {req.hospital_address && <div><strong>Address:</strong> {req.hospital_address}</div>}
                    <strong>Urgency:</strong> {req.urgency}<br/>
                    {req.fulfilled_stock_units > 0 && (
                      <div style={{ color: '#00b887', fontWeight: 'bold', marginTop: '2px' }}>
                        ✓ Stock Fulfilled: {req.fulfilled_stock_units} Units
                      </div>
                    )}
                    <button 
                      onClick={() => flyToCoord(reqLat, reqLng)}
                      style={{ marginTop: '6px', width: '100%', padding: '4px 8px', fontSize: '11px', background: '#ff1a3c', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 700 }}
                    >
                      Focus Alert
                    </button>
                  </div>
                </div>
              </Popup>
            </Marker>
          );
        })}
      </MapContainer>

      {/* Top Left HUD Telemetry Banner */}
      <div style={{ position: 'absolute', top: 12, left: 12, zIndex: 1000, pointerEvents: 'none', display: 'flex', gap: 8 }}>
        <div className="map-telemetry-banner">
          <div className="map-telemetry-title">
            GEO SYNC: ACTIVE // GOOGLE MAPS ENGINE ({GOOGLE_MAP_LAYERS[activeMapLayer].name.toUpperCase()})
          </div>
          <div className="map-telemetry-sub">
            HOSPITALS: {hospitals.length} | DONORS: {donors.length} | ALERTS: {requests.length}
          </div>
        </div>
      </div>

      {/* Top Right Map Action Controls & AutoFocus HUD */}
      <div style={{ position: 'absolute', top: 12, right: 12, zIndex: 1000, display: 'flex', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end', maxWidth: '85%' }}>
        {/* Google Maps Layer Switcher */}
        <div className="map-layer-switcher">
          {Object.values(GOOGLE_MAP_LAYERS).map(l => (
            <button
              key={l.id}
              onClick={() => setActiveMapLayer(l.id)}
              className={`map-layer-btn ${activeMapLayer === l.id ? 'active' : ''}`}
              title={`Switch to ${l.name}`}
            >
              {l.name.toUpperCase()}
            </button>
          ))}
        </div>

        {/* Autofocus Toggle HUD Button */}
        <button 
          onClick={handleToggleAutoFocus}
          className={`map-control-btn ${autoFocus ? 'active-autofocus' : 'inactive-autofocus'}`}
          title={autoFocus ? 'Auto-Focus is ACTIVE (Automatically centers on updates)' : 'Auto-Focus is PAUSED (Free exploration mode)'}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            background: autoFocus ? 'rgba(0, 242, 173, 0.15)' : 'rgba(245, 158, 11, 0.15)',
            border: `1px solid ${autoFocus ? '#00f2ad' : '#f59e0b'}`,
            color: autoFocus ? '#00f2ad' : '#f59e0b',
            boxShadow: autoFocus ? '0 0 12px rgba(0, 242, 173, 0.25)' : 'none'
          }}
        >
          <span style={{
            width: '7px',
            height: '7px',
            borderRadius: '50%',
            background: autoFocus ? '#00f2ad' : '#f59e0b',
            boxShadow: `0 0 6px ${autoFocus ? '#00f2ad' : '#f59e0b'}`,
            display: 'inline-block'
          }}></span>
          <span>AUTOFOCUS: {autoFocus ? 'ON' : 'OFF'}</span>
        </button>

        {/* Fit All Active Nodes */}
        <button 
          onClick={handleFocusAll}
          className="map-control-btn"
          title="Zoom to fit all active donors, hospitals, and emergency requests"
        >
          FIT ALL ({totalActiveNodes})
        </button>

        {/* Quick Hospitals Focus */}
        {hospitals.length > 0 && (
          <button 
            onClick={handleFocusHospitals}
            className="map-control-btn"
            title="Focus and frame registered hospitals"
          >
            HOSPITALS
          </button>
        )}

        {/* Quick Emergency Alert Focus */}
        {requests.length > 0 && (
          <button 
            onClick={handleFocusAlert}
            className="map-control-btn alert-pulse"
            style={{ borderColor: 'rgba(255, 26, 60, 0.6)', color: '#ff4d6d' }}
            title="Focus on active emergency alert"
          >
            FOCUS ALERT
          </button>
        )}

        {/* User / Operator Sector */}
        {userPos && (
          <button 
            onClick={() => flyToCoord(userPos[0], userPos[1])}
            className="map-control-btn"
            title="Recenter map on your operator location"
          >
            MY SECTOR
          </button>
        )}
      </div>
    </div>
  );
}
