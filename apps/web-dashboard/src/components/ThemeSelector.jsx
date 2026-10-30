import { useState, useEffect } from 'react';
import { motion } from 'framer-motion';

const THEMES = [
  {
    id: 'light',
    label: 'White',
    icon: (
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2v2" />
        <path d="M12 20v2" />
        <path d="m4.93 4.93 1.41 1.41" />
        <path d="m17.66 17.66 1.41 1.41" />
        <path d="M2 12h2" />
        <path d="M20 12h2" />
        <path d="m6.34 17.66-1.41 1.41" />
        <path d="m19.07 4.93-1.41 1.41" />
      </svg>
    ),
  },
  {
    id: 'cyber-dark',
    label: 'Cyber',
    icon: (
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
      </svg>
    ),
  },
  {
    id: 'slate',
    label: 'Slate',
    icon: (
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
        <rect width="18" height="18" x="3" y="3" rx="4" />
        <path d="M3 9h18" />
        <path d="M9 21V9" />
      </svg>
    ),
  }
];

export default function ThemeSelector() {
  const [theme, setTheme] = useState(() => {
    return localStorage.getItem('rp_theme') || 'light';
  });

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('rp_theme', theme);
  }, [theme]);

  return (
    <div className="theme-selector-container">
      <div className="theme-selector-label">
        <span>APPEARANCE</span>
        <span style={{ fontSize: '9px', opacity: 0.7, fontWeight: 700 }}>
          {theme === 'light' ? 'PREMIUM WHITE' : theme === 'cyber-dark' ? 'MIDNIGHT' : 'SLATE'}
        </span>
      </div>
      <div className="theme-segmented-track">
        {THEMES.map((opt) => {
          const isActive = theme === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              className={`theme-pill-btn ${isActive ? 'active' : ''}`}
              onClick={() => setTheme(opt.id)}
            >
              {isActive && (
                <motion.div
                  layoutId="activeThemePillIndicator"
                  className="theme-pill-active-bg"
                  transition={{ type: 'spring', stiffness: 500, damping: 35 }}
                />
              )}
              <span className="theme-pill-icon">{opt.icon}</span>
              <span className="theme-pill-text">{opt.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
