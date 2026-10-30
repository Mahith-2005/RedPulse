import { motion } from 'framer-motion';
import ThemeSelector from './ThemeSelector.jsx';

// Clean, enterprise vector SVG icons (zero emojis)
const NavIcons = {
  admin: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
      <polyline points="9 12 11 14 15 10" />
    </svg>
  ),
  hospital: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 21h18M5 21V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16" />
      <path d="M10 9h4M12 7v4" />
    </svg>
  ),
  donor: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z" />
    </svg>
  ),
  dashboard: (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" />
      <rect x="14" y="14" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" />
    </svg>
  ),
  approvals: (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 11l3 3L22 4" /><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
    </svg>
  ),
  requests: (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" /><path d="M13.73 21a2 2 0 0 1-3.46 0" />
    </svg>
  ),
  donors: (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" />
      <path d="M23 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" />
    </svg>
  ),
  stock: (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <ellipse cx="12" cy="5" rx="9" ry="3" />
      <path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3" />
      <path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5" />
    </svg>
  ),
  predict: (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="23 6 13.5 15.5 8.5 10.5 1 18" /><polyline points="17 6 23 6 23 12" />
    </svg>
  ),
  donor_portal: (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="12" cy="7" r="4" />
    </svg>
  )
};

export default function Sidebar({
  page,
  setPage,
  connected,
  user,
  activeRole,
  pendingCount = 0,
  onLogout
}) {
  // Navigation tabs tailored specifically to the authenticated permanent role
  const getNavItems = () => {
    if (activeRole === 'DONOR') {
      return [
        { id: 'donor_portal', label: 'Volunteer Hub', icon: NavIcons.donor_portal },
        { id: 'requests', label: 'Emergency Alerts', icon: NavIcons.requests },
        { id: 'stock', label: 'Blood Banks & Stock', icon: NavIcons.stock },
      ];
    }

    if (activeRole === 'HOSPITAL') {
      return [
        { id: 'dashboard', label: 'Facility Overview', icon: NavIcons.dashboard },
        { id: 'requests', label: 'Emergency Broadcasts', icon: NavIcons.requests },
        { id: 'stock', label: 'Manage Blood Stock', icon: NavIcons.stock },
        { id: 'donors', label: 'Responders in Sector', icon: NavIcons.donors },
        { id: 'predict', label: 'Demand Forecasting', icon: NavIcons.predict },
      ];
    }

    // Default: ADMINISTRATOR (Full Command Oversight)
    return [
      { id: 'dashboard', label: 'Master Command', icon: NavIcons.dashboard },
      { id: 'approvals', label: 'Approvals Queue', icon: NavIcons.approvals, badge: pendingCount },
      { id: 'requests', label: 'Emergency Logs', icon: NavIcons.requests },
      { id: 'donors', label: 'Verified Donors', icon: NavIcons.donors },
      { id: 'stock', label: 'Hospital Stock Matrix', icon: NavIcons.stock },
      { id: 'predict', label: 'Demand Forecasting', icon: NavIcons.predict },
    ];
  };

  const navItems = getNavItems();

  const roleMeta = {
    ADMIN: { label: 'System Administrator', icon: NavIcons.admin, color: 'var(--blue)' },
    HOSPITAL: { label: 'Hospital Medical Staff', icon: NavIcons.hospital, color: 'var(--green)' },
    DONOR: { label: 'Verified Volunteer Donor', icon: NavIcons.donor, color: 'var(--red)' },
  }[activeRole] || { label: 'Authorized User', icon: NavIcons.admin, color: 'var(--blue)' };

  return (
    <aside className="sidebar">
      <div className="sidebar-logo">
        <h1>Red<span>Pulse</span></h1>
      </div>

      {/* Permanent Session Role Badge (Individual Lock) */}
      <div style={{ padding: '0 16px 12px 16px' }}>
        <div style={{
          background: 'var(--bg-elevated)',
          border: '1px solid var(--glass-border)',
          borderRadius: 10,
          padding: '10px 12px',
          display: 'flex',
          alignItems: 'center',
          gap: 10,
        }}>
          <div style={{
            width: 32,
            height: 32,
            borderRadius: 8,
            background: 'var(--bg-surface)',
            border: '1px solid var(--glass-border)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: roleMeta.color,
            flexShrink: 0,
          }}>
            {roleMeta.icon}
          </div>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ fontSize: 9, fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
              Authenticated Access
            </div>
            <div style={{ fontSize: 11.5, fontWeight: 800, color: 'var(--text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {roleMeta.label}
            </div>
          </div>
        </div>
      </div>
      
      <nav className="sidebar-nav">
        <div className="nav-section-label">
          {activeRole === 'ADMIN' ? 'Administrator Center' : activeRole === 'HOSPITAL' ? 'Hospital Terminal' : 'Volunteer Portal'}
        </div>
        {navItems.map(item => (
          <button 
            key={item.id} 
            className={`nav-item ${page === item.id ? 'active' : ''}`} 
            onClick={() => setPage(item.id)}
            style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}
          >
            <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span style={{ display: 'flex', alignItems: 'center', color: page === item.id ? 'var(--red)' : 'var(--text-muted)' }}>
                {item.icon}
              </span>
              <span>{item.label}</span>
            </span>
            {item.badge !== undefined && item.badge > 0 && (
              <span style={{
                background: 'var(--amber)',
                color: '#000',
                padding: '2px 7px',
                borderRadius: '10px',
                fontSize: '10px',
                fontWeight: 900,
                boxShadow: '0 0 10px rgba(255, 184, 0, 0.4)',
              }}>
                {item.badge}
              </span>
            )}
          </button>
        ))}
      </nav>

      <ThemeSelector />

      <div className="sidebar-footer">
        <div className="card glass spotlight-card sidebar-profile">
          <div className="profile-label">
            {activeRole === 'ADMIN' ? 'SYSTEM ADMIN' : activeRole === 'HOSPITAL' ? 'SECTOR HOSPITAL' : 'VOLUNTEER DONOR'}
          </div>
          <div className="profile-name">{user?.name || (activeRole === 'ADMIN' ? 'Medical Director' : 'Authorized Node')}</div>
          <button className="logout-btn" onClick={onLogout}>
             SECURE DISCONNECT
          </button>
        </div>

        <div className="connection-status">
          <motion.div 
            className={`status-dot ${connected ? 'status-online' : 'status-offline'}`} 
            animate={connected ? { opacity: [1, 0.4, 1] } : {}}
            transition={{ repeat: Infinity, duration: 2 }}
          />
          <span className={`status-text ${connected ? 'animate-sync-pulse' : ''}`}>
            {connected ? 'SYSTEM LINK ACTIVE' : 'NO CONNECTION'}
          </span>
        </div>
      </div>
    </aside>
  );
}

