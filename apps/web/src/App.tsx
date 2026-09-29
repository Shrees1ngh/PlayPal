import React, { useState, useEffect } from 'react';
import { HostView } from './views/HostView';
import { ControllerView } from './views/ControllerView';

export const App: React.FC = () => {
  const [currentPath, setCurrentPath] = useState(() => window.location.pathname);

  useEffect(() => {
    const handlePopState = () => {
      setCurrentPath(window.location.pathname);
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const navigateTo = (path: string) => {
    window.history.pushState({}, '', path);
    setCurrentPath(path);
  };

  if (currentPath === '/host') {
    return <HostView />;
  }

  if (currentPath === '/controller') {
    return <ControllerView />;
  }

  // Default Landing Screen
  return (
    <div className="flex flex-col items-center justify-center min-h-screen p-6 max-w-lg mx-auto text-center">
      <div className="mb-8">
        <div className="inline-block p-4 rounded-3xl bg-indigo-500/10 border border-indigo-500/20 text-indigo-400 text-5xl mb-4">
          🕹️
        </div>
        <h1 className="text-4xl font-black tracking-tight bg-gradient-to-r from-cyan-400 via-indigo-400 to-purple-400 bg-clip-text text-transparent">
          PlayPal
        </h1>
        <p className="text-slate-400 mt-2 text-sm">
          Turn your laptop into a shared game screen and phones into controllers.
        </p>
      </div>

      <div className="w-full space-y-4">
        <button
          onClick={() => navigateTo('/host')}
          className="w-full p-5 bg-gradient-to-r from-indigo-600 to-indigo-700 hover:from-indigo-500 hover:to-indigo-600 rounded-2xl shadow-xl shadow-indigo-600/20 text-left border border-indigo-500/30 transition transform hover:-translate-y-0.5 cursor-pointer group"
        >
          <div className="flex items-center justify-between">
            <span className="text-2xl">💻</span>
            <span className="text-xs px-2.5 py-1 rounded-full bg-indigo-500/30 text-indigo-200 font-semibold uppercase tracking-wider">
              Host View
            </span>
          </div>
          <h2 className="text-xl font-bold text-white mt-3 group-hover:text-indigo-100">
            Host on this Device
          </h2>
          <p className="text-xs text-indigo-200 mt-1">
            Display game screen, create a room, and generate a QR code for players.
          </p>
        </button>

        <button
          onClick={() => navigateTo('/controller')}
          className="w-full p-5 bg-slate-900 hover:bg-slate-800/80 rounded-2xl shadow-xl text-left border border-slate-800 transition transform hover:-translate-y-0.5 cursor-pointer group"
        >
          <div className="flex items-center justify-between">
            <span className="text-2xl">📱</span>
            <span className="text-xs px-2.5 py-1 rounded-full bg-emerald-500/20 text-emerald-300 font-semibold uppercase tracking-wider">
              Controller View
            </span>
          </div>
          <h2 className="text-xl font-bold text-white mt-3 group-hover:text-emerald-100">
            Join as Controller
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Enter a room code to transform your phone into a gamepad.
          </p>
        </button>
      </div>

      <footer className="mt-12 text-xs text-slate-500">
        PlayPal Milestone 1 • Realtime Web Relay Architecture
      </footer>
    </div>
  );
};

export default App;
