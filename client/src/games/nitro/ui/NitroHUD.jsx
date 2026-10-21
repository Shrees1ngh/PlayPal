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

function formatTime(seconds) {
  if (seconds === null || seconds === undefined || isNaN(seconds)) return '--:--.--';
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  const ms = Math.floor((seconds % 1) * 100);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(ms).padStart(2, '0')}`;
}

/**
 * 3D Track Radar Minimap with All Active Vehicle Dots
 */
function NitroMinimap({ minimap = {}, players = [] }) {
  const points = minimap?.points || [];
  if (points.length === 0) return null;

  const polylineStr = points.map((pt) => `${pt.x},${pt.y}`).join(' ');

  return (
    <div
      style={{
        width: 140,
        height: 140,
        background: 'rgba(10, 14, 24, 0.88)',
        border: '1px solid rgba(255, 255, 255, 0.16)',
        borderRadius: 18,
        padding: 8,
        boxShadow: '0 8px 24px rgba(0, 0, 0, 0.55)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        position: 'relative',
        pointerEvents: 'auto',
      }}
    >
      <svg width="100%" height="100%" viewBox="0 0 160 160" style={{ overflow: 'visible' }}>
        {/* Track Outline Background */}
        <polyline
          points={polylineStr}
          fill="none"
          stroke="rgba(255, 255, 255, 0.18)"
          strokeWidth="7"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {/* Track Glowing Centerline */}
        <polyline
          points={polylineStr}
          fill="none"
          stroke="rgba(0, 240, 255, 0.55)"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {/* Start Line Marker */}
        {points[0] && (
          <circle cx={points[0].x} cy={points[0].y} r="3" fill="#ffffff" />
        )}
        {/* Player Dots for All Active Cars */}
        {players.map((p) => {
          const coord = p.minimapCoord || { x: 80, y: 80 };
          const pColor = p.color || '#00F0FF';
          return (
            <g key={p.id || p.playerIndex}>
              <circle
                cx={coord.x}
                cy={coord.y}
                r="7"
                fill={pColor}
                opacity="0.4"
              />
              <circle
                cx={coord.x}
                cy={coord.y}
                r="4.5"
                fill={pColor}
                stroke="#ffffff"
                strokeWidth="1.5"
              />
            </g>
          );
        })}
      </svg>
    </div>
  );
}

/**
 * Compact Per-Player Card for Shared Camera Mode
 * Shows speed, nitro bar, lap, drift score, and player color badge.
 */
function SharedPlayerCard({ p, totalLaps = 3 }) {
  if (!p) return null;
  const speed = p.speedKmh || 0;
  const nitro = p.nitro ?? 100;
  const isNitroActive = p.isNitroActive || false;
  const themeColor = p.color || '#00F0FF';
  const is1st = p.racePosition === 1;

  return (
    <div
      style={{
        background: 'rgba(10, 14, 24, 0.88)',
        backdropFilter: 'blur(10px)',
        border: isNitroActive
          ? `2px solid ${themeColor}`
          : is1st
          ? '2px solid rgba(255, 215, 0, 0.65)'
          : '1px solid rgba(255, 255, 255, 0.16)',
        boxShadow: isNitroActive
          ? `0 0 20px ${themeColor}66`
          : '0 6px 20px rgba(0, 0, 0, 0.55)',
        borderRadius: 16,
        padding: '10px 14px',
        display: 'flex',
        flexDirection: 'column',
        gap: 6,
        minWidth: 150,
        flex: 1,
        pointerEvents: 'auto',
      }}
    >
      {/* Header: Position Badge, Avatar, Name */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span
            style={{
              fontSize: '0.72rem',
              fontWeight: 900,
              padding: '2px 6px',
              borderRadius: 6,
              background: is1st ? '#ffd700' : 'rgba(255, 255, 255, 0.14)',
              color: is1st ? '#000' : '#fff',
            }}
          >
            {p.racePosition === 1 ? '1ST' : p.racePosition === 2 ? '2ND' : p.racePosition === 3 ? '3RD' : `${p.racePosition}TH`}
          </span>
          <span style={{ fontSize: '1.05rem' }}>{p.avatar || '🏎️'}</span>
          <span
            style={{
              fontWeight: 800,
              fontSize: '0.82rem',
              color: themeColor,
              maxWidth: 75,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {p.name || `P${p.playerIndex}`}
          </span>
        </div>

        <span style={{ fontSize: '0.72rem', fontWeight: 800, color: 'var(--text-muted)' }}>
          L{p.lap}/{totalLaps}
        </span>
      </div>

      {/* Middle: Speed Readout & Drift/Finished Status */}
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 4 }}>
          <span
            className="mono"
            style={{
              fontSize: '1.7rem',
              fontWeight: 900,
              lineHeight: 1,
              color: isNitroActive ? themeColor : '#ffffff',
            }}
          >
            {speed}
          </span>
          <span style={{ fontSize: '0.68rem', fontWeight: 800, color: 'var(--text-muted)' }}>
            KM/H
          </span>
        </div>

        {p.finished ? (
          <span style={{ fontSize: '0.68rem', fontWeight: 900, color: 'var(--neon-green)', padding: '2px 6px', borderRadius: 4, background: 'rgba(0, 255, 128, 0.15)' }}>
            FINISH
          </span>
        ) : p.isDrifting && p.driftScore > 0 ? (
          <span style={{ fontSize: '0.68rem', fontWeight: 900, color: '#ff7a22' }}>
            +{p.driftScore}
          </span>
        ) : null}
      </div>

      {/* Nitro Bar */}
      <div
        style={{
          width: '100%',
          height: 5,
          borderRadius: 3,
          background: 'rgba(255, 255, 255, 0.12)',
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            width: `${nitro}%`,
            height: '100%',
            background: isNitroActive
              ? '#ffffff'
              : `linear-gradient(90deg, ${themeColor}88, ${themeColor})`,
            boxShadow: isNitroActive ? `0 0 8px ${themeColor}` : 'none',
            transition: 'width 0.1s linear',
          }}
        />
      </div>
    </div>
  );
}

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
 * Off-screen Player Edge Indicators for Shared Camera View
 * Displays color-coded perimeter arrows and P-number badges when a vehicle is out of frustum.
 */
function OffscreenIndicatorOverlay({ offscreen = [] }) {
  if (!offscreen || offscreen.length === 0) return null;

  return (
    <div
      style={{
        position: 'absolute',
        top: 0,
        left: 0,
        width: '100%',
        height: '100%',
        pointerEvents: 'none',
        zIndex: 25,
        overflow: 'hidden',
      }}
    >
      {offscreen.map((item) => {
        const leftPercent = (item.ndcX * 0.5 + 0.5) * 100;
        const topPercent = (-item.ndcY * 0.5 + 0.5) * 100;
        const color = item.color || '#00F0FF';
        const arrowAngle = item.angleDeg ?? 0;

        return (
          <div
            key={item.id || item.playerIndex}
            style={{
              position: 'absolute',
              left: `${leftPercent}%`,
              top: `${topPercent}%`,
              transform: 'translate(-50%, -50%)',
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              pointerEvents: 'none',
              animation: 'offscreenIndicatorPulse 0.9s ease-in-out infinite alternate',
            }}
          >
            <div
              style={{
                background: 'rgba(10, 14, 24, 0.92)',
                border: `2px solid ${color}`,
                boxShadow: `0 0 16px ${color}88, inset 0 0 10px ${color}33`,
                borderRadius: 14,
                padding: '4px 10px',
                display: 'flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <div
                style={{
                  transform: `rotate(${arrowAngle}deg)`,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill={color}>
                  <path d="M5 3l14 9-14 9V3z" />
                </svg>
              </div>
              <span
                style={{
                  color: '#ffffff',
                  fontWeight: 900,
                  fontSize: '0.8rem',
                  letterSpacing: 0.5,
                  textShadow: `0 0 8px ${color}`,
                }}
              >
                P{item.playerIndex}
              </span>
            </div>
          </div>
        );
      })}
      <style>{`
        @keyframes offscreenIndicatorPulse {
          0% { transform: translate(-50%, -50%) scale(0.96); opacity: 0.92; }
          100% { transform: translate(-50%, -50%) scale(1.06); opacity: 1; }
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
  onSelectFocusPlayer,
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

  const isSplitActive = isMultiplayer && (viewMode === 'split' || viewMode === 'vertical' || viewMode === 'horizontal') && playersTelem.length >= 2;
  const isSharedMode = (viewMode === 'shared' || telemetry.viewMode === 'shared') && (isMultiplayer || playersTelem.length > 1);

  const focusedPlayer = telemetry?.focusedPlayer;
  const activeFocusColor = focusedPlayer?.color || playerColor;

  // Leaderboard sorted strictly by racePosition ascending
  const sortedPlayers = [...playersTelem].sort((a, b) => a.racePosition - b.racePosition);

  // Results standings table (or fallback to sorted players)
  const finalStandings =
    telemetry.results && telemetry.results.length > 0
      ? telemetry.results
      : [...playersTelem].sort((a, b) => {
          if (a.finished && b.finished) return (a.finishTime || 0) - (b.finishTime || 0);
          if (a.finished) return -1;
          if (b.finished) return 1;
          return a.racePosition - b.racePosition;
        });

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
      <NitroSpeedVignette isBoosting={isNitroActive} boostColor={activeFocusColor} />

      {/* Off-screen Player Edge Indicators in Shared View */}
      {(viewMode === 'shared' || telemetry.viewMode === 'shared') && (
        <OffscreenIndicatorOverlay offscreen={telemetry.offscreen} />
      )}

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
            <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <div style={{ display: 'flex', gap: 3, background: 'rgba(10, 14, 24, 0.85)', padding: 3, borderRadius: 12, border: '1px solid rgba(255, 255, 255, 0.2)' }}>
                <button
                  onClick={() => onChangeViewMode('dedicated')}
                  title="Dedicated Fullscreen Mode: Follow Your Car"
                  style={{
                    background: (viewMode === 'dedicated' || viewMode === 'solo') ? 'var(--neon-cyan)' : 'transparent',
                    color: (viewMode === 'dedicated' || viewMode === 'solo') ? '#000' : 'var(--text-muted)',
                    border: 'none',
                    borderRadius: 8,
                    padding: '6px 10px',
                    cursor: 'pointer',
                    fontWeight: 800,
                    fontSize: '0.75rem',
                  }}
                >
                  MY CAR
                </button>
                <button
                  onClick={() => onChangeViewMode('shared')}
                  title="Shared Screen Mode: All Cars Framed (Party TV)"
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
                  title="Split Screen Mode: Local 1-Monitor Split"
                  style={{
                    background: (viewMode === 'split' || viewMode === 'vertical' || viewMode === 'horizontal') ? 'var(--neon-cyan)' : 'transparent',
                    color: (viewMode === 'split' || viewMode === 'vertical' || viewMode === 'horizontal') ? '#000' : 'var(--text-muted)',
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

              {/* Multi-Car Focus Selector */}
              {playersTelem.length >= 2 && onSelectFocusPlayer && (
                <div style={{ display: 'flex', gap: 3, background: 'rgba(10, 14, 24, 0.85)', padding: 3, borderRadius: 12, border: '1px solid rgba(255, 255, 255, 0.2)' }}>
                  {playersTelem.map((p, idx) => {
                    const isFocused = (telemetry.focusVehicleIndex ?? (isOwner ? 0 : 1)) === idx;
                    return (
                      <button
                        key={p.id}
                        onClick={() => onSelectFocusPlayer(idx)}
                        title={`Focus camera and telemetry on ${p.name}`}
                        style={{
                          background: isFocused ? p.color : 'transparent',
                          color: isFocused ? '#000' : p.color,
                          border: isFocused ? 'none' : `1px solid ${p.color}45`,
                          borderRadius: 8,
                          padding: '5px 9px',
                          cursor: 'pointer',
                          fontWeight: 800,
                          fontSize: '0.72rem',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 4,
                          transition: 'all 0.15s ease',
                        }}
                      >
                        <span>{p.avatar || '🏎️'}</span>
                        <span>P{p.playerIndex}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Pause / Menu Button (Owner only) */}
          {isOwner && (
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
          )}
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

        {/* Finished Banner with Full Standings Results Table */}
        {raceState === 'FINISHED' && (
          <div
            className="glass-panel"
            style={{
              padding: '28px 36px',
              borderRadius: 24,
              textAlign: 'center',
              border: '2px solid #ffd700',
              boxShadow: '0 0 50px rgba(255, 215, 0, 0.4)',
              background: 'rgba(10, 14, 24, 0.96)',
              pointerEvents: 'auto',
              maxWidth: 620,
              width: '92%',
              maxHeight: '85vh',
              overflowY: 'auto',
            }}
          >
            <Trophy size={48} color="#ffd700" style={{ margin: '0 auto 10px' }} />
            <h2 style={{ fontSize: '2.4rem', fontWeight: 900, color: '#fff', marginBottom: 4 }}>
              RACE FINISHED!
            </h2>
            <p style={{ color: 'var(--text-muted)', fontSize: '0.95rem', marginBottom: 20 }}>
              Official Final Standings & Results
            </p>

            {/* Full Standings Table */}
            <div style={{ width: '100%', marginBottom: 24, overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid rgba(255, 255, 255, 0.16)', fontSize: '0.74rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 0.8 }}>
                    <th style={{ padding: '8px 12px' }}>POS</th>
                    <th style={{ padding: '8px 12px' }}>DRIVER</th>
                    <th style={{ padding: '8px 12px' }}>TOTAL TIME</th>
                    <th style={{ padding: '8px 12px' }}>BEST LAP</th>
                    <th style={{ padding: '8px 12px', textAlign: 'right' }}>DRIFT</th>
                  </tr>
                </thead>
                <tbody>
                  {finalStandings.map((r, idx) => {
                    const isWinner = r.position === 1 || idx === 0;
                    return (
                      <tr
                        key={r.id || idx}
                        style={{
                          borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
                          background: isWinner ? 'rgba(255, 215, 0, 0.08)' : 'transparent',
                        }}
                      >
                        <td style={{ padding: '10px 12px', fontWeight: 900, color: isWinner ? '#ffd700' : '#fff' }}>
                          {r.position || idx + 1}
                        </td>
                        <td style={{ padding: '10px 12px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <span style={{ fontSize: '1.15rem' }}>{r.avatar || '🏎️'}</span>
                            <span style={{ fontWeight: 800, color: r.color || '#fff' }}>{r.name}</span>
                          </div>
                        </td>
                        <td style={{ padding: '10px 12px', fontFamily: 'monospace', fontWeight: 700, color: '#cbd5e1' }}>
                          {r.finishTime ? formatTime(r.finishTime) : r.finished ? formatTime(r.finishTime) : 'DNF'}
                        </td>
                        <td style={{ padding: '10px 12px', fontFamily: 'monospace', color: 'var(--neon-green)' }}>
                          {r.bestLap ? formatTime(r.bestLap) : '--:--.--'}
                        </td>
                        <td style={{ padding: '10px 12px', textAlign: 'right', fontWeight: 700, color: '#ff7a22' }}>
                          +{r.driftScore || 0}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {isOwner ? (
              <div style={{ display: 'flex', gap: 14, justifyContent: 'center' }}>
                <button onClick={onRestartRace} className="arcade-btn arcade-btn-primary">
                  <RotateCcw size={16} /> Race Again
                </button>
                {onExitToLobby && (
                  <button onClick={onExitToLobby} className="arcade-btn arcade-btn-secondary">
                    Back to Lobby
                  </button>
                )}
              </div>
            ) : (
              <div style={{ textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.9rem', fontStyle: 'italic', padding: '8px 0' }}>
                Waiting for host to restart or choose next game...
              </div>
            )}
          </div>
        )}
      </div>

      {/* Bottom Section: Split Screen Multi-Cards OR Shared View Per-Player Cards OR Solo Forza Cockpit Cluster */}
      {isSplitActive ? (
        /* Split Screen Multiple Viewport HUD Cards */
        <div style={{ display: 'grid', gridTemplateColumns: `repeat(${playersTelem.length}, 1fr)`, gap: 16 }}>
          {playersTelem.map((p) => (
            <ViewportHUDCard key={p.id} p={p} isMini={playersTelem.length > 2} />
          ))}
        </div>
      ) : isSharedMode ? (
        /* 3) Shared Party Screen: Minimap + Standings + Compact Per-Player Cards */
        <div style={{ display: 'flex', gap: 16, alignItems: 'flex-end', width: '100%' }}>
          {/* Left: Minimap with all car dots */}
          <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
            <NitroMinimap minimap={telemetry.minimap} players={playersTelem} />
            <div
              className="glass-panel"
              style={{
                padding: '12px 18px',
                borderRadius: 18,
                background: 'rgba(10, 14, 24, 0.85)',
                border: '1px solid rgba(255, 255, 255, 0.15)',
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
                pointerEvents: 'auto',
              }}
            >
              <div style={{ fontSize: '0.65rem', color: 'var(--text-muted)', fontWeight: 800, textTransform: 'uppercase' }}>
                STANDINGS
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                {sortedPlayers.slice(0, 4).map((p) => (
                  <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.78rem' }}>
                    <span style={{ fontWeight: 800, color: p.racePosition === 1 ? '#ffd700' : '#cbd5e1', minWidth: 16 }}>
                      {p.racePosition}.
                    </span>
                    <span style={{ color: p.color, fontWeight: 700, maxWidth: 85, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {p.name}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Right: Per-Player Cards for all connected players (up to 4) */}
          <div style={{ display: 'flex', gap: 12, flex: 1, minWidth: 0 }}>
            {sortedPlayers.slice(0, 4).map((p) => (
              <SharedPlayerCard key={p.id} p={p} totalLaps={totalLaps} />
            ))}
          </div>
        </div>
      ) : (
        /* Single Screen / Solo Mode Speedometer Cluster */
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', width: '100%' }}>
          {/* Left: Minimap & Position / Leaderboard */}
          <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
            <NitroMinimap minimap={telemetry.minimap} players={playersTelem} />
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
                {sortedPlayers.slice(0, 4).map((p) => (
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

          {/* Right: Modern Forza Horizon Speedometer Cluster (Solo Mode) */}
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
              {focusedPlayer && isMultiplayer && (
                <span
                  style={{
                    fontSize: '0.75rem',
                    fontWeight: 800,
                    padding: '2px 8px',
                    borderRadius: 6,
                    background: `${activeFocusColor}22`,
                    border: `1px solid ${activeFocusColor}60`,
                    color: activeFocusColor,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 4,
                  }}
                >
                  <span>{focusedPlayer.avatar || '🏎️'}</span>
                  <span>{focusedPlayer.name}</span>
                </span>
              )}
              <span
                style={{
                  fontSize: '0.75rem',
                  fontWeight: 900,
                  letterSpacing: 1,
                  padding: '2px 8px',
                  borderRadius: 6,
                  background: isNitroActive
                    ? activeFocusColor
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
                  color: isNitroActive ? activeFocusColor : isDrifting ? '#ffba42' : '#ffffff',
                  textShadow: isNitroActive
                    ? `0 0 25px ${activeFocusColor}`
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

            {isOwner ? (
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
            ) : (
              <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', fontStyle: 'italic', margin: '16px 0' }}>
                Game paused by host screen. Waiting for host to resume...
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
