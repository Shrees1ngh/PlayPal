import React, { useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { getSocket, CONTROLLER_BASE_URL } from '../socket';
import type { PlayerInfo } from '@playpal/shared';

export const HostView: React.FC = () => {
  const [roomCode, setRoomCode] = useState<string | null>(null);
  const [players, setPlayers] = useState<PlayerInfo[]>([]);
  const [isConnected, setIsConnected] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const socket = getSocket();

    function onConnect() {
      setIsConnected(true);
    }

    function onDisconnect() {
      setIsConnected(false);
    }

    function onRoomCreated(data: { code: string }) {
      setRoomCode(data.code);
    }

    function onPlayerList(data: { players: PlayerInfo[] }) {
      setPlayers(data.players);
    }

    function onPlayerJoined(data: { id: string; name: string }) {
      console.log(`Player joined: ${data.name} (${data.id})`);
    }

    function onPlayerDisconnect(data: { playerId: string }) {
      console.log(`Player disconnected: ${data.playerId}`);
    }

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('room:created', onRoomCreated);
    socket.on('player:list', onPlayerList);
    socket.on('player:joined', onPlayerJoined);
    socket.on('player:disconnect', onPlayerDisconnect);

    if (!socket.connected) {
      socket.connect();
    } else {
      setIsConnected(true);
    }

    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('room:created', onRoomCreated);
      socket.off('player:list', onPlayerList);
      socket.off('player:joined', onPlayerJoined);
      socket.off('player:disconnect', onPlayerDisconnect);
    };
  }, []);

  const handleCreateRoom = () => {
    const socket = getSocket();
    if (!socket.connected) {
      socket.connect();
    }
    socket.emit('host:createRoom');
  };

  const controllerUrl = roomCode ? `${CONTROLLER_BASE_URL}?code=${roomCode}` : '';

  const handleCopyLink = () => {
    if (!controllerUrl) return;
    navigator.clipboard.writeText(controllerUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="flex flex-col items-center justify-center min-h-screen p-6 max-w-4xl mx-auto">
      <header className="w-full flex justify-between items-center mb-8 border-b border-slate-800 pb-4">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight bg-gradient-to-r from-cyan-400 to-indigo-400 bg-clip-text text-transparent">
            PlayPal Host
          </h1>
          <p className="text-sm text-slate-400">Authoritative Screen & Room Host</p>
        </div>
        <div className="flex items-center gap-2">
          <span
            className={`w-3 h-3 rounded-full ${
              isConnected ? 'bg-emerald-500 shadow-emerald-500/50 shadow-sm' : 'bg-rose-500'
            }`}
          />
          <span className="text-xs text-slate-400 font-mono">
            {isConnected ? 'Server Connected' : 'Connecting to Server...'}
          </span>
        </div>
      </header>

      {!roomCode ? (
        <div className="w-full max-w-md p-8 bg-slate-900/80 border border-slate-800 rounded-2xl shadow-2xl backdrop-blur text-center flex flex-col items-center gap-6">
          <div className="w-16 h-16 rounded-2xl bg-indigo-500/10 border border-indigo-500/30 flex items-center justify-center text-indigo-400 text-3xl font-bold">
            🎮
          </div>
          <div>
            <h2 className="text-2xl font-bold text-slate-100">Create a Game Room</h2>
            <p className="text-sm text-slate-400 mt-2">
              Launch a room to get a short code and QR code for phone controllers to connect.
            </p>
          </div>
          <button
            onClick={handleCreateRoom}
            className="w-full py-4 px-6 rounded-xl font-semibold text-lg bg-indigo-600 hover:bg-indigo-500 active:scale-98 transition shadow-lg shadow-indigo-600/30 text-white cursor-pointer"
          >
            Create New Room
          </button>
        </div>
      ) : (
        <div className="w-full grid grid-cols-1 md:grid-cols-2 gap-8 items-start">
          {/* Room Code & QR Section */}
          <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-8 flex flex-col items-center text-center shadow-xl">
            <span className="text-xs uppercase tracking-widest text-indigo-400 font-semibold mb-2">
              Room Code
            </span>
            <div className="text-6xl font-black font-mono tracking-widest text-slate-50 mb-6 bg-slate-950/70 border border-slate-800 py-3 px-8 rounded-xl shadow-inner select-all">
              {roomCode}
            </div>

            <div className="p-4 bg-white rounded-xl shadow-md mb-6">
              <QRCodeSVG value={controllerUrl} size={200} level="M" />
            </div>

            <p className="text-xs text-slate-400 mb-4 max-w-xs break-all">
              Scan with phone camera or visit:
              <br />
              <span className="text-indigo-300 font-mono">{controllerUrl}</span>
            </p>

            <button
              onClick={handleCopyLink}
              className="py-2 px-4 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 transition border border-slate-700"
            >
              {copied ? '✓ Link Copied!' : 'Copy Controller Link'}
            </button>
          </div>

          {/* Players Section */}
          <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-8 shadow-xl flex flex-col min-h-[380px]">
            <div className="flex justify-between items-center mb-6 pb-3 border-b border-slate-800">
              <h3 className="text-lg font-bold text-slate-100 flex items-center gap-2">
                <span>Joined Players</span>
                <span className="px-2 py-0.5 rounded-full text-xs bg-indigo-500/20 text-indigo-300 font-mono">
                  {players.length}
                </span>
              </h3>
              <span className="text-xs text-slate-400">Live roster</span>
            </div>

            {players.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center p-6 text-slate-500">
                <div className="text-3xl mb-3 animate-pulse">📱</div>
                <p className="text-sm">Waiting for players to connect...</p>
                <p className="text-xs text-slate-600 mt-1">Scan the QR code on a phone to join</p>
              </div>
            ) : (
              <ul className="space-y-3 flex-1 overflow-y-auto max-h-[300px] pr-1">
                {players.map((p, idx) => (
                  <li
                    key={p.id}
                    className="flex items-center justify-between p-3.5 bg-slate-950/60 border border-slate-800 rounded-xl"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-lg bg-indigo-600/30 text-indigo-400 font-bold flex items-center justify-center text-sm border border-indigo-500/30">
                        {idx + 1}
                      </div>
                      <div>
                        <p className="font-semibold text-sm text-slate-200">{p.name}</p>
                        <p className="text-xs font-mono text-slate-500">ID: {p.id.slice(0, 8)}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`w-2 h-2 rounded-full ${
                          p.connected ? 'bg-emerald-400 shadow-emerald-400/50 shadow-sm' : 'bg-amber-500'
                        }`}
                      />
                      <span
                        className={`text-xs font-medium ${
                          p.connected ? 'text-emerald-400' : 'text-amber-400'
                        }`}
                      >
                        {p.connected ? 'Connected' : 'Offline'}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            )}

            <div className="mt-6 pt-4 border-t border-slate-800 text-xs text-slate-500 text-center">
              Authoritative host is ready. Game loop and canvas will mount here in Milestone 2.
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
