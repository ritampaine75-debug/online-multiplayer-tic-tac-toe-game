export type PlayerSymbol = 'X' | 'O';
export type CellValue = '-' | PlayerSymbol;
export type RoomMode = 'private' | 'random';
export type RoomStatus = 'waiting' | 'playing' | 'finished';
export type WinnerValue = PlayerSymbol | 'draw' | null;
export type PresenceStatus = 'lobby' | 'searching' | 'in-game';

export interface PresenceRecord {
  uid?: string;
  name: string;
  online: boolean;
  lastSeen: number;
  status?: PresenceStatus;
}

export interface OnlinePlayerEntry {
  uid: string;
  name: string;
  online: boolean;
  lastSeen: number;
  status: PresenceStatus;
}

export interface LeaderboardRecord {
  name: string;
  wins: number;
  losses: number;
  draws: number;
  updatedAt: number;
  lastGameId: string;
}

export interface RankedLeaderboardEntry extends LeaderboardRecord {
  uid: string;
  rank: number;
}

export type MatchRequestStatus = 'pending' | 'accepted' | 'declined' | 'cancelled';

export interface MatchRequest {
  id: string;
  fromUid: string;
  fromName: string;
  toUid: string;
  toName: string;
  status: MatchRequestStatus;
  roomCode?: string | null;
  createdAt: number;
  expiresAt: number;
}

export interface RoomPlayer {
  uid: string;
  name: string;
  online: boolean;
  lastSeen: number;
}

export interface RoomScores {
  X: number;
  O: number;
  draws: number;
}

export interface RematchFlags {
  X: boolean;
  O: boolean;
}

export interface RoomData {
  code: string;
  mode: RoomMode;
  status: RoomStatus;
  players?: {
    X?: RoomPlayer | null;
    O?: RoomPlayer | null;
  } | null;
  board: string;
  turn: PlayerSymbol;
  winner?: WinnerValue;
  winningLine?: [number, number, number] | null;
  scores: RoomScores;
  rematch: RematchFlags;
  createdAt: number;
  updatedAt: number;
}

export interface MatchmakingWaiting {
  uid: string;
  name: string;
  roomCode: string;
  createdAt: number;
}

export type AppScreen =
  | 'username'
  | 'home'
  | 'matchmaking'
  | 'waiting_room'
  | 'game';

export interface ActiveSession {
  roomCode: string;
  role: PlayerSymbol;
  mode: RoomMode;
}

export interface WinResult {
  winner: WinnerValue;
  winningLine: [number, number, number] | null;
}
