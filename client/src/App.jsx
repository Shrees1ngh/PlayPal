import React, { useState, useEffect } from 'react';
import HostScreen from './pages/HostScreen';
import ControllerScreen from './pages/ControllerScreen';
import { GAMES } from './games/registry';
import {
  Monitor,
  Smartphone,
  Sparkles,
  Gamepad2,
  ArrowRight,
  Play,
  Zap,
  Shield,
  Trophy,
  Users,
  Wifi,
  ChevronRight,
  Check,
  X,
  Megaphone,
  Compass,
  Eye,
  Volume2,
} from 'lucide-react';

export default function App() {
  const [route, setRoute] = useState(() => {
    const path = window.location.pathname;
    const params = new URLSearchParams(window.location.search);
    if (path.includes('controller')) return 'controller';
    if (path.includes('host') || path.includes('display') || params.get('display') !== null) return 'host';
    if (params.get('room')) return 'controller';
    return 'landing';
  });

  const [inputCode, setInputCode] = useState('');
  const [joinModalOpen, setJoinModalOpen] = useState(false);
  const [activeTab, setActiveTab] = useState('join'); // 'join' | 'host'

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

  const navigateTo = (newRoute, query = '') => {
    const targetUrl = `/${newRoute === 'landing' ? '' : newRoute}${query ? (query.startsWith('?') ? query : `?${query}`) : ''}`;
    window.history.pushState({}, '', targetUrl);
    setRoute(newRoute);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleJoinWithCode = (e) => {
    e?.preventDefault();
    const clean = inputCode.trim().toUpperCase();
    if (!clean) return;
    navigateTo('controller', `room=${clean}`);
  };

  if (route === 'host') {
    return <HostScreen />;
  }

  if (route === 'controller') {
    return <ControllerScreen />;
  }

  // Modern High-Energy Party Gaming Landing Page
  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', position: 'relative', overflowX: 'hidden' }}>
      {/* Dynamic Ambient Background Lights */}
      <div className="ambient-glow-cyan" style={{ top: -120, left: -120 }} />
      <div className="ambient-glow-pink" style={{ top: 300, right: -150 }} />
      <div className="ambient-glow-cyan" style={{ bottom: 200, left: '20%' }} />

      {/* 1. STICKY TOP NAVIGATION BAR */}
      <header className="landing-nav">
        <div className="landing-nav-inner">
          {/* Logo & Brand */}
          <div
            onClick={() => navigateTo('landing')}
            style={{ display: 'flex', alignItems: 'center', gap: 12, cursor: 'pointer', userSelect: 'none' }}
          >
            <div
              style={{
                width: 44,
                height: 44,
                borderRadius: 14,
                background: 'linear-gradient(135deg, #00F0FF 0%, #FF007F 100%)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                boxShadow: '0 0 20px rgba(0, 240, 255, 0.45)',
              }}
            >
              <Gamepad2 size={24} color="#030816" strokeWidth={2.4} />
            </div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span style={{ fontSize: '1.45rem', fontWeight: 900, letterSpacing: -0.5 }}>Play</span>
                <span className="text-gradient" style={{ fontSize: '1.45rem', fontWeight: 900, letterSpacing: -0.5 }}>Pal</span>
                <span
                  style={{
                    fontSize: '0.65rem',
                    fontWeight: 800,
                    color: '#00FF88',
                    background: 'rgba(0, 255, 136, 0.12)',
                    border: '1px solid rgba(0, 255, 136, 0.3)',
                    padding: '2px 6px',
                    borderRadius: 6,
                    marginLeft: 2,
                  }}
                >
                  LIVE
                </span>
              </div>
            </div>
          </div>

          {/* Desktop Nav Links */}
          <nav style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <a href="#games" className="nav-link-btn" style={{ textDecoration: 'none' }}>
              <Gamepad2 size={16} /> Games
            </a>
            <a href="#how-it-works" className="nav-link-btn" style={{ textDecoration: 'none' }}>
              <Sparkles size={16} /> How It Works
            </a>
            <a href="#features" className="nav-link-btn" style={{ textDecoration: 'none' }}>
              <Zap size={16} /> Tech Specs
            </a>
          </nav>

          {/* Action CTAs */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <button
              onClick={() => setJoinModalOpen(true)}
              className="arcade-btn-secondary"
              style={{
                padding: '10px 18px',
                borderRadius: 12,
                fontSize: '0.9rem',
                fontWeight: 700,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
              }}
            >
              <Smartphone size={16} color="var(--neon-pink)" />
              <span>Join Game</span>
            </button>

            <button
              onClick={() => navigateTo('host')}
              className="arcade-btn"
              style={{
                padding: '10px 20px',
                borderRadius: 12,
                fontSize: '0.92rem',
                fontWeight: 800,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
              }}
            >
              <Monitor size={17} />
              <span>Launch TV Console</span>
            </button>
          </div>
        </div>
      </header>

      {/* 2. HERO SECTION */}
      <section style={{ padding: '60px 24px 80px', position: 'relative', zIndex: 10, textAlign: 'center' }}>
        <div style={{ maxWidth: 960, margin: '0 auto' }}>
          {/* Badge */}
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 10,
              padding: '8px 22px',
              borderRadius: 30,
              background: 'rgba(0, 240, 255, 0.08)',
              border: '1px solid rgba(0, 240, 255, 0.3)',
              boxShadow: '0 0 25px rgba(0, 240, 255, 0.15)',
              marginBottom: 28,
            }}
          >
            <Sparkles size={16} color="var(--neon-cyan)" />
            <span className="mono" style={{ fontSize: '0.85rem', color: 'var(--neon-cyan)', fontWeight: 800 }}>
              NEXT-GEN AIRCONSOLE ALTERNATIVE • ZERO APP DOWNLOADS
            </span>
          </div>

          {/* Headline */}
          <h1
            style={{
              fontSize: 'clamp(2.8rem, 6.5vw, 5rem)',
              fontWeight: 900,
              letterSpacing: -1.5,
              lineHeight: 1.08,
              marginBottom: 22,
            }}
          >
            Your TV is the Console.
            <br />
            Your Phones are the <span className="text-gradient">Gamepads.</span>
          </h1>

          {/* Subtitle */}
          <p
            style={{
              fontSize: 'clamp(1.1rem, 2.2vw, 1.35rem)',
              color: '#94a3b8',
              maxWidth: 720,
              margin: '0 auto 44px',
              lineHeight: 1.6,
            }}
          >
            Instant multiplayer party games right in your web browser. Open PlayPal on your TV or laptop,
            have friends scan the QR code with their smartphones, and play in seconds.
          </p>

          {/* Interactive Dual Command Center */}
          <div style={{ maxWidth: 620, margin: '0 auto 60px' }}>
            <div className="hero-join-widget">
              {/* Tabs */}
              <div
                style={{
                  display: 'flex',
                  borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
                  background: 'rgba(0, 0, 0, 0.3)',
                }}
              >
                <button
                  onClick={() => setActiveTab('join')}
                  style={{
                    flex: 1,
                    padding: '16px 20px',
                    background: activeTab === 'join' ? 'rgba(255, 255, 255, 0.06)' : 'transparent',
                    border: 'none',
                    borderBottom: activeTab === 'join' ? '3px solid var(--neon-cyan)' : '3px solid transparent',
                    color: activeTab === 'join' ? '#fff' : '#8b9bb4',
                    fontWeight: 800,
                    fontSize: '1rem',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 8,
                    transition: 'all 0.2s ease',
                  }}
                >
                  <Smartphone size={18} color={activeTab === 'join' ? 'var(--neon-cyan)' : '#8b9bb4'} />
                  <span>Join with Room Code</span>
                </button>
                <button
                  onClick={() => setActiveTab('host')}
                  style={{
                    flex: 1,
                    padding: '16px 20px',
                    background: activeTab === 'host' ? 'rgba(255, 255, 255, 0.06)' : 'transparent',
                    border: 'none',
                    borderBottom: activeTab === 'host' ? '3px solid var(--neon-pink)' : '3px solid transparent',
                    color: activeTab === 'host' ? '#fff' : '#8b9bb4',
                    fontWeight: 800,
                    fontSize: '1rem',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 8,
                    transition: 'all 0.2s ease',
                  }}
                >
                  <Monitor size={18} color={activeTab === 'host' ? 'var(--neon-pink)' : '#8b9bb4'} />
                  <span>Host on this Screen</span>
                </button>
              </div>

              {/* Tab Contents */}
              <div style={{ padding: '28px 24px' }}>
                {activeTab === 'join' ? (
                  <form onSubmit={handleJoinWithCode}>
                    <div style={{ marginBottom: 16 }}>
                      <div
                        style={{
                          fontSize: '0.82rem',
                          fontWeight: 700,
                          color: '#94a3b8',
                          textTransform: 'uppercase',
                          letterSpacing: 1,
                          marginBottom: 8,
                        }}
                      >
                        Enter 4-Letter Room Code from TV
                      </div>
                      <input
                        type="text"
                        maxLength={4}
                        placeholder="ABCD"
                        value={inputCode}
                        onChange={(e) => setInputCode(e.target.value.toUpperCase())}
                        className="hero-code-input mono"
                      />
                    </div>

                    <div style={{ display: 'flex', gap: 12 }}>
                      <button
                        type="submit"
                        disabled={inputCode.trim().length !== 4}
                        className="arcade-btn"
                        style={{
                          flex: 1,
                          padding: '14px 24px',
                          borderRadius: 14,
                          fontSize: '1.05rem',
                          fontWeight: 800,
                          opacity: inputCode.trim().length === 4 ? 1 : 0.6,
                          cursor: inputCode.trim().length === 4 ? 'pointer' : 'not-allowed',
                        }}
                      >
                        <Gamepad2 size={18} />
                        <span>Connect Gamepad</span>
                      </button>
                    </div>

                    <div style={{ marginTop: 14, fontSize: '0.85rem', color: '#64748b' }}>
                      Or simply scan the QR code on the TV using your phone camera!
                    </div>
                  </form>
                ) : (
                  <div style={{ textAlign: 'center' }}>
                    <p style={{ color: '#cbd5e1', fontSize: '1rem', lineHeight: 1.5, marginBottom: 20 }}>
                      Transform this device into the primary party screen. Generates a live room code, QR scanner,
                      audio synthesizer, and game leaderboard.
                    </p>
                    <button
                      onClick={() => navigateTo('host')}
                      className="arcade-btn-pink arcade-btn"
                      style={{
                        width: '100%',
                        padding: '16px 28px',
                        borderRadius: 14,
                        fontSize: '1.1rem',
                        fontWeight: 900,
                      }}
                    >
                      <Monitor size={20} />
                      <span>Start Big Screen Console</span>
                    </button>
                    <div
                      style={{
                        marginTop: 16,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 16,
                        fontSize: '0.82rem',
                        color: '#94a3b8',
                      }}
                    >
                      <span>✓ Up to 6 Players</span>
                      <span>•</span>
                      <span>✓ 5 Games Included</span>
                      <span>•</span>
                      <span>✓ 100% Free</span>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Quick Metrics */}
          <div
            style={{
              display: 'inline-flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 24,
              padding: '14px 28px',
              borderRadius: 20,
              background: 'rgba(255, 255, 255, 0.03)',
              border: '1px solid rgba(255, 255, 255, 0.08)',
              fontSize: '0.9rem',
              color: '#94a3b8',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Zap size={16} color="#00FF88" />
              <span><strong>&lt; 15ms</strong> Input Latency</span>
            </div>
            <span>•</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Compass size={16} color="#00F0FF" />
              <span><strong>Phone Gyro</strong> Steering</span>
            </div>
            <span>•</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Users size={16} color="#FF007F" />
              <span><strong>1 - 6</strong> Local Couch Players</span>
            </div>
          </div>
        </div>
      </section>

      {/* 3. GAMES SHOWCASE SECTION */}
      <section id="games" style={{ padding: '80px 24px', position: 'relative', zIndex: 10 }}>
        <div style={{ maxWidth: 1240, margin: '0 auto' }}>
          <div style={{ textAlign: 'center', marginBottom: 50 }}>
            <div
              style={{
                fontSize: '0.85rem',
                fontWeight: 800,
                color: 'var(--neon-green)',
                letterSpacing: 2,
                textTransform: 'uppercase',
                marginBottom: 10,
              }}
            >
              PARTY CATALOGUE
            </div>
            <h2 style={{ fontSize: 'clamp(2.2rem, 4vw, 3.2rem)', fontWeight: 900, letterSpacing: -0.5 }}>
              Games Built for the <span className="text-gradient">Living Room Couch</span>
            </h2>
            <p style={{ color: '#94a3b8', fontSize: '1.1rem', maxWidth: 640, margin: '12px auto 0' }}>
              Every game is custom-crafted to take advantage of smartphone hardware — from tilt gyros and multi-touch sliders to dual joysticks.
            </p>
          </div>

          {/* Game Cards Grid */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 24 }}>
            {GAMES.map((game) => (
              <div key={game.id} className="game-showcase-card">
                <div>
                  {/* Card Header & Badge */}
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 18 }}>
                    <span style={{ fontSize: '3rem' }}>{game.icon}</span>
                    <span
                      className="game-badge-pill"
                      style={{
                        background: `${game.color}18`,
                        border: `1px solid ${game.color}55`,
                        color: game.color,
                      }}
                    >
                      {game.badge}
                    </span>
                  </div>

                  <h3 style={{ fontSize: '1.6rem', fontWeight: 900, marginBottom: 8, color: '#fff' }}>
                    {game.title}
                  </h3>

                  <p style={{ color: '#94a3b8', fontSize: '0.95rem', lineHeight: 1.6, marginBottom: 20 }}>
                    {game.description}
                  </p>
                </div>

                <div>
                  {/* Specs Pill */}
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '10px 14px',
                      borderRadius: 12,
                      background: 'rgba(0,0,0,0.4)',
                      border: '1px solid rgba(255,255,255,0.06)',
                      fontSize: '0.85rem',
                      marginBottom: 16,
                      color: '#cbd5e1',
                    }}
                  >
                    <span>
                      👥 <strong>{game.minPlayers === game.maxPlayers ? `${game.minPlayers}` : `${game.minPlayers} - ${game.maxPlayers}`}</strong> Players
                    </span>
                    <span style={{ color: game.color, fontWeight: 700 }}>
                      {game.id === 'nitro' ? '🏎️ Gyro Tilt & Touch' : game.id === 'tank' ? '🕹️ Twin-Stick Dual' : game.id === 'pong' ? '🏓 Slide Paddle' : game.id === 'quiz' ? '⚡ Speed Buzzer' : '✏️ Touch Canvas'}
                    </span>
                  </div>

                  {/* Launch Action */}
                  <button
                    onClick={() => navigateTo('host')}
                    className="arcade-btn-secondary"
                    style={{
                      width: '100%',
                      padding: '12px 18px',
                      borderRadius: 12,
                      fontSize: '0.95rem',
                      fontWeight: 800,
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 8,
                      border: `1px solid ${game.color}66`,
                      color: '#fff',
                    }}
                  >
                    <span>Play on TV</span>
                    <ArrowRight size={16} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 4. HOW IT WORKS SECTION */}
      <section id="how-it-works" style={{ padding: '80px 24px', background: 'rgba(5, 7, 14, 0.6)', position: 'relative', zIndex: 10 }}>
        <div style={{ maxWidth: 1140, margin: '0 auto' }}>
          <div style={{ textAlign: 'center', marginBottom: 54 }}>
            <div
              style={{
                fontSize: '0.85rem',
                fontWeight: 800,
                color: 'var(--neon-cyan)',
                letterSpacing: 2,
                textTransform: 'uppercase',
                marginBottom: 10,
              }}
            >
              ZERO FRICTION GAMING
            </div>
            <h2 style={{ fontSize: 'clamp(2.2rem, 4vw, 3.2rem)', fontWeight: 900, letterSpacing: -0.5 }}>
              3 Simple Steps to <span className="text-gradient">Party Mode</span>
            </h2>
            <p style={{ color: '#94a3b8', fontSize: '1.1rem', maxWidth: 640, margin: '12px auto 0' }}>
              No console hardware purchases. No mobile apps to install from app stores. Just pure browser power.
            </p>
          </div>

          {/* 3 Step Cards */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 24 }}>
            {/* Step 1 */}
            <div className="step-card">
              <div
                className="step-number-badge"
                style={{
                  background: 'rgba(0, 240, 255, 0.15)',
                  border: '1px solid var(--neon-cyan)',
                  color: 'var(--neon-cyan)',
                  boxShadow: '0 0 20px rgba(0, 240, 255, 0.3)',
                }}
              >
                1
              </div>
              <h3 style={{ fontSize: '1.4rem', fontWeight: 800, marginBottom: 12, color: '#fff' }}>
                Open on TV or Laptop
              </h3>
              <p style={{ color: '#94a3b8', fontSize: '0.95rem', lineHeight: 1.6 }}>
                Launch PlayPal on your living room TV, projector, or computer browser. The screen automatically displays your private 4-letter room code and QR.
              </p>
            </div>

            {/* Step 2 */}
            <div className="step-card">
              <div
                className="step-number-badge"
                style={{
                  background: 'rgba(255, 0, 127, 0.15)',
                  border: '1px solid var(--neon-pink)',
                  color: 'var(--neon-pink)',
                  boxShadow: '0 0 20px rgba(255, 0, 127, 0.3)',
                }}
              >
                2
              </div>
              <h3 style={{ fontSize: '1.4rem', fontWeight: 800, marginBottom: 12, color: '#fff' }}>
                Friends Scan QR with Phone
              </h3>
              <p style={{ color: '#94a3b8', fontSize: '0.95rem', lineHeight: 1.6 }}>
                Players point their phone camera at the screen or type the code. No user accounts or downloads needed — it loads instantaneously in mobile Safari or Chrome.
              </p>
            </div>

            {/* Step 3 */}
            <div className="step-card">
              <div
                className="step-number-badge"
                style={{
                  background: 'rgba(0, 255, 136, 0.15)',
                  border: '1px solid var(--neon-green)',
                  color: 'var(--neon-green)',
                  boxShadow: '0 0 20px rgba(0, 255, 136, 0.3)',
                }}
              >
                3
              </div>
              <h3 style={{ fontSize: '1.4rem', fontWeight: 800, marginBottom: 12, color: '#fff' }}>
                Phone Morphs into Gamepad
              </h3>
              <p style={{ color: '#94a3b8', fontSize: '0.95rem', lineHeight: 1.6 }}>
                Your phone screen dynamically adapts to each game with full vibration haptics, steering wheel tilt sensors, twin-stick joysticks, and car horn honks!
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 5. TECH SPECS & INNOVATION */}
      <section id="features" style={{ padding: '80px 24px', position: 'relative', zIndex: 10 }}>
        <div style={{ maxWidth: 1140, margin: '0 auto' }}>
          <div style={{ textAlign: 'center', marginBottom: 50 }}>
            <div
              style={{
                fontSize: '0.85rem',
                fontWeight: 800,
                color: 'var(--neon-yellow)',
                letterSpacing: 2,
                textTransform: 'uppercase',
                marginBottom: 10,
              }}
            >
              BUILT FOR LOW LATENCY
            </div>
            <h2 style={{ fontSize: 'clamp(2.2rem, 4vw, 3.2rem)', fontWeight: 900, letterSpacing: -0.5 }}>
              Engineering a <span className="text-gradient">Console-Grade Experience</span>
            </h2>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 20 }}>
            <div className="feature-tech-card">
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12 }}>
                <Wifi size={24} color="#00F0FF" />
                <h4 style={{ fontSize: '1.15rem', fontWeight: 800 }}>Sub-15ms WebSocket Engine</h4>
              </div>
              <p style={{ color: '#94a3b8', fontSize: '0.9rem', lineHeight: 1.5 }}>
                Zero-polling binary event pipelines keep controller inputs instantaneous and tightly synchronized with the 60 FPS TV renderer.
              </p>
            </div>

            <div className="feature-tech-card">
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12 }}>
                <Compass size={24} color="#00FF88" />
                <h4 style={{ fontSize: '1.15rem', fontWeight: 800 }}>Motion Gyroscope API</h4>
              </div>
              <p style={{ color: '#94a3b8', fontSize: '0.9rem', lineHeight: 1.5 }}>
                Seamlessly leverages device orientation events so players can physically tilt their phone to carve through high-speed canyon hairpins.
              </p>
            </div>

            <div className="feature-tech-card">
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12 }}>
                <Zap size={24} color="#FF007F" />
                <h4 style={{ fontSize: '1.15rem', fontWeight: 800 }}>Haptic Touch Feedback</h4>
              </div>
              <p style={{ color: '#94a3b8', fontSize: '0.9rem', lineHeight: 1.5 }}>
                Vibration sequences trigger on nitro boosts, tank shell impacts, goal rallies, and car horn honks for tactile gaming realism.
              </p>
            </div>

            <div className="feature-tech-card">
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12 }}>
                <Volume2 size={24} color="#FFE600" />
                <h4 style={{ fontSize: '1.15rem', fontWeight: 800 }}>WebAudio Synthesizer</h4>
              </div>
              <p style={{ color: '#94a3b8', fontSize: '0.9rem', lineHeight: 1.5 }}>
                Zero sound file downloads. Pure procedural synth engine crafts arcade chimes, countdown beeps, engine revs, and double-tone horns.
              </p>
            </div>

            <div className="feature-tech-card">
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12 }}>
                <Eye size={24} color="#9D4EDD" />
                <h4 style={{ fontSize: '1.15rem', fontWeight: 800 }}>Multi-Screen & Spectators</h4>
              </div>
              <p style={{ color: '#94a3b8', fontSize: '0.9rem', lineHeight: 1.5 }}>
                Connect secondary tablets and monitors as live spectator displays or standalone racing telemetry dashboards.
              </p>
            </div>

            <div className="feature-tech-card">
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12 }}>
                <Megaphone size={24} color="#FF7A22" />
                <h4 style={{ fontSize: '1.15rem', fontWeight: 800 }}>AirConsole Friend Remote</h4>
              </div>
              <p style={{ color: '#94a3b8', fontSize: '0.9rem', lineHeight: 1.5 }}>
                VIP couch D-pad for the leader to browse TV menus, plus tactile honk buzzer buttons and floating couch reactions for waiting friends.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 6. CALL TO ACTION BANNER */}
      <section style={{ padding: '60px 24px 100px', position: 'relative', zIndex: 10 }}>
        <div
          className="glass-panel"
          style={{
            maxWidth: 1000,
            margin: '0 auto',
            padding: '50px 32px',
            textAlign: 'center',
            borderRadius: 30,
            border: '2px solid rgba(0, 240, 255, 0.4)',
            boxShadow: '0 20px 60px rgba(0, 0, 0, 0.7), 0 0 50px rgba(0, 240, 255, 0.2)',
          }}
        >
          <h2 style={{ fontSize: 'clamp(2.2rem, 4.5vw, 3.4rem)', fontWeight: 900, marginBottom: 16 }}>
            Ready to Play with Your Friends?
          </h2>
          <p style={{ color: '#94a3b8', fontSize: '1.15rem', maxWidth: 600, margin: '0 auto 36px', lineHeight: 1.6 }}>
            Launch the host display on your big screen now and bring the party to life in less than 30 seconds.
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 16 }}>
            <button
              onClick={() => navigateTo('host')}
              className="arcade-btn"
              style={{ padding: '16px 36px', fontSize: '1.15rem', fontWeight: 900, borderRadius: 16 }}
            >
              <Monitor size={22} />
              <span>Launch Big Screen Console</span>
            </button>
            <button
              onClick={() => setJoinModalOpen(true)}
              className="arcade-btn-secondary"
              style={{ padding: '16px 32px', fontSize: '1.15rem', fontWeight: 800, borderRadius: 16 }}
            >
              <Smartphone size={22} />
              <span>Enter Room Code</span>
            </button>
          </div>
        </div>
      </section>

      {/* 7. MODERN FOOTER */}
      <footer
        style={{
          borderTop: '1px solid rgba(255, 255, 255, 0.08)',
          background: 'rgba(8, 10, 18, 0.95)',
          padding: '36px 24px',
          position: 'relative',
          zIndex: 10,
        }}
      >
        <div
          style={{
            maxWidth: 1240,
            margin: '0 auto',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 20,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div
              style={{
                width: 32,
                height: 32,
                borderRadius: 10,
                background: 'linear-gradient(135deg, #00F0FF, #FF007F)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Gamepad2 size={18} color="#030816" strokeWidth={2.4} />
            </div>
            <span style={{ fontWeight: 800, fontSize: '1.1rem' }}>PlayPal</span>
            <span style={{ fontSize: '0.85rem', color: '#64748b' }}>• Next-Gen Party Gaming</span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 18, fontSize: '0.88rem', color: '#94a3b8' }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 6, color: '#00FF88' }}>
              <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#00FF88', display: 'inline-block' }} />
              WebSocket Engine Live
            </span>
            <span>•</span>
            <span>Zero App Install</span>
            <span>•</span>
            <span>Free & Open Source</span>
          </div>
        </div>
      </footer>

      {/* QUICK JOIN MODAL */}
      {joinModalOpen && (
        <div
          onClick={() => setJoinModalOpen(false)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0, 0, 0, 0.85)',
            backdropFilter: 'blur(12px)',
            zIndex: 1000,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 20,
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="glass-panel"
            style={{
              width: '100%',
              maxWidth: 420,
              padding: 32,
              borderRadius: 24,
              border: '2px solid rgba(0, 240, 255, 0.4)',
              boxShadow: '0 25px 60px rgba(0, 0, 0, 0.8)',
              position: 'relative',
              textAlign: 'center',
            }}
          >
            <button
              onClick={() => setJoinModalOpen(false)}
              style={{
                position: 'absolute',
                top: 18,
                right: 18,
                background: 'transparent',
                border: 'none',
                color: '#8b9bb4',
                cursor: 'pointer',
                padding: 4,
              }}
            >
              <X size={20} />
            </button>

            <div
              style={{
                width: 56,
                height: 56,
                borderRadius: 18,
                background: 'rgba(0, 240, 255, 0.15)',
                border: '1px solid var(--neon-cyan)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                margin: '0 auto 20px',
                boxShadow: '0 0 25px rgba(0, 240, 255, 0.35)',
              }}
            >
              <Smartphone size={28} color="var(--neon-cyan)" />
            </div>

            <h3 style={{ fontSize: '1.6rem', fontWeight: 900, marginBottom: 8, color: '#fff' }}>
              Join a Party
            </h3>
            <p style={{ color: '#94a3b8', fontSize: '0.9rem', marginBottom: 24 }}>
              Enter the 4-letter code shown on the TV or host screen.
            </p>

            <form onSubmit={handleJoinWithCode}>
              <input
                type="text"
                maxLength={4}
                autoFocus
                placeholder="ABCD"
                value={inputCode}
                onChange={(e) => setInputCode(e.target.value.toUpperCase())}
                className="hero-code-input mono"
                style={{ marginBottom: 20 }}
              />

              <button
                type="submit"
                disabled={inputCode.trim().length !== 4}
                className="arcade-btn"
                style={{
                  width: '100%',
                  padding: '16px',
                  borderRadius: 14,
                  fontSize: '1.1rem',
                  fontWeight: 800,
                  opacity: inputCode.trim().length === 4 ? 1 : 0.6,
                  cursor: inputCode.trim().length === 4 ? 'pointer' : 'not-allowed',
                }}
              >
                <span>Connect Phone Gamepad</span>
                <ArrowRight size={18} />
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
