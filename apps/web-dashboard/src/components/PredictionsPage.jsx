import { useState, useEffect } from 'react';
import { motion } from 'framer-motion';

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function generateFallbackPredictions() {
  const today = new Date().getDay();
  return Array.from({ length: 7 }, (_, i) => {
    const dayIdx = (today + i) % 7;
    const isWeekend = dayIdx === 0 || dayIdx === 6;
    const base = isWeekend ? 8 : 5;
    const reqs = {
      'O+': base + Math.floor(Math.random() * 6),
      'A+': base + Math.floor(Math.random() * 4) - 1,
      'B+': base + Math.floor(Math.random() * 4),
      'O-': Math.max(1, Math.floor(Math.random() * 4)),
      'A-': Math.max(1, Math.floor(Math.random() * 3)),
      'B-': Math.max(1, Math.floor(Math.random() * 3)),
      'AB+': Math.max(1, Math.floor(Math.random() * 3)),
      'AB-': Math.max(0, Math.floor(Math.random() * 2)),
    };
    const alertGroups = Object.entries(reqs).filter(([_, c]) => c > 8).map(([bg]) => bg);
    return {
      day_name: DAYS[dayIdx],
      predicted_requests: reqs,
      alert_groups: alertGroups,
    };
  });
}

export default function PredictionsPage({ user }) {
  const [predictions, setPredictions] = useState(() => generateFallbackPredictions());
  const [isLive, setIsLive] = useState(false);

  useEffect(() => {
    const hospitalId = user?.id || '10000000-0000-0000-0000-000000000001';

    const fetchPredictions = async () => {
      try {
        const res = await fetch('http://localhost:8000/predict/demand', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ hospital_id: hospitalId, days_ahead: 7 }),
        });
        if (res.ok) {
          const d = await res.json();
          if (d && Array.isArray(d.predictions) && d.predictions.length > 0) {
            setPredictions(d.predictions);
            setIsLive(true);
            return;
          }
        }
      } catch (err) {
        // Fallback already in state
      }
    };

    fetchPredictions();
    const interval = setInterval(fetchPredictions, 15000);
    return () => clearInterval(interval);
  }, [user]);

  return (
    <>
      <header className="topbar">
        <div>
          <h2 className="topbar-title">Forecasting Engine</h2>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <p className="topbar-subtitle">Predictive analytics for sector blood demand (7-day outlook)</p>
            <div style={{ padding: '2px 8px', background: 'rgba(52,152,219,0.1)', border: '1px solid rgba(52,152,219,0.3)', borderRadius: 4, fontSize: 9, color: 'var(--blue)', fontFamily: 'monospace' }}>
              LAST COMPUTE CYCLE: {new Date().toLocaleTimeString()}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '2px 8px', background: isLive ? 'rgba(0,255,157,0.1)' : 'rgba(255,184,0,0.1)', border: `1px solid ${isLive ? 'rgba(0,255,157,0.3)' : 'rgba(255,184,0,0.3)'}`, borderRadius: 4, fontSize: 9, color: isLive ? 'var(--green)' : 'var(--amber)', fontFamily: 'monospace' }}>
              <div style={{ width: 6, height: 6, borderRadius: 3, background: isLive ? 'var(--green)' : 'var(--amber)', boxShadow: `0 0 10px ${isLive ? 'var(--green)' : 'var(--amber)'}` }}></div>
              TELEMETRY: {isLive ? 'LIVE FASTAPI' : 'LOCAL AI SIMULATOR'}
            </div>
          </div>
        </div>
        <div style={{ background: 'rgba(255,184,0,0.1)', border: '1px solid var(--amber)', color: 'var(--amber)', padding: '8px 16px', borderRadius: '100px', fontSize: 11, fontWeight: 800 }}>
          PREDICTIVE MATRIX
        </div>
      </header>

      <div className="card glass">
        {!predictions || !Array.isArray(predictions) ? (
          <div style={{ padding: 40, textAlign: 'center', color: 'var(--text-muted)' }}>
            <div>Initializing Forecasting Intelligence...</div>
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: 12 }}>
            {predictions.map((p, i) => {
              const reqMap = p.predicted_requests || {};
              const hasAlert = Array.isArray(p.alert_groups) && p.alert_groups.length > 0;

              return (
                <motion.div
                  key={i}
                  className="glass"
                  style={{
                    padding: 16,
                    borderRadius: 12,
                    textAlign: 'center',
                    background: 'var(--bg-card)',
                    borderTop: hasAlert ? '2px solid var(--red)' : '1px solid var(--glass-border)'
                  }}
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ delay: i * 0.05 }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 800, textTransform: 'uppercase' }}>
                      {p.day_name || DAYS[i % 7]}
                    </div>
                    {hasAlert && (
                      <div style={{ fontSize: 8, padding: '2px 4px', background: 'rgba(255,26,60,0.2)', border: '1px solid var(--red)', borderRadius: 2, color: 'var(--red)', fontWeight: 900 }}>
                        HOT ZONE
                      </div>
                    )}
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {Object.entries(reqMap).slice(0, 4).map(([bg, c]) => (
                      <div key={bg} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                        <span className="font-mono" style={{ color: 'var(--text-secondary)' }}>{bg}</span>
                        <span style={{ color: Number(c) > 8 ? 'var(--red)' : 'var(--text-primary)', fontWeight: 800 }}>{c}</span>
                      </div>
                    ))}
                  </div>
                </motion.div>
              );
            })}
          </div>
        )}
      </div>
    </>
  );
}

