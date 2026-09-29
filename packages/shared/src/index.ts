// Player information presented to the host
export interface PlayerInfo {
  id: string;
  name: string;
  connected: boolean;
  joinedAt?: number;
}

// Joystick vector input (-1 to 1 on each axis)
export interface JoystickVector {
  x: number;
  y: number;
}

// Core Socket.IO Event Payloads

// Server -> Host
export interface RoomCreatedPayload {
  code: string;
}

// Player -> Server
export interface PlayerJoinPayload {
  code: string;
  name: string;
}

// Server -> Host
export interface PlayerJoinedPayload {
  id: string;
  name: string;
}

// Server -> Host
export interface PlayerListPayload {
  players: PlayerInfo[];
}

// Player -> Server -> Host
export interface InputUpdatePayload {
  playerId: string;
  joystick: JoystickVector;
  buttons: string[];
}

// Host -> Server -> Players
export interface GameStartPayload {
  gameId?: string;
  settings?: Record<string, unknown>;
}

// Server -> Host
export interface PlayerDisconnectPayload {
  playerId: string;
}

// Player -> Server
export interface PlayerReconnectPayload {
  code: string;
  reconnectToken: string;
}

// Server -> Player
export interface PlayerJoinSuccessPayload {
  playerId: string;
  reconnectToken: string;
  name: string;
  code: string;
}

// Server -> Client
export interface ErrorPayload {
  message: string;
  code?: string;
}

// Strongly typed Socket.IO event maps

export interface ServerToClientEvents {
  'room:created': (payload: RoomCreatedPayload) => void;
  'player:joined': (payload: PlayerJoinedPayload) => void;
  'player:list': (payload: PlayerListPayload) => void;
  'input:update': (payload: InputUpdatePayload) => void;
  'game:start': (payload?: GameStartPayload) => void;
  'player:disconnect': (payload: PlayerDisconnectPayload) => void;
  'player:joinSuccess': (payload: PlayerJoinSuccessPayload) => void;
  'player:reconnected': (payload: PlayerJoinSuccessPayload) => void;
  'error:joinFailed': (payload: ErrorPayload) => void;
  'room:closed': (payload: { reason: string }) => void;
}

export interface ClientToServerEvents {
  'host:createRoom': () => void;
  'player:join': (payload: PlayerJoinPayload) => void;
  'player:reconnect': (payload: PlayerReconnectPayload) => void;
  'input:update': (payload: InputUpdatePayload) => void;
  'game:start': (payload?: GameStartPayload) => void;
}
