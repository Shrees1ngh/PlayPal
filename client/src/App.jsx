import React, { useState, useEffect } from 'react';
import HostScreen from './pages/HostScreen';
import ControllerScreen from './pages/ControllerScreen';
import { Monitor, Smartphone, Sparkles, Gamepad2, ArrowRight } from 'lucide-react';

export default function App() {
  const [route, setRoute] = useState(() => {
    const path = window.location.pathname;
    const params = new URLSearchParams(window.location.search);
    if (path.includes('controller')) return 'controller';
    if (path.includes('host') || path.includes('display') || params.get('display') !== null) return 'host';
    // If room query param exists without host/display, auto-route to controller
    if (params.get('room')) return 'controller';
    return 'landing';
  });

  useEffect(() => {
    const handlePopState = () => {
      const path = window.location.pathname;
      const params = new URLSearchParams(window.location.search);
      if (path.includes('controller')) setRoute('controller');
      else if (path.includes('host') || path.includes('display') || params.get('display') !== null) setRoute('host');
      else setRoute('landing');
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const navigateTo = (newRoute) => {
    window.history.pushState({}, '', `/${newRoute === 'landing' ? '' : newRoute}`);
    setRoute(newRoute);
  };

  if (route === 'host') {
    return <HostScreen />;
  }

  if (route === 'controller') {
    return <ControllerScreen />;
  }

  // Modern Landing Page
  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '24px' }}>
      <div style={{ maxWidth: 840, width: '100%', textAlign: 'center' }}>
        {/* Logo & Headline */}
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 12, padding: '8px 20px', borderRadius: 30, background: 'rgba(0, 240, 255, 0.08)', border: '1px solid rgba(0, 240, 255, 0.25)', marginBottom: 24 }}>
          <Sparkles size={16} color="var(--neon-cyan)" />
          <span className="mono" style={{ fontSize: '0.85rem', color: 'var(--neon-cyan)', fontWeight: 700 }}>
            NEXT-GEN AIRCONSOLE ALTERNATIVE
          </span>
        </div>

        <h1 style={{ fontSize: 'clamp(2.8rem, 6vw, 4.5rem)', fontWeight: 900, letterSpacing: -1, marginBottom: 16, lineHeight: 1.1 }}>
          Play Together with <span className="text-gradient">PlayPal</span>
        </h1>

        <p style={{ fontSize: 'clamp(1.1rem, 2vw, 1.35rem)', color: 'var(--text-muted)', maxWidth: 640, margin: '0 auto 48px', lineHeight: 1.6 }}>
          Transform your laptop or TV into the central game console, and turn any friend's smartphone into a real-time game controller. No apps to install.
        </p>

        {/* Choice Cards */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 24, textAlign: 'left' }}>
          {/* Option 1: Host Display */}
          <div
            className="glass-panel"
            onClick={() => navigateTo('host')}
            style={{
              padding: 32,
              cursor: 'pointer',
              transition: 'all 0.25s cubic-bezier(0.16, 1, 0.3, 1)',
              border: '1px solid rgba(0, 240, 255, 0.3)',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
            }}
            onMouseEnter={(e) => (e.currentTarget.style.transform = 'translateY(-6px)')}
            onMouseLeave={(e) => (e.currentTarget.style.transform = 'translateY(0)')}
          >
            <div>
              <div
                style={{
                  width: 56,
                  height: 56,
                  borderRadius: 16,
                  background: 'rgba(0, 240, 255, 0.15)',
                  border: '1px solid var(--neon-cyan)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  marginBottom: 20,
                  boxShadow: '0 0 20px rgba(0, 240, 255, 0.3)',
                }}
              >
                <Monitor size={28} color="var(--neon-cyan)" />
              </div>
              <h3 style={{ fontSize: '1.6rem', fontWeight: 800, marginBottom: 8 }}>Host Screen</h3>
              <p style={{ color: 'var(--text-muted)', fontSize: '0.95rem', lineHeight: 1.5, marginBottom: 24 }}>
                Open this on your laptop or TV. Shows the game lobby, QR code, graphics, audio and scoreboard.
              </p>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--neon-cyan)', fontWeight: 800, fontSize: '1rem' }}>
              Launch Host Display <ArrowRight size={18} />
            </div>
          </div>

          {/* Option 2: Mobile Controller */}
          <div
            className="glass-panel"
            onClick={() => navigateTo('controller')}
            style={{
              padding: 32,
              cursor: 'pointer',
              transition: 'all 0.25s cubic-bezier(0.16, 1, 0.3, 1)',
              border: '1px solid rgba(255, 0, 127, 0.3)',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
            }}
            onMouseEnter={(e) => (e.currentTarget.style.transform = 'translateY(-6px)')}
            onMouseLeave={(e) => (e.currentTarget.style.transform = 'translateY(0)')}
          >
            <div>
              <div
                style={{
                  width: 56,
                  height: 56,
                  borderRadius: 16,
                  background: 'rgba(255, 0, 127, 0.15)',
                  border: '1px solid var(--neon-pink)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  marginBottom: 20,
                  boxShadow: '0 0 20px rgba(255, 0, 127, 0.3)',
                }}
              >
                <Smartphone size={28} color="var(--neon-pink)" />
              </div>
              <h3 style={{ fontSize: '1.6rem', fontWeight: 800, marginBottom: 8 }}>Join as Controller</h3>
              <p style={{ color: 'var(--text-muted)', fontSize: '0.95rem', lineHeight: 1.5, marginBottom: 24 }}>
                Open this on your phone or in a test tab. Enter room code to turn your device into a gamepad.
              </p>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--neon-pink)', fontWeight: 800, fontSize: '1rem' }}>
              Open Mobile Controller <ArrowRight size={18} />
            </div>
          </div>
        </div>

        {/* Mini Technical Architecture Banner */}
        <div
          style={{
            marginTop: 48,
            padding: '16px 24px',
            borderRadius: 16,
            background: 'rgba(255, 255, 255, 0.03)',
            border: '1px solid rgba(255, 255, 255, 0.06)',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 16,
            fontSize: '0.85rem',
            color: 'var(--text-muted)',
          }}
        >
          <span>⚡ WebSocket Low Latency</span>
          <span>•</span>
          <span>📡 Auto LAN Discovery</span>
          <span>•</span>
          <span>📱 Touch Haptics & WakeLock</span>
        </div>
      </div>
    </div>
  );
}
