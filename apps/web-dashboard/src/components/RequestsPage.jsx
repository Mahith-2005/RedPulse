import { useState, useMemo } from 'react';
import { RequestList } from './RequestList.jsx';

const URGENCY_WEIGHTS = {
  CRITICAL: 4,
  HIGH: 3,
  MODERATE: 2,
  ROUTINE: 1,
  LOW: 1,
};

export default function RequestsPage({ requests = [], onTrigger }) {
  const [filter, setFilter] = useState('ALL');
  const [sortBy, setSortBy] = useState('DATE_DESC');
  const [searchQuery, setSearchQuery] = useState('');

  const safeRequests = Array.isArray(requests) ? requests : [];

  // Filter and Sort requests
  const processedRequests = useMemo(() => {
    let result = safeRequests;

    // 1. Status Filter
    if (filter !== 'ALL') {
      result = result.filter(r => r.status === filter);
    }

    // 2. Search Query Filter
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      result = result.filter(r => {
        const hospitalName = (r.hospital_name || '').toLowerCase();
        const patientName = (r.patient_name || '').toLowerCase();
        const bloodGroup = (r.blood_group || '').toLowerCase();
        const address = (r.hospital_address || '').toLowerCase();
        const id = (r.id || '').toLowerCase();
        return hospitalName.includes(q) || patientName.includes(q) || bloodGroup.includes(q) || address.includes(q) || id.includes(q);
      });
    }

    // 3. Sorting
    return [...result].sort((a, b) => {
      switch (sortBy) {
        case 'DATE_DESC':
          return new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime();
        case 'DATE_ASC':
          return new Date(a.created_at || 0).getTime() - new Date(b.created_at || 0).getTime();
        case 'URGENCY_DESC': {
          const wA = URGENCY_WEIGHTS[a.urgency?.toUpperCase()] || 0;
          const wB = URGENCY_WEIGHTS[b.urgency?.toUpperCase()] || 0;
          if (wB !== wA) return wB - wA;
          return new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime();
        }
        case 'UNITS_DESC': {
          const uA = Number(a.units_needed || a.unitsNeeded || 1);
          const uB = Number(b.units_needed || b.unitsNeeded || 1);
          return uB - uA;
        }
        case 'UNITS_ASC': {
          const uA = Number(a.units_needed || a.unitsNeeded || 1);
          const uB = Number(b.units_needed || b.unitsNeeded || 1);
          return uA - uB;
        }
        case 'HOSPITAL_ASC':
          return (a.hospital_name || '').localeCompare(b.hospital_name || '');
        case 'BLOOD_GROUP_ASC':
          return (a.blood_group || '').localeCompare(b.blood_group || '');
        default:
          return 0;
      }
    });
  }, [safeRequests, filter, searchQuery, sortBy]);

  // Tab counts
  const tabCounts = useMemo(() => {
    const counts = { ALL: safeRequests.length };
    safeRequests.forEach(r => {
      counts[r.status] = (counts[r.status] || 0) + 1;
    });
    return counts;
  }, [safeRequests]);

  const TABS = ['ALL', 'PENDING', 'MATCHING', 'MATCHED', 'FULFILLED', 'CANCELLED'];

  return (
    <>
      <header className="topbar">
        <div>
          <h2 className="topbar-title">Emergency Logs & Broadcast History</h2>
          <p className="topbar-subtitle">
            Real-time audit trail and dispatched emergency requests across all hospital sectors
          </p>
        </div>
        <button className="emergency-btn secondary" onClick={onTrigger}>
          New Broadcast
        </button>
      </header>

      {/* Control Bar: Tabs, Search & Sort */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginBottom: 16 }}>
        {/* Row 1: Status Filter Tabs */}
        <div className="tabs glass" style={{ padding: 6, borderRadius: 12, display: 'flex', gap: 4, width: '100%', overflowX: 'auto', flexWrap: 'wrap' }}>
          {TABS.map(s => {
            const count = tabCounts[s] || 0;
            const isActive = filter === s;
            return (
              <button 
                key={s} 
                className={`tab ${isActive ? 'active' : ''}`} 
                onClick={() => setFilter(s)}
                style={{
                  padding: '8px 16px',
                  borderRadius: '8px',
                  border: 'none',
                  background: isActive ? 'var(--blue)' : 'transparent',
                  color: isActive ? '#fff' : 'var(--text-secondary)',
                  fontWeight: 800,
                  fontSize: '11px',
                  cursor: 'pointer',
                  transition: 'all 0.2s',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  whiteSpace: 'nowrap',
                }}
              >
                <span>{s}</span>
                <span style={{
                  fontSize: '10px',
                  padding: '2px 7px',
                  borderRadius: '10px',
                  background: isActive ? 'rgba(255,255,255,0.28)' : 'var(--bg-elevated)',
                  color: isActive ? '#fff' : 'var(--text-primary)',
                  border: isActive ? 'none' : '1px solid var(--glass-border)',
                  fontWeight: 900,
                }}>
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Row 2: Search Input + Sort Dropdown */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          {/* Search box with zero-overlap flex container */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              background: 'var(--bg-surface)',
              border: '1px solid var(--glass-border)',
              borderRadius: '10px',
              padding: '0 14px',
              gap: '10px',
              flex: '1 1 280px',
              maxWidth: '460px',
              boxSizing: 'border-box',
            }}
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="var(--text-muted)"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              style={{ flexShrink: 0, pointerEvents: 'none' }}
            >
              <circle cx="11" cy="11" r="8" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
            <input
              type="text"
              placeholder="Filter by hospital, patient, blood group, or address..."
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              style={{
                flex: 1,
                background: 'transparent',
                border: 'none',
                outline: 'none',
                color: 'var(--text-primary)',
                padding: '11px 0',
                fontSize: '13px',
                fontFamily: 'inherit',
                width: '100%',
              }}
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: 'var(--text-muted)',
                  cursor: 'pointer',
                  fontSize: '16px',
                  fontWeight: 'bold',
                  padding: '0 4px',
                  lineHeight: 1,
                }}
                title="Clear search"
              >
                ×
              </button>
            )}
          </div>

          {/* Sort Controls */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: 11, fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em', whiteSpace: 'nowrap' }}>
              Sort by:
            </span>
            <select
              value={sortBy}
              onChange={e => setSortBy(e.target.value)}
              className="form-input form-select"
              style={{
                padding: '8px 12px',
                fontSize: 12,
                borderRadius: 10,
                fontWeight: 700,
                cursor: 'pointer',
                minWidth: 190,
                background: 'var(--bg-surface)',
                color: 'var(--text-primary)',
                border: '1px solid var(--glass-border)',
              }}
            >
              <option value="DATE_DESC">Date: Newest First</option>
              <option value="DATE_ASC">Date: Oldest First</option>
              <option value="URGENCY_DESC">Urgency: Critical First</option>
              <option value="UNITS_DESC">Units: Highest Needed</option>
              <option value="UNITS_ASC">Units: Lowest Needed</option>
              <option value="HOSPITAL_ASC">Hospital: A to Z</option>
              <option value="BLOOD_GROUP_ASC">Blood Group: A to Z</option>
            </select>
          </div>
        </div>

        {/* Results summary counter */}
        <div style={{ fontSize: 11, color: 'var(--text-muted)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0 4px' }}>
          <span>
            Showing <strong style={{ color: 'var(--text-primary)' }}>{processedRequests.length}</strong> of {safeRequests.length} logs
            {searchQuery && ` (filtered for "${searchQuery}")`}
          </span>
          {processedRequests.length !== safeRequests.length && (
            <button
              type="button"
              onClick={() => { setFilter('ALL'); setSearchQuery(''); }}
              style={{ background: 'transparent', border: 'none', color: 'var(--blue)', fontSize: 11, fontWeight: 700, cursor: 'pointer', textDecoration: 'underline' }}
            >
              Reset Filters
            </button>
          )}
        </div>
      </div>

      <div className="card glass">
        <RequestList requests={processedRequests} />
      </div>
    </>
  );
}
