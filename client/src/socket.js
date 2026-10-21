import { io } from 'socket.io-client';

const isHttps = typeof window !== 'undefined' && window.location.protocol === 'https:';
const socketUrl =
  import.meta.env.VITE_SOCKET_URL ||
  (typeof window !== 'undefined' &&
  !isHttps &&
  (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
    ? `http://${window.location.hostname}:3001`
    : undefined);

export const socket = io(socketUrl, {
  autoConnect: true,
  reconnection: true,
  reconnectionAttempts: Infinity,
  reconnectionDelay: 1000,
  reconnectionDelayMax: 4000,
  transports: ['websocket', 'polling'],
  timeout: 10000,
});

// Resilient ping measurement with in-flight guard, timeout protection, and sample smoothing
let isMeasuring = false;
const pingHistory = [];
const MAX_PING_SAMPLES = 5;

export const measurePing = (callback) => {
  if (isMeasuring || !socket.connected) {
    if (typeof callback === 'function') {
      const current = pingHistory.length > 0 ? pingHistory[pingHistory.length - 1] : null;
      callback(current);
    }
    return;
  }

  isMeasuring = true;
  const start = Date.now();
  let completed = false;

  const timer = setTimeout(() => {
    if (!completed) {
      completed = true;
      isMeasuring = false;
      if (typeof callback === 'function') callback(null);
    }
  }, 2500);

  socket.emit('ping:measure', { clientTime: start }, () => {
    if (!completed) {
      completed = true;
      clearTimeout(timer);
      isMeasuring = false;
      const latency = Math.max(1, Date.now() - start);

      pingHistory.push(latency);
      if (pingHistory.length > MAX_PING_SAMPLES) pingHistory.shift();

      // Median filter over rolling samples to insulate UI from single transient spikes
      const sorted = [...pingHistory].sort((a, b) => a - b);
      const median = sorted[Math.floor(sorted.length / 2)];

      if (typeof callback === 'function') callback(median, latency);
    }
  });
};

