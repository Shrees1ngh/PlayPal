import React, { useState } from 'react';
import {
  Play,
  RotateCcw,
  LogOut,
  Zap,
  Trophy,
  Flag,
  Clock,
  Camera,
  Columns,
  Rows,
  Maximize2,
  CheckCircle,
} from 'lucide-react';

/**
 * High-Speed Motion Vignette & Boost Glow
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
        boxShadow: `inset 0 0 100px 30px ${boostColor}44, inset 0 0 180px 60px rgba(0, 150, 255, 0.25)`,
        animation: 'nitroPulse 0.3s ease-in-out infinite alternate',
      }}
    >
      <style>{`
        @keyframes nitroPulse {
          0% { filter: contrast(1.08) brightness(1.04); }
          100% { filter: contrast(1.2) brightness(1.12); }
        }
      `}</style>
    </div>
  );
}

/**
 * Compact Viewport HUD Card for Split Screen (P1, P2, P3, P4)
 */
function ViewportHUDCard({ p, isMini = false }) {
  if (!p) return null;
  const speed = p.speedKmh || 0;
  const nitro = p.nitro ?? 100;
  const isNitroActive = p.isNitroActive || false;
  const themeColor = p.color || '#00F0FF';
  const is1st = p.racePosition === 1;

  return (
    <div
      style={{
        background: 'rgba(10, 14, 24, 0.85)',
        backdropFilter: 'blur(8px)',
        border: isNitroActive ? `2px solid ${themeColor}` : '1px solid rgba(255, 255, 255, 0.16)',
        boxShadow: isNitroActive ? `0 0 20px ${themeColor}66` : '0 4px 20px rgba(0, 0, 0, 0.6)',
        borderRadius: 14,
        padding: isMini ? '8px 12px' : '10px 16px',
        display: 'flex',
        alignItems: 'center',
        gap: isMini ? 12 : 16,
        pointerEvents: 'auto',
      }}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span style={{ fontSize: isMini ? '1.0rem' : '1.2rem' }}>{p.avatar || '🏎️'}</span>
          <span style={{ fontWeight: 900, fontSize: '0.85rem', color: themeColor }}>
            {p.name || 'Player'}
          </span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span
            style={{
              fontSize: '0.7rem',
              fontWeight: 900,
              padding: '1px 6px',
              borderRadius: 4,
              background: is1st ? 'rgba(255, 215, 0, 0.2)' : 'rgba(255, 255, 255, 0.1)',
              color: is1st ? '#ffd700' : '#cbd5e1',
            }}
          >
            {is1st ? '1ST' : `${p.racePosition}TH`}
          </span>
          <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
            L{p.lap || 1}/3
          </span>
        </div>
      </div>

      <div style={{ textAlign: 'right' }}>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 2, justifyContent: 'flex-end' }}>
          <span
            style={{
              fontSize: isMini ? '1.8rem' : '2.2rem',
              fontWeight: 900,
              lineHeight: 1,
              fontVariantNumeric: 'tabular-nums',
              color: isNitroActive ? themeColor : '#fff',
            }}
          >
            {speed}
          </span>
          <span style={{ fontSize: '0.7rem', fontWeight: 800, color: 'var(--text-muted)' }}>
            KM/H
          </span>
        </div>
        {/* Mini Nitro Bar */}
        <div
          style={{
            width: isMini ? 60 : 80,
            height: 4,
            background: 'rgba(255, 255, 255, 0.12)',
            borderRadius: 2,
            overflow: 'hidden',
            marginTop: 4,
          }}
        >
          <div
            style={{
              width: `${nitro}%`,
              height: '100%',
              background: isNitroActive
                ? '#fff'
                : 'linear-gradient(90deg, #00F0FF, #0088ff)',
              transition: 'width 0.1s linear',
            }}
          />
        </div>
      </div>
    </div>
  );
}

/**
 * Modern Motorsport Racing HUD
 */
export default function NitroHUD({
  telemetry = {},
  isPaused = false,
  onTogglePause,
  onResetVehicle,
  onRestartRace,
  onExitToLobby,
  playerColor = '#00F0FF',
  onChangeViewMode,
  onChangeCameraMode,
  viewMode = 'shared',
  cameraMode = 'chase',
  players = [],
  isOwner = true,
}) {
  const [showMinimap, setShowMinimap] = useState(true);

  const speed = telemetry.speedKmh || 0;
  const nitro = telemetry.nitro ?? 100;
  const isNitroActive = telemetry.isNitroActive || false;
  const isReversing = telemetry.isReversing || false;
  const isDrifting = telemetry.isDrifting || false;
  const driftScore = telemetry.driftScore || 0;
  const driftMultiplier = telemetry.driftMultiplier || 1.0;
  const racePosition = telemetry.racePosition || 1;
  const currentLap = telemetry.lap || 1;
  const totalLaps = telemetry.totalLaps || 3;
  const countdown = telemetry.countdown;
  const raceState = telemetry.raceState || 'COUNTDOWN';
  const isMultiplayer = telemetry.isMultiplayer || false;
  const playersTelem = telemetry.playersTelemetry || [];
  const steerInputVal = Number(telemetry.steerInput ?? 0);

  const isSplitActive = isMultiplayer && viewMode !== 'shared' && playersTelem.length >= 2;

  // Gear indicator (D / R / BOOST)
  let gearText = 'D';
  if (isReversing) gearText = 'R';
  else if (isNitroActive) gearText = 'NITRO';
  else if (speed === 0) gearText = 'N';

  return (
    <div
      style={{
        position: 'absolute',
        top: 0,
        left: 0,
        width: '100%',
        height: '100%',
        pointerEvents: 'none',
        zIndex: 10,
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        padding: 24,
        boxSizing: 'border-box',
        fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, sans-serif",
      }}
    >
      <NitroSpeedVignette isBoosting={isNitroActive} boostColor={playerColor} />

      {/* Top Bar: Timing, Leaderboard, Camera, and Menu */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', width: '100%' }}>
        {/* Left: Lap Count and Race Timing */}
        <div style={{ display: 'flex', gap: 12 }}>
          <div
            className="glass-panel"
            style={{
              padding: '10px 18px',
              borderRadius: 14,
              display: 'flex',
              alignItems: 'center',
              gap: 14,
              background: 'rgba(10, 14, 24, 0.85)',
              border: '1px solid rgba(255, 255, 255, 0.15)',
              pointerEvents: 'auto',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Flag size={18} color="var(--neon-cyan)" />
              <div>
                <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)', fontWeight: 800, textTransform: 'uppercase' }}>
                  LAP
                </span>
                <div style={{ fontSize: '1.25rem', fontWeight: 900, color: '#fff', lineHeight: 1 }}>
                  {currentLap} <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>/ {totalLaps}</span>
                </div>
              </div>
            </div>

            <div style={{ width: 1, height: 28, background: 'rgba(255, 255, 255, 0.12)' }} />

            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Clock size={18} color="#ffd700" />
              <div>
                <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)', fontWeight: 800, textTransform: 'uppercase' }}>
                  TIME
                </span>
                <div className="mono" style={{ fontSize: '1.15rem', fontWeight: 900, color: '#fff', lineHeight: 1 }}>
                  {telemetry.raceTimeFormatted || '00:00.00'}
                </div>
              </div>
            </div>

            {telemetry.bestLapTimeFormatted && telemetry.bestLapTimeFormatted !== '--:--.--' && (
              <>
                <div style={{ width: 1, height: 28, background: 'rgba(255, 255, 255, 0.12)' }} />
                <div>
                  <span style={{ fontSize: '0.68rem', color: 'var(--neon-green)', fontWeight: 800, textTransform: 'uppercase' }}>
                    BEST
                  </span>
                  <div className="mono" style={{ fontSize: '1.05rem', fontWeight: 800, color: 'var(--neon-green)', lineHeight: 1 }}>
                    {telemetry.bestLapTimeFormatted}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>

        {/* Right Controls: Camera Mode Switcher, Split Screen Toggle, and Pause */}
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', pointerEvents: 'auto' }}>
          {/* Camera Mode Toggle Button */}
          {onChangeCameraMode && (
            <button
              onClick={() => {
                const nextMode = cameraMode === 'chase' ? 'hood' : cameraMode === 'hood' ? 'bumper' : 'chase';
                onChangeCameraMode(nextMode);
              }}
              title="Change Camera View (C)"
              className="arcade-btn arcade-btn-secondary"
              style={{
                padding: '8px 14px',
                borderRadius: 12,
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                fontSize: '0.82rem',
                fontWeight: 800,
                background: 'rgba(10, 14, 24, 0.85)',
                border: '1px solid rgba(255, 255, 255, 0.2)',
              }}
            >
              <Camera size={15} color="var(--neon-cyan)" />
              <span style={{ textTransform: 'uppercase', letterSpacing: 0.5 }}>
                {cameraMode}
              </span>
            </button>
          )}

          {/* Party Multiplayer View Toggle */}
          {isMultiplayer && onChangeViewMode && (
            <div style={{ display: 'flex', gap: 4, background: 'rgba(10, 14, 24, 0.85)', padding: 3, borderRadius: 12, border: '1px solid rgba(255, 255, 255, 0.2)' }}>
              <button
                onClick={() => onChangeViewMode('shared')}
                title="Shared Screen Mode"
                style={{
                  background: viewMode === 'shared' ? 'var(--neon-cyan)' : 'transparent',
                  color: viewMode === 'shared' ? '#000' : 'var(--text-muted)',
                  border: 'none',
                  borderRadius: 8,
                  padding: '6px 10px',
                  cursor: 'pointer',
                  fontWeight: 800,
                  fontSize: '0.75rem',
                }}
              >
                SHARED
              </button>
              <button
                onClick={() => onChangeViewMode('split')}
                title="Split Screen Mode"
                style={{
                  background: viewMode !== 'shared' ? 'var(--neon-cyan)' : 'transparent',
                  color: viewMode !== 'shared' ? '#000' : 'var(--text-muted)',
                  border: 'none',
                  borderRadius: 8,
                  padding: '6px 10px',
                  cursor: 'pointer',
                  fontWeight: 800,
                  fontSize: '0.75rem',
                }}
              >
                SPLIT
              </button>
            </div>
          )}

          {/* Pause / Menu Button */}
          <button
            onClick={onTogglePause}
            className="arcade-btn arcade-btn-secondary"
            style={{
              padding: '8px 14px',
              borderRadius: 12,
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              fontSize: '0.82rem',
              fontWeight: 800,
              background: 'rgba(10, 14, 24, 0.85)',
              border: '1px solid rgba(255, 255, 255, 0.2)',
            }}
          >
            MENU
          </button>
        </div>
      </div>

      {/* Center: Race Countdown, Drift Score Banner, or Race Finish */}
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', pointerEvents: 'none' }}>
        {/* Countdown */}
        {countdown && (
          <div
            style={{
              fontSize: 'clamp(5rem, 12vw, 8rem)',
              fontWeight: 900,
              fontStyle: 'italic',
              color: countdown === 'GO!' ? 'var(--neon-green)' : '#ffffff',
              textShadow: countdown === 'GO!'
                ? '0 0 50px rgba(0, 255, 128, 0.8), 0 0 100px rgba(0, 255, 128, 0.5)'
                : '0 0 40px rgba(255, 255, 255, 0.7)',
              letterSpacing: 4,
              animation: 'countdownPop 0.5s cubic-bezier(0.16, 1, 0.3, 1)',
            }}
          >
            {countdown}
            <style>{`
              @keyframes countdownPop {
                0% { transform: scale(0.6); opacity: 0; }
                50% { transform: scale(1.15); opacity: 1; }
                100% { transform: scale(1); opacity: 1; }
              }
            `}</style>
          </div>
        )}

        {/* Drift Score Readout */}
        {isDrifting && driftScore > 0 && !countdown && (
          <div
            style={{
              background: 'rgba(10, 14, 24, 0.85)',
              border: '2px solid #ff7a22',
              boxShadow: '0 0 25px rgba(255, 122, 34, 0.5)',
              borderRadius: 20,
              padding: '8px 24px',
              display: 'flex',
              alignItems: 'center',
              gap: 12,
              animation: 'driftPop 0.2s ease-out',
            }}
          >
            <span style={{ fontSize: '1.1rem', fontWeight: 900, color: '#ff7a22', letterSpacing: 1 }}>
              DRIFT
            </span>
            <span className="mono" style={{ fontSize: '1.6rem', fontWeight: 900, color: '#fff' }}>
              +{driftScore}
            </span>
            {driftMultiplier > 1.0 && (
              <span
                style={{
                  fontSize: '0.85rem',
                  fontWeight: 900,
                  color: '#ffd700',
                  padding: '2px 8px',
                  borderRadius: 6,
                  background: 'rgba(255, 215, 0, 0.18)',
                }}
              >
                {driftMultiplier}X
              </span>
            )}
            <style>{`
              @keyframes driftPop {
                0% { transform: scale(0.9); }
                100% { transform: scale(1); }
              }
            `}</style>
          </div>
        )}

        {/* Finished Banner */}
        {raceState === 'FINISHED' && (
          <div
            className="glass-panel"
            style={{
              padding: '24px 44px',
              borderRadius: 24,
              textAlign: 'center',
              border: '2px solid #ffd700',
              boxShadow: '0 0 50px rgba(255, 215, 0, 0.4)',
              background: 'rgba(10, 14, 24, 0.95)',
              pointerEvents: 'auto',
            }}
          >
            <Trophy size={48} color="#ffd700" style={{ margin: '0 auto 12px' }} />
            <h2 style={{ fontSize: '2.4rem', fontWeight: 900, color: '#fff', marginBottom: 6 }}>
              RACE FINISHED!
            </h2>
            <p style={{ color: 'var(--text-muted)', fontSize: '1.05rem', marginBottom: 20 }}>
              Final Position: <strong style={{ color: racePosition === 1 ? '#ffd700' : 'var(--neon-cyan)' }}>
                {racePosition === 1 ? '1ST PLACE' : `${racePosition}TH PLACE`}
              </strong>
            </p>
            <div style={{ display: 'flex', gap: 12, justifyContent: 'center' }}>
              <button onClick={onRestartRace} className="arcade-btn arcade-btn-primary">
                <RotateCcw size={16} /> Race Again
              </button>
              {onExitToLobby && (
                <button onClick={onExitToLobby} className="arcade-btn arcade-btn-secondary">
                  Back to Lobby
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Bottom Section: Split Screen Multi-Cards OR Master Forza Cockpit Cluster */}
      {isSplitActive ? (
        /* Split Screen Multiple Viewport HUD Cards */
        <div style={{ display: 'grid', gridTemplateColumns: `repeat(${playersTelem.length}, 1fr)`, gap: 16 }}>
          {playersTelem.map((p) => (
            <ViewportHUDCard key={p.id} p={p} isMini={playersTelem.length > 2} />
          ))}
        </div>
      ) : (
        /* Single Screen / Shared Party Screen Speedometer Cluster */
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', width: '100%' }}>
          {/* Left: Position & Leaderboard Preview */}
          <div
            className="glass-panel"
            style={{
              padding: '12px 20px',
              borderRadius: 18,
              background: 'rgba(10, 14, 24, 0.85)',
              border: '1px solid rgba(255, 255, 255, 0.15)',
              display: 'flex',
              alignItems: 'center',
              gap: 16,
              pointerEvents: 'auto',
            }}
          >
            <div style={{ textAlign: 'center' }}>
              <div style={{ fontSize: '0.65rem', color: 'var(--text-muted)', fontWeight: 800, textTransform: 'uppercase' }}>
                POS
              </div>
              <div
                style={{
                  fontSize: '2.4rem',
                  fontWeight: 900,
                  lineHeight: 1,
                  color: racePosition === 1 ? '#ffd700' : '#fff',
                }}
              >
                {racePosition}
                <span style={{ fontSize: '0.9rem', color: 'var(--text-muted)' }}>
                  /{playersTelem.length || 1}
                </span>
              </div>
            </div>

            <div style={{ width: 1, height: 36, background: 'rgba(255, 255, 255, 0.12)' }} />

            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              {playersTelem.slice(0, 3).map((p) => (
                <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.8rem' }}>
                  <span style={{ fontWeight: 800, color: p.racePosition === 1 ? '#ffd700' : '#cbd5e1', minWidth: 20 }}>
                    {p.racePosition}.
                  </span>
                  <span style={{ color: p.color, fontWeight: 700, maxWidth: 90, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {p.name}
                  </span>
                  <span style={{ color: 'var(--text-muted)', fontSize: '0.72rem' }}>
                    {p.speedKmh} km/h
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Center: Real-time Steering Input Telemetry Gauge */}
          <div
            className="glass-panel"
            style={{
              padding: '10px 22px',
              borderRadius: 18,
              background: 'rgba(10, 14, 24, 0.85)',
              border: '1px solid rgba(255, 255, 255, 0.16)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 5,
              minWidth: 200,
              boxShadow: '0 8px 24px rgba(0, 0, 0, 0.45)',
              pointerEvents: 'auto',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%', fontSize: '0.66rem', fontWeight: 900, letterSpacing: 0.8 }}>
              <span style={{ color: 'var(--text-muted)' }}>STEER TELEMETRY</span>
              <span
                style={{
                  color: Math.abs(steerInputVal) > 0.04 ? playerColor : '#94a3b8',
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {Math.abs(steerInputVal) <= 0.04
                  ? 'CENTERED'
                  : steerInputVal > 0
                  ? `RIGHT ${Math.round(steerInputVal * 100)}%`
                  : `LEFT ${Math.round(Math.abs(steerInputVal) * 100)}%`}
              </span>
            </div>
            {/* Horizontal Track with Center Marker */}
            <div
              style={{
                width: '100%',
                height: 10,
                borderRadius: 5,
                background: 'rgba(255, 255, 255, 0.08)',
                position: 'relative',
                overflow: 'hidden',
                border: '1px solid rgba(255, 255, 255, 0.1)',
              }}
            >
              {/* Center Line Marker */}
              <div
                style={{
                  position: 'absolute',
                  left: '50%',
                  top: 0,
                  bottom: 0,
                  width: 2,
                  marginLeft: -1,
                  background: 'rgba(255, 255, 255, 0.4)',
                  zIndex: 3,
                }}
              />
              {/* Deflection Fill Bar */}
              <div
                style={{
                  position: 'absolute',
                  top: 0,
                  bottom: 0,
                  left: steerInputVal >= 0 ? '50%' : `${50 + steerInputVal * 50}%`,
                  width: `${Math.abs(steerInputVal) * 50}%`,
                  background: steerInputVal > 0
                    ? `linear-gradient(90deg, ${playerColor}88, ${playerColor})`
                    : `linear-gradient(270deg, ${playerColor}88, ${playerColor})`,
                  boxShadow: `0 0 12px ${playerColor}`,
                  borderRadius: 2,
                  transition: 'all 0.04s ease-out',
                }}
              />
            </div>
          </div>

          {/* Right: Modern Forza Horizon Speedometer Cluster */}
          <div
            className="glass-panel"
            style={{
              padding: '16px 28px',
              borderRadius: 24,
              background: 'rgba(10, 14, 24, 0.88)',
              border: isNitroActive
                ? `2px solid ${playerColor}`
                : isDrifting
                ? '2px solid #ff7a22'
                : '1px solid rgba(255, 255, 255, 0.16)',
              boxShadow: isNitroActive
                ? `0 0 35px ${playerColor}66`
                : isDrifting
                ? '0 0 30px rgba(255, 122, 34, 0.4)'
                : '0 8px 32px rgba(0, 0, 0, 0.5)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'flex-end',
              minWidth: 220,
              pointerEvents: 'auto',
            }}
          >
            {/* Gear & Status Tag */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 2 }}>
              <span
                style={{
                  fontSize: '0.75rem',
                  fontWeight: 900,
                  letterSpacing: 1,
                  padding: '2px 8px',
                  borderRadius: 6,
                  background: isNitroActive
                    ? playerColor
                    : isReversing
                    ? '#ff0055'
                    : 'rgba(255, 255, 255, 0.1)',
                  color: isNitroActive ? '#000' : '#fff',
                }}
              >
                {gearText}
              </span>
            </div>

            {/* Huge Digital Speed Readout */}
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
              <span
                style={{
                  fontSize: '4.6rem',
                  fontWeight: 900,
                  lineHeight: 0.95,
                  fontVariantNumeric: 'tabular-nums',
                  color: isNitroActive ? playerColor : isDrifting ? '#ffba42' : '#ffffff',
                  textShadow: isNitroActive
                    ? `0 0 25px ${playerColor}`
                    : '0 4px 16px rgba(0, 0, 0, 0.6)',
                }}
              >
                {speed}
              </span>
              <span style={{ fontSize: '1.05rem', fontWeight: 900, color: 'var(--text-muted)' }}>
                KM/H
              </span>
            </div>

            {/* Horizontal Nitro Meter */}
            <div style={{ width: '100%', marginTop: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                <span style={{ fontSize: '0.68rem', fontWeight: 900, color: 'var(--neon-cyan)', letterSpacing: 1, display: 'flex', alignItems: 'center', gap: 4 }}>
                  <Zap size={12} color="var(--neon-cyan)" /> NITRO
                </span>
                <span className="mono" style={{ fontSize: '0.72rem', fontWeight: 800, color: 'var(--text-muted)' }}>
                  {nitro}%
                </span>
              </div>
              <div
                style={{
                  width: '100%',
                  height: 6,
                  borderRadius: 3,
                  background: 'rgba(255, 255, 255, 0.12)',
                  overflow: 'hidden',
                  position: 'relative',
                }}
              >
                {/* 25% lockout marker */}
                <div
                  style={{
                    position: 'absolute',
                    left: '25%',
                    top: 0,
                    bottom: 0,
                    width: 2,
                    background: 'rgba(255, 255, 255, 0.3)',
                    zIndex: 2,
                  }}
                />
                <div
                  style={{
                    width: `${nitro}%`,
                    height: '100%',
                    background: isNitroActive
                      ? '#ffffff'
                      : nitro < 25
                      ? '#ff4444'
                      : 'linear-gradient(90deg, #00F0FF, #0088ff)',
                    boxShadow: isNitroActive ? '0 0 10px #fff' : 'none',
                    transition: 'width 0.1s linear',
                  }}
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Pause Menu Modal Overlay */}
      {isPaused && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(5, 8, 16, 0.88)',
            backdropFilter: 'blur(10px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 50,
            pointerEvents: 'auto',
          }}
        >
          <div
            className="glass-panel"
            style={{
              maxWidth: 420,
              width: '100%',
              padding: 36,
              borderRadius: 24,
              border: '2px solid var(--neon-cyan)',
              boxShadow: '0 20px 60px rgba(0, 0, 0, 0.8), 0 0 35px rgba(0, 240, 255, 0.25)',
              textAlign: 'center',
            }}
          >
            <h2 style={{ fontSize: '2.0rem', fontWeight: 900, marginBottom: 8, letterSpacing: 1 }}>
              GAME PAUSED
            </h2>
            <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', marginBottom: 28 }}>
              PlayPal Nitro — Canyon Drift
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <button
                onClick={onTogglePause}
                className="arcade-btn arcade-btn-primary"
                style={{ width: '100%', justifyContent: 'center' }}
              >
                <Play size={18} /> Resume Race
              </button>

              <button
                onClick={() => {
                  onResetVehicle();
                  onTogglePause();
                }}
                className="arcade-btn arcade-btn-secondary"
                style={{ width: '100%', justifyContent: 'center' }}
              >
                <RotateCcw size={18} /> Reset Car on Road (R)
              </button>

              <button
                onClick={() => {
                  onRestartRace();
                  onTogglePause();
                }}
                className="arcade-btn arcade-btn-secondary"
                style={{ width: '100%', justifyContent: 'center' }}
              >
                <Flag size={18} /> Restart Race
              </button>

              {onExitToLobby && (
                <button
                  onClick={onExitToLobby}
                  className="arcade-btn"
                  style={{
                    width: '100%',
                    justifyContent: 'center',
                    background: 'rgba(255, 51, 102, 0.15)',
                    border: '1px solid var(--neon-pink)',
                    color: 'var(--neon-pink)',
                    marginTop: 8,
                  }}
                >
                  <LogOut size={18} /> Return to Lobby
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
