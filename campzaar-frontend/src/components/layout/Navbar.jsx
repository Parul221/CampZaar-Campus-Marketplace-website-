import React, { useState, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { Search, MessageCircle, Sun, Moon, Plus, Menu, X, LogOut } from 'lucide-react';
import { useTheme } from '../../hooks/useTheme';
import { useAuth } from '../../hooks/useAuth';
import './Navbar.css';

export default function Navbar() {
  const navigate = useNavigate();
  const location = useLocation();
  const { theme, toggleTheme } = useTheme();
  const { user, logout } = useAuth();
  const [scrolled, setScrolled] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 20);
    window.addEventListener('scroll', onScroll);
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const navItems = [
    { label: 'Home', path: '/' },
    { label: 'Feed', path: '/feed' },
    { label: 'Rentals', path: '/rentals' },
    { label: 'Startups', path: '/startups' },
  ];

  const initials = user?.full_name?.split(' ').map(w => w[0]).join('').slice(0,2).toUpperCase() || '';

  return (
    <>
      <nav className={`navbar ${scrolled ? 'scrolled' : ''}`}>
        <div className="nav-inner">
          <button className="nav-logo" onClick={() => navigate('/')}>
            <div className="logo-icon"><span>C</span></div>
            <span className="logo-text">CampZaar</span>
          </button>

          <div className="nav-links">
            {navItems.map(item => (
              <button
                key={item.label}
                className={`nav-link ${location.pathname === item.path ? 'active' : ''}`}
                onClick={() => navigate(item.path)}
              >{item.label}</button>
            ))}
          </div>

          <div className="nav-actions">
            <button className="nav-icon-btn" onClick={() => navigate('/feed')}><Search size={18} /></button>
            {user && (
              <button className="nav-icon-btn" onClick={() => navigate('/chat')}>
                <MessageCircle size={18} />
              </button>
            )}
            <button className="nav-icon-btn theme-btn" onClick={toggleTheme}>
              {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
            </button>
            {user ? (
              <>
                <button className="btn-sell" onClick={() => navigate('/add-listing')}>
                  <Plus size={16} /><span>Sell</span>
                </button>
                <button className="avatar-btn" onClick={() => navigate('/profile')} title={user.full_name}>
                  {initials}
                </button>
                <button className="nav-icon-btn" onClick={() => { logout(); navigate('/'); }} aria-label="Sign out" title="Sign out">
                  <LogOut size={17} />
                </button>
              </>
            ) : (
              <button className="btn-sell" onClick={() => navigate('/auth')}>
                Sign In
              </button>
            )}
            <button className="mobile-menu-btn" onClick={() => setMobileOpen(!mobileOpen)}>
              {mobileOpen ? <X size={22} /> : <Menu size={22} />}
            </button>
          </div>
        </div>

        {mobileOpen && (
          <div className="mobile-menu">
            {navItems.map(item => (
              <button key={item.path} className="mobile-nav-link"
                onClick={() => { navigate(item.path); setMobileOpen(false); }}
              >{item.label}</button>
            ))}
            {user
              ? <>
                  <button className="mobile-nav-link" onClick={() => { navigate('/add-listing'); setMobileOpen(false); }}>+ Add Listing</button>
                  <button className="mobile-nav-link" onClick={() => { logout(); navigate('/'); setMobileOpen(false); }}>Sign out</button>
                </>
              : <button className="mobile-nav-link" onClick={() => { navigate('/auth'); setMobileOpen(false); }}>Sign In</button>
            }
          </div>
        )}
      </nav>

      <div className="bottom-nav">
        {[
          { icon: '🏠', label: 'Home', path: '/' },
          { icon: '🔍', label: 'Feed', path: '/feed' },
          { icon: '➕', label: 'Sell', path: user ? '/add-listing' : '/auth', special: true },
          { icon: '💬', label: 'Chat', path: user ? '/chat' : '/auth' },
          { icon: '👤', label: user ? 'Profile' : 'Login', path: user ? '/profile' : '/auth' },
        ].map(item => (
          <button
            key={item.label}
            className={`bottom-nav-item ${item.special ? 'special' : ''} ${location.pathname === item.path ? 'active' : ''}`}
            onClick={() => navigate(item.path)}
          >
            <span className="bottom-nav-icon">{item.icon}</span>
            <span className="bottom-nav-label">{item.label}</span>
          </button>
        ))}
      </div>
    </>
  );
}
