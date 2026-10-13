import { io } from 'socket.io-client';

// In production / with Vite proxy: connects directly to current origin!
// Can be overridden with VITE_SOCKET_URL if frontend and backend are hosted on different domains.
const socketUrl = import.meta.env.VITE_SOCKET_URL || undefined;

export const socket = io(socketUrl, {
  autoConnect: true,
  reconnection: true,
  reconnectionAttempts: Infinity,
  reconnectionDelay: 1000,
  reconnectionDelayMax: 4000,
  transports: ['websocket', 'polling'],
  timeout: 10000,
});

// Resilient ping measurement with 2.5s timeout protection
export const measurePing = (callback) => {
  const start = Date.now();
  let completed = false;

  const timer = setTimeout(() => {
    if (!completed) {
      completed = true;
      callback(null);
    }
  }, 2500);

  socket.emit('ping:measure', { clientTime: start }, () => {
    if (!completed) {
      completed = true;
      clearTimeout(timer);
      const latency = Math.max(1, Date.now() - start);
      callback(latency);
    }
  });
};
