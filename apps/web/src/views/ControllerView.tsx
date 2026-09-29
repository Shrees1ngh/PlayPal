import React, { useEffect, useState } from 'react';
import { getSocket } from '../socket';
import type { PlayerJoinSuccessPayload, ErrorPayload } from '@playpal/shared';

const STORAGE_KEYS = {
  TOKEN: 'playpal_reconnect_token',
  ROOM: 'playpal_room_code',
  NAME: 'playpal_player_name',
  PLAYER_ID: 'playpal_player_id'
};

export const ControllerView: React.FC = () => {
  // Query param prefill
  const queryParams = new URLSearchParams(window.location.search);
  const codeFromUrl = (queryParams.get('code') || '').toUpperCase();

  const [name, setName] = useState(() => localStorage.getItem(STORAGE_KEYS.NAME) || '');
  const [code, setCode] = useState(() => codeFromUrl || localStorage.getItem(STORAGE_KEYS.ROOM) || '');
  const [joinedSession, setJoinedSession] = useState<PlayerJoinSuccessPayload | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isConnected, setIsConnected] = useState(false);

  useEffect(() => {
    const socket = getSocket();

    function onConnect() {
      setIsConnected(true);
      // If we have saved session info in localStorage, attempt reconnection
      const savedToken = localStorage.getItem(STORAGE_KEYS.TOKEN);
      const savedRoom = localStorage.getItem(STORAGE_KEYS.ROOM);
      const targetRoom = (codeFromUrl || savedRoom || '').toUpperCase();

      if (savedToken && targetRoom && (!codeFromUrl || codeFromUrl === savedRoom)) {
        setIsSubmitting(true);
        socket.emit('player:reconnect', {
          code: targetRoom,
          reconnectToken: savedToken
        });
      }
    }

    function onDisconnect() {
      setIsConnected(false);
    }

    function onJoinSuccess(payload: PlayerJoinSuccessPayload) {
      setIsSubmitting(false);
      setErrorMsg(null);
      setJoinedSession(payload);

      // Persist reconnect token to localStorage
      localStorage.setItem(STORAGE_KEYS.TOKEN, payload.reconnectToken);
      localStorage.setItem(STORAGE_KEYS.ROOM, payload.code);
      localStorage.setItem(STORAGE_KEYS.NAME, payload.name);
      localStorage.setItem(STORAGE_KEYS.PLAYER_ID, payload.playerId);
    }

    function onJoinFailed(payload: ErrorPayload) {
      setIsSubmitting(false);
      setErrorMsg(payload.message || 'Failed to join room');
      // If reconnect failed, clear stale token
      localStorage.removeItem(STORAGE_KEYS.TOKEN);
    }

    function onRoomClosed(payload: { reason: string }) {
      setErrorMsg(payload.reason || 'Room closed by host');
      handleLeave();
    }

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('player:joinSuccess', onJoinSuccess);
    socket.on('player:reconnected', onJoinSuccess);
    socket.on('error:joinFailed', onJoinFailed);
    socket.on('room:closed', onRoomClosed);

    if (!socket.connected) {
      socket.connect();
    } else {
      setIsConnected(true);
    }

    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('player:joinSuccess', onJoinSuccess);
      socket.off('player:reconnected', onJoinSuccess);
      socket.off('error:joinFailed', onJoinFailed);
      socket.off('room:closed', onRoomClosed);
    };
  }, [codeFromUrl]);

  const handleJoin = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !code.trim()) {
      setErrorMsg('Please enter your name and room code');
      return;
    }

    setErrorMsg(null);
    setIsSubmitting(true);

    const socket = getSocket();
    if (!socket.connected) {
      socket.connect();
    }

    socket.emit('player:join', {
      name: name.trim(),
      code: code.trim().toUpperCase()
    });
  };

  const handleLeave = () => {
    localStorage.removeItem(STORAGE_KEYS.TOKEN);
    localStorage.removeItem(STORAGE_KEYS.ROOM);
    localStorage.removeItem(STORAGE_KEYS.PLAYER_ID);
    setJoinedSession(null);
    setIsSubmitting(false);
  };

  return (
    <div className="flex flex-col items-center justify-center min-h-screen p-4 max-w-md mx-auto select-none">
      {/* Header status bar */}
      <header className="w-full flex justify-between items-center mb-6 pb-2 border-b border-slate-800">
        <h1 className="text-xl font-bold bg-gradient-to-r from-emerald-400 to-cyan-400 bg-clip-text text-transparent">
          PlayPal Controller
        </h1>
        <div className="flex items-center gap-1.5">
          <span
            className={`w-2.5 h-2.5 rounded-full ${
              isConnected ? 'bg-emerald-500 shadow-emerald-500/50 shadow-sm' : 'bg-rose-500'
            }`}
          />
          <span className="text-xs text-slate-400">
            {isConnected ? 'Connected' : 'Connecting...'}
          </span>
        </div>
      </header>

      {/* Error alert */}
      {errorMsg && (
        <div className="w-full mb-4 p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-sm text-center">
          {errorMsg}
        </div>
      )}

      {joinedSession ? (
        /* Joined confirmation state */
        <div className="w-full bg-slate-900/90 border border-slate-800 rounded-2xl p-6 text-center shadow-2xl flex flex-col items-center gap-6">
          <div className="w-20 h-20 rounded-full bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400 text-4xl animate-bounce">
            ✓
          </div>

          <div>
            <span className="inline-block px-3 py-1 rounded-full text-xs font-semibold uppercase tracking-wider bg-emerald-500/20 text-emerald-300 mb-2">
              Connected to Room
            </span>
            <h2 className="text-3xl font-black text-slate-100 font-mono tracking-wider">
              {joinedSession.code}
            </h2>
            <p className="text-sm text-slate-400 mt-2">
              Playing as <span className="font-semibold text-slate-200">{joinedSession.name}</span>
            </p>
          </div>

          <div className="w-full p-4 rounded-xl bg-slate-950/60 border border-slate-800 flex flex-col items-center gap-2">
            <div className="w-3 h-3 rounded-full bg-emerald-400 animate-ping" />
            <p className="text-xs font-medium text-slate-300">Joined! Waiting for host to start...</p>
            <p className="text-[11px] text-slate-500">
              Touch controls (joystick & buttons) will activate automatically in Milestone 2.
            </p>
          </div>

          <button
            onClick={handleLeave}
            className="w-full py-2.5 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold transition border border-slate-700"
          >
            Leave Room
          </button>
        </div>
      ) : (
        /* Join form */
        <div className="w-full bg-slate-900/90 border border-slate-800 rounded-2xl p-6 shadow-2xl">
          <div className="text-center mb-6">
            <h2 className="text-xl font-bold text-slate-100">Join a Game</h2>
            <p className="text-xs text-slate-400 mt-1">
              Enter the room code shown on the host laptop screen.
            </p>
          </div>

          <form onSubmit={handleJoin} className="space-y-4">
            <div>
              <label htmlFor="code" className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                Room Code
              </label>
              <input
                id="code"
                type="text"
                maxLength={4}
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                placeholder="e.g. ABCD"
                className="w-full px-4 py-3 bg-slate-950 border border-slate-700 rounded-xl text-center text-2xl font-mono font-bold tracking-widest text-slate-100 focus:outline-none focus:border-indigo-500 uppercase placeholder:text-slate-700"
                required
              />
            </div>

            <div>
              <label htmlFor="name" className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                Your Nickname
              </label>
              <input
                id="name"
                type="text"
                maxLength={16}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Player 1"
                className="w-full px-4 py-3 bg-slate-950 border border-slate-700 rounded-xl text-slate-100 focus:outline-none focus:border-indigo-500 placeholder:text-slate-700 font-medium"
                required
              />
            </div>

            <button
              type="submit"
              disabled={isSubmitting || !isConnected}
              className="w-full py-3.5 px-4 rounded-xl font-semibold bg-emerald-600 hover:bg-emerald-500 active:scale-98 transition shadow-lg shadow-emerald-600/30 text-white disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer text-base mt-2"
            >
              {isSubmitting ? 'Joining...' : 'Join Game'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
