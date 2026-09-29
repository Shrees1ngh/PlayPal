import { io, Socket } from 'socket.io-client';
import type { ServerToClientEvents, ClientToServerEvents } from '@playpal/shared';

// Use environment variable for deployed Socket.IO server URL or fallback to localhost
export const SERVER_URL = import.meta.env.VITE_SERVER_URL || 'http://localhost:3001';

// Base URL for the controller (can be overridden in production via VITE_CONTROLLER_URL)
export const CONTROLLER_BASE_URL =
  import.meta.env.VITE_CONTROLLER_URL ||
  (typeof window !== 'undefined' ? `${window.location.origin}/controller` : 'http://localhost:3000/controller');

let socket: Socket<ServerToClientEvents, ClientToServerEvents> | null = null;

export function getSocket(): Socket<ServerToClientEvents, ClientToServerEvents> {
  if (!socket) {
    socket = io(SERVER_URL, {
      autoConnect: false,
      reconnection: true,
      reconnectionAttempts: 10,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
      transports: ['websocket', 'polling']
    });
  }
  return socket;
}
