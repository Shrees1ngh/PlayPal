import React, { useState, useEffect } from 'react';
import {
  Play,
  RotateCcw,
  LogOut,
  Gauge,
  Zap,
  Activity,
  Trophy,
  Flame,
  Flag,
  Clock,
  Award,
  MapPin,
  Maximize2,
  Minimize2,
  Columns,
  Rows,
  Video,
} from 'lucide-react';

/**
 * Classic Need for Speed Nitro Vignette & Radial Speed Blur Overlay
 */
function NitroSpeedVignette({ isBoosting, boostColor = '#00F0FF' }) {
  if (!isBoosting) return null;

  return (
    <div
      style={{
        position: 'absolute',
        top: 0,
        left: 0,
        width: '100%',
        height: '100%',
        pointerEvents: 'none',
        zIndex: 15,
        overflow: 'hidden',
        boxShadow: `inset 0 0 120px 40px ${boostColor}55, inset 0 0 220px 80px rgba(255, 0, 128, 0.35)`,
        animation: 'nitroPulse 0.4s ease-in-out infinite alternate',
      }}
    >
      {/* Radial Speed Lines streaming from screen center */}
      <svg
        width="100%"
        height="100%"
        viewBox="0 0 1000 600"
        preserveAspectRatio="none"
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          width: '100%',
          height: '100%',
          opacity: 0.75,
        }}
      >
        <defs>
          <linearGradient id="nitroStreakGrad" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="transparent" />
            <stop offset="60%" stopColor="#ffffff" stopOpacity="0.4" />
            <stop offset="100%" stopColor={boostColor} stopOpacity="0.9" />
          </linearGradient>
        </defs>
        {Array.from({ length: 28 }).map((_, i) => {
          const angle = (i / 28) * Math.PI * 2;
          const r1 = 180 + (i % 5) * 30;
          const r2 = 650;
          const cx = 500;
          const cy = 300;
          const x1 = cx + Math.cos(angle) * r1;
          const y1 = cy + Math.sin(angle) * r1 * 0.6;
          const x2 = cx + Math.cos(angle) * r2;
          const y2 = cy + Math.sin(angle) * r2 * 0.6;
          return (
            <line
              key={i}
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              stroke="url(#nitroStreakGrad)"
              strokeWidth={1.5 + (i % 3)}
              strokeLinecap="round"
              style={{
                animation: `streakDash 0.25s linear infinite ${i * 0.03}s`,
              }}
            />
          );
        })}
      </svg>

      {/* Top Nitro Banner Flash */}
      <div
        style={{
          position: 'absolute',
          top: 80,
          left: '50%',
          transform: 'translateX(-50%)',
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          padding: '6px 20px',
          borderRadius: 20,
          background: 'rgba(0, 0, 0, 0.65)',
          border: `2px solid ${boostColor}`,
          boxShadow: `0 0 25px ${boostColor}`,
          color: '#fff',
          fontWeight: 900,
          fontSize: '0.9rem',
          letterSpacing: 3,
          textTransform: 'uppercase',
          animation: 'nitroTextGlow 0.3s ease infinite alternate',
        }}
      >
        <Zap size={16} color={boostColor} /> NITRO BOOST ACTIVE <Zap size={16} color={boostColor} />
      </div>

      <style>{`
        @keyframes nitroPulse {
          0% { filter: contrast(1.1) brightness(1.05); }
          100% { filter: contrast(1.25) brightness(1.15); }
        }
        @keyframes streakDash {
          0% { stroke-dasharray: 40 80; stroke-dashoffset: 0; }
          100% { stroke-dasharray: 60 40; stroke-dashoffset: -120; }
        }
        @keyframes nitroTextGlow {
          0% { transform: translateX(-50%) scale(0.98); opacity: 0.9; }
          100% { transform: translateX(-50%) scale(1.02); opacity: 1; }
        }
      `}</style>
    </div>
  );
}

/**
 * Reusable Player Gauge Card for Single Player or Split Screen viewports
 */
function PlayerGaugeCard({ p, isCompact = false }) {
  if (!p) return null;

  const speed = p.speedKmh || 0;
  const nitro = p.nitro ?? 100;
  const isNitroActive = p.isNitroActive || false;
  const isDrifting = p.isDrifting || false;
  const driftScore = p.driftScore || 0;
  const driftMultiplier = p.driftMultiplier || 1.0;
  const isReversing = p.isReversing || false;
  const is1st = !p.racePosition || p.racePosition === 1;
  const themeColor = p.color || '#00F0FF';

  const speedPercent = Math.min(100, Math.round((speed / 200) * 100));

  return (
    <div
      className="glass-panel"
      style={{
        padding: isCompact ? '12px 18px' : '16px 24px',
        display: 'flex',
        alignItems: 'center',
        gap: isCompact ? 16 : 24,
        border: isNitroActive
          ? `2px solid ${themeColor}`
          : isDrifting
          ? '2px solid #ff7a22'
          : `1px solid rgba(255, 255, 255, 0.18)`,
        boxShadow: isNitroActive
          ? `0 0 30px ${themeColor}66`
          : isDrifting
          ? '0 0 30px rgba(255, 122, 34, 0.4)'
          : '0 8px 32px rgba(0, 0, 0, 0.5)',
        background: 'rgba(12, 16, 26, 0.88)',
        borderRadius: 20,
        pointerEvents: 'auto',
        transition: 'border 0.15s ease, box-shadow 0.15s ease',
      }}
    >
      {/* Player Identity & Place Badge */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: isCompact ? 90 : 120 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span style={{ fontSize: isCompact ? '1.2rem' : '1.4rem' }}>{p.avatar || '🏎️'}</span>
          <span
            style={{
              fontWeight: 900,
              fontSize: isCompact ? '0.85rem' : '0.95rem',
              color: themeColor,
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              maxWidth: 100,
            }}
          >
            {p.name || 'Player'}
          </span>
        </div>

        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 4,
            padding: '2px 8px',
            borderRadius: 6,
            background: is1st ? 'rgba(255, 215, 0, 0.18)' : 'rgba(255, 255, 255, 0.08)',
            border: is1st ? '1px solid rgba(255, 215, 0, 0.5)' : '1px solid rgba(255, 255, 255, 0.15)',
            width: 'fit-content',
          }}
        >
          <Trophy size={12} color={is1st ? '#ffd700' : '#cbd5e1'} />
          <span
            style={{
              fontWeight: 900,
              fontSize: '0.72rem',
              color: is1st ? '#ffd700' : '#e2e8f0',
              letterSpacing: 0.5,
            }}
          >
            {is1st ? '1ST' : `${p.racePosition || 2}ND`}
          </span>
          {p.trackProgress !== undefined && (
            <span style={{ fontSize: '0.65rem', color: 'var(--text-muted)', fontWeight: 700 }}>
              {p.trackProgress}%
            </span>
          )}
        </div>
      </div>

      {/* Speedometer Readout */}
      <div style={{ textAlign: 'right' }}>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 4, justifyContent: 'flex-end' }}>
          <span
            style={{
              fontSize: isCompact ? '2.4rem' : '3.2rem',
              fontWeight: 900,
              color: isNitroActive ? themeColor : isDrifting ? '#ffba42' : '#ffffff',
              lineHeight: 1,
              fontVariantNumeric: 'tabular-nums',
              textShadow: isNitroActive
                ? `0 0 20px ${themeColor}`
                : isDrifting
                ? '0 0 20px #ff7a22'
                : '0 2px 10px rgba(0,0,0,0.5)',
            }}
          >
            {speed}
          </span>
          <span style={{ fontSize: isCompact ? '0.75rem' : '0.85rem', fontWeight: 800, color: 'var(--text-muted)' }}>
            KM/H
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 6, marginTop: 4 }}>
          {isDrifting && (
            <span
              style={{
                fontSize: '0.68rem',
                fontWeight: 900,
                padding: '1px 6px',
                borderRadius: 4,
                background: 'rgba(255, 170, 0, 0.22)',
                color: '#ffd043',
                border: '1px solid rgba(255, 180, 0, 0.4)',
                display: 'flex',
                alignItems: 'center',
                gap: 3,
              }}
            >
              <Flame size={10} color="#ffd043" /> {driftMultiplier}x
            </span>
          )}
          <span
            style={{
              fontSize: '0.68rem',
              fontWeight: 800,
              padding: '1px 6px',
              borderRadius: 4,
              background: isReversing
                ? '#FF3366'
                : isDrifting
                ? '#ff7a22'
                : speed > 0
                ? '#00FF88'
                : '#555',
              color: '#000',
            }}
          >
            {isReversing ? 'REV' : isDrifting ? 'DRIFT' : speed > 0 ? 'DRIVE' : 'IDLE'}
          </span>
          <div
            style={{
              width: isCompact ? 60 : 80,
              height: 5,
              background: 'rgba(255,255,255,0.1)',
              borderRadius: 3,
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                width: `${speedPercent}%`,
                height: '100%',
                background: isNitroActive
                  ? `linear-gradient(90deg, ${themeColor}, #FFFFFF)`
                  : isDrifting
                  ? 'linear-gradient(90deg, #ff7a22, #ffd700)'
                  : 'linear-gradient(90deg, #00FF88, #00F0FF)',
                transition: 'width 0.05s linear',
              }}
            />
          </div>
        </div>
      </div>

      {/* Nitro Gauge */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: isCompact ? 100 : 130 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 3,
              fontSize: isCompact ? '0.72rem' : '0.76rem',
              fontWeight: 800,
              color: themeColor,
            }}
          >
            <Zap size={12} /> NITRO
          </span>
          <span style={{ fontSize: isCompact ? '0.78rem' : '0.82rem', fontWeight: 800, color: '#fff' }}>
            {nitro}%
          </span>
        </div>

        <div
          style={{
            width: '100%',
            height: isCompact ? 10 : 12,
            background: 'rgba(0, 0, 0, 0.45)',
            borderRadius: 3,
            padding: 1.5,
            border: `1px solid ${themeColor}44`,
            boxSizing: 'border-box',
          }}
        >
          <div
            style={{
              width: `${nitro}%`,
              height: '100%',
              borderRadius: 2,
              background: isNitroActive
                ? `linear-gradient(90deg, ${themeColor}, #FF00FF)`
                : `linear-gradient(90deg, #0077FF, ${themeColor})`,
              boxShadow: isNitroActive ? `0 0 12px ${themeColor}` : 'none',
              transition: 'width 0.1s linear',
            }}
          />
        </div>

        <div
          style={{
            fontSize: '0.62rem',
            color: isNitroActive ? themeColor : 'var(--text-muted)',
            fontWeight: 700,
            letterSpacing: 0.5,
          }}
        >
          {isNitroActive ? 'BOOST' : nitro < 100 ? 'CHARGING...' : 'FULL'}
        </div>
      </div>
    </div>
  );
}

export default function NitroHUD({
  telemetry,
  isPaused,
  onTogglePause,
  onResetVehicle,
  onRestartRace,
  onExitToLobby,
  playerColor = '#9a6bb2',
  onChangeViewMode,
  viewMode = 'vertical',
  players = [],
}) {
  const [showDiag, setShowDiag] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(Boolean(document.fullscreenElement));

  const handleToggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  };

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const speed = telemetry?.speedKmh || 0;
  const nitro = telemetry?.nitro ?? 100;
  const isNitroActive = telemetry?.isNitroActive || false;
  const isDrifting = telemetry?.isDrifting || false;
  const driftScore = telemetry?.driftScore || 0;
  const driftMultiplier = telemetry?.driftMultiplier || 1.0;
  const racePosition = telemetry?.racePosition || 1;
  const trackProgress = telemetry?.trackProgress || 0;
  const fps = telemetry?.fps || 60;
  const drawCalls = telemetry?.drawCalls || 0;
  const triangles = telemetry?.triangles || 0;
  const isReversing = telemetry?.isReversing || false;

  // Multi-player telemetry roster
  const isMultiplayer = Boolean(telemetry?.isMultiplayer && telemetry?.playersTelemetry?.length >= 2);
  const currentViewMode = telemetry?.viewMode || viewMode || 'vertical';
  const playersTelem = telemetry?.playersTelemetry || [];
  const p1 = playersTelem[0] || {
    name: 'Player 1',
    avatar: '🚀',
    color: playerColor,
    speedKmh: speed,
    nitro,
    isNitroActive,
    isDrifting,
    driftScore,
    driftMultiplier,
    isReversing,
    racePosition,
    trackProgress,
  };
  const p2 = playersTelem[1] || null;

  // Phase 3 Race Metrics
  const raceState = telemetry?.raceState || 'RACING';
  const countdown = telemetry?.countdown;
  const raceTimeFormatted = telemetry?.raceTimeFormatted || '00:00.00';
  const bestLapTimeFormatted = telemetry?.bestLapTimeFormatted;
  const lap = telemetry?.lap || 1;
  const totalLaps = telemetry?.totalLaps || 3;

  // Minimap track path and coordinates
  const minimap = telemetry?.minimap;
  const minimapPoints = minimap?.points || [];
  const svgPoints = minimapPoints.length > 0 ? minimapPoints.map((p) => `${p.x},${p.y}`).join(' ') : '';
  const startPoint = minimapPoints[0];

  // Winner calculation for FINISHED overlay
  const winner = playersTelem.find((p) => p.racePosition === 1) || p1;

  return (
    <div
      style={{
        position: 'absolute',
        top: 0,
        left: 0,
        width: '100%',
        height: '100%',
        pointerEvents: 'none',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        padding: isMultiplayer ? '16px 20px' : '24px 32px',
        boxSizing: 'border-box',
        fontFamily: "'Inter', system-ui, -apple-system, sans-serif",
      }}
    >
      {/* Classic Need for Speed Nitro Vignette & Radial Speed Blur Overlay */}
      <NitroSpeedVignette
        isBoosting={Boolean(isNitroActive || p1.isNitroActive || p2?.isNitroActive)}
        boostColor={p1.isNitroActive ? (p1.color || '#00F0FF') : (p2?.isNitroActive ? (p2.color || '#FF0055') : playerColor)}
      />

      {/* Visual Divider Line for Split Screen viewports */}
      {isMultiplayer && currentViewMode === 'vertical' && (
        <div
          style={{
            position: 'absolute',
            top: 0,
            bottom: 0,
            left: '50%',
            width: 3,
            transform: 'translateX(-50%)',
            background: 'linear-gradient(to bottom, transparent, rgba(0, 240, 255, 0.45), rgba(255, 0, 85, 0.45), transparent)',
            boxShadow: '0 0 14px rgba(0, 240, 255, 0.4)',
            zIndex: 5,
            pointerEvents: 'none',
          }}
        />
      )}
      {isMultiplayer && currentViewMode === 'horizontal' && (
        <div
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            top: '50%',
            height: 3,
            transform: 'translateY(-50%)',
            background: 'linear-gradient(to right, transparent, rgba(0, 240, 255, 0.45), rgba(255, 0, 85, 0.45), transparent)',
            boxShadow: '0 0 14px rgba(0, 240, 255, 0.4)',
            zIndex: 5,
            pointerEvents: 'none',
          }}
        />
      )}

      {/* Top Header Bar */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', zIndex: 20 }}>
        {/* Left: Title & Track info */}
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', pointerEvents: 'auto', flexWrap: 'wrap' }}>
          <div className="glass-panel" style={{ padding: '8px 16px', display: 'flex', alignItems: 'center', gap: 10 }}>
            <span
              style={{
                width: 12,
                height: 12,
                borderRadius: '50%',
                background: playerColor,
                boxShadow: `0 0 12px ${playerColor}`,
              }}
            />
            <span style={{ fontWeight: 900, fontSize: '0.95rem', letterSpacing: 1.5, color: '#fff' }}>
              NITRO MAYHEM
            </span>
            <span
              style={{
                background: isMultiplayer ? 'rgba(0, 240, 255, 0.18)' : 'rgba(56, 189, 248, 0.2)',
                color: isMultiplayer ? '#00F0FF' : '#38bdf8',
                padding: '2px 8px',
                borderRadius: 4,
                fontSize: '0.72rem',
                fontWeight: 800,
                letterSpacing: 0.5,
              }}
            >
              {isMultiplayer ? 'MULTIPLAYER GP' : 'DAYLIGHT ALPINE PASS'}
            </span>
          </div>

          {/* Lap Counter Badge */}
          <div className="glass-panel" style={{ padding: '8px 14px', display: 'flex', alignItems: 'center', gap: 8 }}>
            <Flag size={15} color="#38bdf8" />
            <span style={{ fontWeight: 900, fontSize: '0.92rem', color: '#fff' }}>
              LAP {lap}/{totalLaps}
            </span>
          </div>

          {/* Race Timer Badge */}
          <div className="glass-panel" style={{ padding: '8px 14px', display: 'flex', alignItems: 'center', gap: 8, fontVariantNumeric: 'tabular-nums' }}>
            <Clock size={15} color="#00FF88" />
            <span style={{ fontWeight: 900, fontSize: '0.92rem', color: '#00FF88' }}>
              {raceTimeFormatted}
            </span>
            {bestLapTimeFormatted && (
              <span style={{ fontSize: '0.72rem', color: '#ffd700', marginLeft: 4, fontWeight: 700 }}>
                BEST: {bestLapTimeFormatted}
              </span>
            )}
          </div>

          {/* Mobile Controller Connected Indicator */}
          <div
            className="glass-panel"
            style={{
              padding: '6px 12px',
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              fontSize: '0.72rem',
              color: '#00F0FF',
              fontWeight: 700,
              letterSpacing: 0.5,
            }}
          >
            <span>📱 MOBILE CONTROLLER DRIVEN</span>
          </div>
        </div>

        {/* Center: View Controls (Multiplayer Only) */}
        {isMultiplayer && (
          <div
            className="glass-panel"
            style={{
              padding: '4px 6px',
              display: 'flex',
              alignItems: 'center',
              gap: 4,
              pointerEvents: 'auto',
              borderRadius: 12,
              background: 'rgba(10, 15, 25, 0.85)',
            }}
          >
            <button
              onClick={() => onChangeViewMode?.('shared')}
              className="arcade-btn arcade-btn-secondary"
              style={{
                padding: '6px 14px',
                fontSize: '0.78rem',
                fontWeight: 800,
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                background: currentViewMode === 'shared' ? 'rgba(0, 240, 255, 0.25)' : 'transparent',
                borderColor: currentViewMode === 'shared' ? '#00F0FF' : 'transparent',
                color: currentViewMode === 'shared' ? '#00F0FF' : '#94a3b8',
              }}
              title="Full Screen Shared Arcade View (Console party style)"
            >
              <Video size={14} /> Shared Screen
            </button>
            <button
              onClick={() => onChangeViewMode?.('horizontal')}
              className="arcade-btn arcade-btn-secondary"
              style={{
                padding: '6px 12px',
                fontSize: '0.75rem',
                display: 'flex',
                alignItems: 'center',
                gap: 5,
                background: currentViewMode === 'horizontal' ? 'rgba(0, 240, 255, 0.25)' : 'transparent',
                borderColor: currentViewMode === 'horizontal' ? '#00F0FF' : 'transparent',
                color: currentViewMode === 'horizontal' ? '#00F0FF' : '#94a3b8',
              }}
              title="Split View: Top / Bottom"
            >
              <Rows size={13} /> Split T/B
            </button>
            <button
              onClick={() => onChangeViewMode?.('vertical')}
              className="arcade-btn arcade-btn-secondary"
              style={{
                padding: '6px 12px',
                fontSize: '0.75rem',
                display: 'flex',
                alignItems: 'center',
                gap: 5,
                background: currentViewMode === 'vertical' ? 'rgba(0, 240, 255, 0.25)' : 'transparent',
                borderColor: currentViewMode === 'vertical' ? '#00F0FF' : 'transparent',
                color: currentViewMode === 'vertical' ? '#00F0FF' : '#94a3b8',
              }}
              title="Split View: Left / Right"
            >
              <Columns size={13} /> Split L/R
            </button>
          </div>
        )}

        {/* Right Controls & Diagnostics */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, pointerEvents: 'auto' }}>
          <button
            onClick={() => setShowDiag((prev) => !prev)}
            className="arcade-btn arcade-btn-secondary"
            style={{ padding: '8px 12px', fontSize: '0.78rem', display: 'flex', alignItems: 'center', gap: 6 }}
            title="Toggle Diagnostics"
          >
            <Activity size={13} color="#ff8833" /> {showDiag ? 'Hide' : 'FPS: ' + fps}
          </button>

          <button
            onClick={handleToggleFullscreen}
            className="arcade-btn arcade-btn-secondary"
            style={{ padding: '8px 12px', fontSize: '0.78rem', display: 'flex', alignItems: 'center', gap: 6 }}
            title={isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
          >
            {isFullscreen ? <Minimize2 size={13} /> : <Maximize2 size={13} />} {isFullscreen ? 'Window' : 'Full'}
          </button>

          <button
            onClick={onTogglePause}
            className="arcade-btn arcade-btn-secondary"
            style={{ padding: '8px 14px', fontSize: '0.8rem', fontWeight: 700 }}
          >
            {isPaused ? 'Resume' : 'Pause'}
          </button>

          {onExitToLobby && (
            <button
              onClick={onExitToLobby}
              className="arcade-btn arcade-btn-secondary"
              style={{
                padding: '8px 14px',
                fontSize: '0.8rem',
                fontWeight: 700,
                display: 'flex',
                alignItems: 'center',
                gap: 5,
                borderColor: 'rgba(255, 51, 102, 0.45)',
                color: '#FF3366',
                background: 'rgba(255, 51, 102, 0.08)',
              }}
              title="Exit to Lobby"
            >
              <LogOut size={13} /> Exit
            </button>
          )}
        </div>
      </div>

      {/* Diagnostics Panel (Collapsible) */}
      {showDiag && (
        <div
          className="glass-panel"
          style={{
            position: 'absolute',
            top: 72,
            right: 24,
            padding: '12px 18px',
            fontSize: '0.78rem',
            color: '#a0aec0',
            fontFamily: 'monospace',
            pointerEvents: 'auto',
            border: '1px solid rgba(255, 120, 50, 0.4)',
            zIndex: 30,
          }}
        >
          <div style={{ color: '#ff8833', fontWeight: 700, marginBottom: 4 }}>CANYON MULTIPLAYER STATS</div>
          <div>FPS: <span style={{ color: fps >= 55 ? '#00FF88' : '#FFCC00' }}>{fps}</span></div>
          <div>Draw Calls: <span style={{ color: '#fff' }}>{drawCalls}</span></div>
          <div>Triangles: <span style={{ color: '#fff' }}>{triangles.toLocaleString()}</span></div>
          <div>View Mode: <span style={{ color: '#00F0FF' }}>{currentViewMode.toUpperCase()}</span></div>
          <div>Active Players: <span style={{ color: '#00FF88' }}>{playersTelem.length || 1}</span></div>
        </div>
      )}

      {/* Bottom HUD: Player Gauges & Minimap */}
      {isMultiplayer && currentViewMode === 'vertical' ? (
        /* MULTIPLAYER VERTICAL SPLIT SCREEN HUD (Left Half: P1 | Right Half: P2) */
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', width: '100%', zIndex: 20 }}>
          {/* Left Viewport Gauge: Player 1 */}
          <PlayerGaugeCard p={p1} isCompact={true} />

          {/* Center Minimap Radar */}
          <div
            className="glass-panel"
            style={{
              padding: '10px 14px',
              borderRadius: '18px',
              border: '1px solid rgba(255, 255, 255, 0.18)',
              background: 'rgba(10, 15, 24, 0.88)',
              boxShadow: '0 10px 30px rgba(0, 0, 0, 0.65)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 6,
              pointerEvents: 'auto',
              marginBottom: 0,
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                width: '100%',
                fontSize: '0.7rem',
                fontWeight: 800,
                letterSpacing: 0.8,
                gap: 12,
              }}
            >
              <span style={{ display: 'flex', alignItems: 'center', gap: 4, color: '#00F0FF' }}>
                <MapPin size={12} color="#00F0FF" /> TRACK RADAR
              </span>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.68rem' }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: 3, color: p1.color || '#FF0055' }}>
                  <span style={{ width: 6, height: 6, borderRadius: '50%', background: p1.color || '#FF0055' }} /> {p1.avatar} P1
                </span>
                {p2 && (
                  <span style={{ display: 'flex', alignItems: 'center', gap: 3, color: p2.color || '#00F0FF' }}>
                    <span style={{ width: 6, height: 6, borderRadius: '50%', background: p2.color || '#00F0FF' }} /> {p2.avatar} P2
                  </span>
                )}
              </div>
            </div>

            <div
              style={{
                width: 140,
                height: 140,
                background: 'radial-gradient(circle, rgba(0, 240, 255, 0.05) 0%, rgba(0, 0, 0, 0.5) 100%)',
                borderRadius: 12,
                border: '1px solid rgba(255, 255, 255, 0.08)',
                position: 'relative',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                overflow: 'hidden',
              }}
            >
              <svg width="136" height="136" viewBox="0 0 160 160" style={{ overflow: 'visible' }}>
                {svgPoints && (
                  <polyline
                    points={svgPoints}
                    fill="none"
                    stroke="rgba(0, 240, 255, 0.15)"
                    strokeWidth="8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                )}
                {svgPoints && (
                  <polyline
                    points={svgPoints}
                    fill="none"
                    stroke="rgba(255, 255, 255, 0.45)"
                    strokeWidth="3.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                )}
                {startPoint && (
                  <circle cx={startPoint.x} cy={startPoint.y} r="3.5" fill="#ffd700" stroke="#fff" strokeWidth="1" />
                )}
                {/* Render All Player Dots with exact colors */}
                {minimap?.players ? (
                  minimap.players.map((mp, mIdx) => (
                    <g key={mp.id || mIdx} transform={`translate(${mp.x}, ${mp.y})`}>
                      <circle r="8" fill={mp.color || '#3b82f6'} fillOpacity="0.35" />
                      <circle r="4.5" fill={mp.color || '#3b82f6'} stroke="#ffffff" strokeWidth="1.5" />
                    </g>
                  ))
                ) : (
                  minimap?.player && (
                    <g transform={`translate(${minimap.player.x}, ${minimap.player.y})`}>
                      <circle r="9" fill="rgba(0, 255, 136, 0.35)" />
                      <circle r="5" fill="#00FF88" stroke="#ffffff" strokeWidth="1.5" />
                    </g>
                  )
                )}
              </svg>
            </div>
          </div>

          {/* Right Viewport Gauge: Player 2 */}
          {p2 && <PlayerGaugeCard p={p2} isCompact={true} />}
        </div>
      ) : (
        /* SINGLE SCREEN / HORIZONTAL SPLIT / SHARED CHASE HUD */
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', width: '100%', zIndex: 20 }}>
          {/* Left: Dynamic Track Minimap Radar */}
          <div
            className="glass-panel"
            style={{
              padding: '12px 16px',
              borderRadius: '20px',
              border: '1px solid rgba(255, 255, 255, 0.18)',
              background: 'rgba(10, 15, 24, 0.85)',
              boxShadow: '0 10px 30px rgba(0, 0, 0, 0.55)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 8,
              pointerEvents: 'auto',
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                width: '100%',
                fontSize: '0.72rem',
                fontWeight: 800,
                letterSpacing: 1,
              }}
            >
              <span style={{ display: 'flex', alignItems: 'center', gap: 5, color: '#00F0FF' }}>
                <MapPin size={13} color="#00F0FF" /> TRACK RADAR
              </span>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.68rem' }}>
                {isMultiplayer ? (
                  <>
                    <span style={{ display: 'flex', alignItems: 'center', gap: 3, color: p1.color || '#FF0055' }}>
                      <span style={{ width: 6, height: 6, borderRadius: '50%', background: p1.color || '#FF0055' }} /> {p1.avatar} P1
                    </span>
                    {p2 && (
                      <span style={{ display: 'flex', alignItems: 'center', gap: 3, color: p2.color || '#00F0FF' }}>
                        <span style={{ width: 6, height: 6, borderRadius: '50%', background: p2.color || '#00F0FF' }} /> {p2.avatar} P2
                      </span>
                    )}
                  </>
                ) : (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span style={{ display: 'flex', alignItems: 'center', gap: 3, color: p1.color || '#FF0055' }}>
                      <span style={{ width: 6, height: 6, borderRadius: '50%', background: p1.color || '#FF0055' }} /> {p1.avatar} P1
                    </span>
                    {minimap?.rival && (
                      <span style={{ display: 'flex', alignItems: 'center', gap: 3, color: '#f5b820' }}>
                        <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#f5b820' }} /> ⚡ RIVAL
                      </span>
                    )}
                  </div>
                )}
              </div>
            </div>

            <div
              style={{
                width: 156,
                height: 156,
                background: 'radial-gradient(circle, rgba(0, 240, 255, 0.05) 0%, rgba(0, 0, 0, 0.45) 100%)',
                borderRadius: 14,
                border: '1px solid rgba(255, 255, 255, 0.08)',
                position: 'relative',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                overflow: 'hidden',
              }}
            >
              <svg width="152" height="152" viewBox="0 0 160 160" style={{ overflow: 'visible' }}>
                {svgPoints && (
                  <polyline
                    points={svgPoints}
                    fill="none"
                    stroke="rgba(0, 240, 255, 0.15)"
                    strokeWidth="8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                )}
                {svgPoints && (
                  <polyline
                    points={svgPoints}
                    fill="none"
                    stroke="rgba(255, 255, 255, 0.45)"
                    strokeWidth="3.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                )}
                {startPoint && (
                  <circle cx={startPoint.x} cy={startPoint.y} r="3.5" fill="#ffd700" stroke="#fff" strokeWidth="1" />
                )}
                {isMultiplayer && minimap?.players ? (
                  minimap.players.map((mp, mIdx) => (
                    <g key={mp.id || mIdx} transform={`translate(${mp.x}, ${mp.y})`}>
                      <circle r="8" fill={mp.color || '#3b82f6'} fillOpacity="0.35" />
                      <circle r="4.5" fill={mp.color || '#3b82f6'} stroke="#ffffff" strokeWidth="1.5" />
                    </g>
                  ))
                ) : (
                  <>
                    {minimap?.rival && (
                      <g transform={`translate(${minimap.rival.x}, ${minimap.rival.y})`}>
                        <circle r="8" fill="rgba(245, 184, 32, 0.35)" />
                        <circle r="4.5" fill="#f5b820" stroke="#ffffff" strokeWidth="1.5" />
                      </g>
                    )}
                    {minimap?.player && (
                      <g transform={`translate(${minimap.player.x}, ${minimap.player.y})`}>
                        <circle r="9" fill="rgba(0, 255, 136, 0.35)" />
                        <circle r="5" fill="#00FF88" stroke="#ffffff" strokeWidth="1.5" />
                      </g>
                    )}
                  </>
                )}
              </svg>
            </div>
          </div>

          {/* Right: Player Gauge Cards */}
          <div style={{ display: 'flex', gap: 16, alignItems: 'flex-end' }}>
            <PlayerGaugeCard p={p1} isCompact={false} />
            {isMultiplayer && p2 && <PlayerGaugeCard p={p2} isCompact={false} />}
          </div>
        </div>
      )}

      {/* Pause Modal Overlay */}
      {isPaused && (
        <div
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            width: '100%',
            height: '100%',
            background: 'rgba(15, 8, 8, 0.85)',
            backdropFilter: 'blur(8px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            pointerEvents: 'auto',
            zIndex: 60,
          }}
        >
          <div
            className="glass-panel"
            style={{
              padding: '36px 44px',
              borderRadius: 24,
              textAlign: 'center',
              maxWidth: 420,
              width: '90%',
              border: '2px solid rgba(255, 120, 50, 0.4)',
              boxShadow: '0 10px 40px rgba(255, 120, 50, 0.25)',
            }}
          >
            <h2 style={{ fontSize: '1.8rem', fontWeight: 900, color: '#fff', marginBottom: 8, letterSpacing: 1.5 }}>
              RACE PAUSED
            </h2>
            <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', marginBottom: 28 }}>
              {isMultiplayer ? 'Nitro Mayhem — 2-Player Grand Prix' : 'Nitro Mayhem — Canyon Drift Pass'}
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <button
                onClick={onTogglePause}
                className="arcade-btn arcade-btn-primary"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                  padding: '14px',
                  fontSize: '1rem',
                  fontWeight: 800,
                  background: 'linear-gradient(135deg, #ff7a22, #ea580c)',
                }}
              >
                <Play size={18} /> Resume Race
              </button>

              <button
                onClick={() => {
                  onResetVehicle();
                  onTogglePause();
                }}
                className="arcade-btn arcade-btn-secondary"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                  padding: '12px',
                }}
              >
                <RotateCcw size={16} /> Restart Track
              </button>

              {onExitToLobby && (
                <button
                  onClick={onExitToLobby}
                  className="arcade-btn arcade-btn-secondary"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 8,
                    padding: '12px',
                    borderColor: 'rgba(255, 51, 102, 0.4)',
                    color: '#FF3366',
                  }}
                >
                  <LogOut size={16} /> Exit to Lobby
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 3-2-1-GO Countdown Overlay */}
      {countdown && (
        <div
          style={{
            position: 'absolute',
            top: '40%',
            left: '50%',
            transform: 'translate(-50%, -50%)',
            pointerEvents: 'none',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 50,
          }}
        >
          <div
            style={{
              fontSize: countdown === 'GO!' ? '6.5rem' : '7.5rem',
              fontWeight: 900,
              color: countdown === 'GO!' ? '#00FF88' : '#FFD700',
              textShadow:
                countdown === 'GO!'
                  ? '0 0 40px #00FF88, 0 0 80px rgba(0, 255, 136, 0.6)'
                  : '0 0 40px #FFD700, 0 0 80px rgba(255, 120, 0, 0.6)',
              letterSpacing: 4,
              lineHeight: 1,
            }}
          >
            {countdown}
          </div>
          <div
            style={{
              fontSize: '1.1rem',
              fontWeight: 800,
              color: '#fff',
              letterSpacing: 2,
              marginTop: 12,
              textShadow: '0 2px 10px rgba(0,0,0,0.8)',
            }}
          >
            {countdown === 'GO!' ? 'RACE STARTED!' : 'GET READY'}
          </div>
        </div>
      )}

      {/* Race Finish Screen Overlay */}
      {raceState === 'FINISHED' && (
        <div
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            width: '100%',
            height: '100%',
            background: 'rgba(10, 5, 5, 0.88)',
            backdropFilter: 'blur(10px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            pointerEvents: 'auto',
            zIndex: 60,
          }}
        >
          <div
            className="glass-panel"
            style={{
              padding: '40px 48px',
              borderRadius: 24,
              textAlign: 'center',
              maxWidth: 520,
              width: '90%',
              border: '2px solid #ffd700',
              boxShadow: '0 0 50px rgba(255, 215, 0, 0.35)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 12 }}>
              <Trophy size={58} color="#ffd700" />
            </div>

            <h2
              style={{
                fontSize: '2.4rem',
                fontWeight: 900,
                color: '#ffd700',
                marginBottom: 6,
                letterSpacing: 2,
              }}
            >
              {isMultiplayer ? `${winner.avatar || '👑'} ${winner.name?.toUpperCase() || 'PLAYER 1'} WINS!` : 'VICTORY!'}
            </h2>

            <p style={{ color: 'var(--text-muted)', fontSize: '0.95rem', marginBottom: 24 }}>
              {isMultiplayer
                ? `${winner.name} took the checkered flag in 1st place!`
                : 'You dominated the canyon pass in 1st place!'}
            </p>

            {/* Results Grid */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: 12,
                marginBottom: 28,
              }}
            >
              <div className="glass-panel" style={{ padding: '12px', textAlign: 'center' }}>
                <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: 700 }}>
                  WINNER TIME
                </div>
                <div style={{ fontSize: '1.25rem', fontWeight: 900, color: '#00FF88', marginTop: 4 }}>
                  {raceTimeFormatted}
                </div>
              </div>

              <div className="glass-panel" style={{ padding: '12px', textAlign: 'center' }}>
                <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: 700 }}>
                  BEST LAP
                </div>
                <div style={{ fontSize: '1.25rem', fontWeight: 900, color: '#38bdf8', marginTop: 4 }}>
                  {winner.bestLapTimeFormatted || bestLapTimeFormatted || '--:--.--'}
                </div>
              </div>

              <div className="glass-panel" style={{ padding: '12px', textAlign: 'center' }}>
                <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: 700 }}>
                  CHAMPION
                </div>
                <div style={{ fontSize: '1.15rem', fontWeight: 900, color: winner.color || '#ffd700', marginTop: 4 }}>
                  {winner.name}
                </div>
              </div>

              <div className="glass-panel" style={{ padding: '12px', textAlign: 'center' }}>
                <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: 700 }}>
                  DRIFT SCORE
                </div>
                <div style={{ fontSize: '1.25rem', fontWeight: 900, color: '#ff7a22', marginTop: 4 }}>
                  {(winner.driftScore || driftScore).toLocaleString()}
                </div>
              </div>
            </div>

            {/* Actions */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <button
                onClick={onRestartRace}
                className="arcade-btn arcade-btn-primary"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                  padding: '14px',
                  fontSize: '1rem',
                  fontWeight: 800,
                  background: 'linear-gradient(135deg, #ff7a22, #ea580c)',
                }}
              >
                <RotateCcw size={18} /> Rematch / Restart Race
              </button>

              {onExitToLobby && (
                <button
                  onClick={onExitToLobby}
                  className="arcade-btn arcade-btn-secondary"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 8,
                    padding: '12px',
                    borderColor: 'rgba(255, 255, 255, 0.2)',
                  }}
                >
                  <LogOut size={16} /> Back to Lobby
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
