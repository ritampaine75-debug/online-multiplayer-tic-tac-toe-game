import {
  CellValue,
  OnlinePlayerEntry,
  PlayerSymbol,
  PresenceRecord,
  PresenceStatus,
  RoomPlayer,
  WinResult,
} from '../types/game';

export const EMPTY_BOARD = '---------';
export const MATCHMAKING_STALE_MS = 60_000;
export const MATCH_REQUEST_TTL_MS = 60_000;
export const PRESENCE_STALE_MS = 45_000;
export const HEARTBEAT_INTERVAL_MS = 15_000;

export function buildInviteUrl(roomCode: string): string {
  if (typeof window === 'undefined') return `?room=${roomCode}`;
  return `${window.location.origin}${window.location.pathname}?room=${roomCode}`;
}

export function getRoundGameId(room: {
  code: string;
  createdAt: number;
  scores?: { X?: number; O?: number; draws?: number };
}): string {
  const totalRounds =
    (room.scores?.X ?? 0) + (room.scores?.O ?? 0) + (room.scores?.draws ?? 0);
  return `${room.code}_r${totalRounds}_${room.createdAt}`;
}

export function parseInviteRoomFromSearch(search: string): string | null {
  try {
    const params = new URLSearchParams(search);
    const raw = params.get('room');
    if (!raw) return null;
    const trimmed = raw.trim();
    return /^[0-9]{4}$/.test(trimmed) ? trimmed : null;
  } catch {
    return null;
  }
}

export function rankLeaderboardEntries(
  rawMap: Record<string, { name: string; wins: number; losses: number; draws: number; updatedAt: number; lastGameId: string }> | null
): Array<{ uid: string; rank: number; name: string; wins: number; losses: number; draws: number; updatedAt: number; lastGameId: string }> {
  if (!rawMap) return [];
  const entries = Object.entries(rawMap)
    .filter(([, rec]) => rec && typeof rec.name === 'string' && typeof rec.wins === 'number')
    .map(([uid, rec]) => ({
      uid,
      name: rec.name,
      wins: Number(rec.wins) || 0,
      losses: Number(rec.losses) || 0,
      draws: Number(rec.draws) || 0,
      updatedAt: Number(rec.updatedAt) || 0,
      lastGameId: typeof rec.lastGameId === 'string' ? rec.lastGameId : '',
    }))
    .sort((a, b) => {
      if (b.wins !== a.wins) return b.wins - a.wins;
      if (a.losses !== b.losses) return a.losses - b.losses;
      if (b.draws !== a.draws) return b.draws - a.draws;
      return a.name.localeCompare(b.name);
    });

  return entries.map((entry, idx) => ({
    ...entry,
    rank: idx + 1,
  }));
}

export const WINNING_LINES: ReadonlyArray<[number, number, number]> = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];

export function checkWinner(board: string): WinResult {
  for (const line of WINNING_LINES) {
    const [a, b, c] = line;
    const cell = board[a];
    if ((cell === 'X' || cell === 'O') && cell === board[b] && cell === board[c]) {
      return {
        winner: cell,
        winningLine: [a, b, c],
      };
    }
  }
  if (!board.includes('-')) {
    return {
      winner: 'draw',
      winningLine: null,
    };
  }
  return {
    winner: null,
    winningLine: null,
  };
}

export function normalizeBoard(board: string | undefined): CellValue[] {
  const safe = typeof board === 'string' && board.length === 9 ? board : EMPTY_BOARD;
  return safe.split('').map((ch) => (ch === 'X' || ch === 'O' ? ch : '-'));
}

export function setBoardCell(board: string, index: number, symbol: PlayerSymbol): string {
  const chars = (board.length === 9 ? board : EMPTY_BOARD).split('');
  chars[index] = symbol;
  return chars.join('');
}

export function generateRoomCode(): string {
  const num = Math.floor(1000 + Math.random() * 9000);
  return String(num);
}

export function isValidRoomCode(code: string): boolean {
  return /^[0-9]{4}$/.test(code);
}

export function validateUsername(raw: string): { valid: boolean; cleaned: string; error?: string } {
  const cleaned = raw.replace(/\s+/g, ' ').trim();
  if (!cleaned) {
    return { valid: false, cleaned, error: 'Please enter a username.' };
  }
  if (cleaned.length > 16) {
    return { valid: false, cleaned, error: 'Username must be 16 characters or fewer.' };
  }
  return { valid: true, cleaned };
}

export function getNextStarter(scores: { X: number; O: number; draws: number }): PlayerSymbol {
  const totalRounds = (scores.X || 0) + (scores.O || 0) + (scores.draws || 0);
  return totalRounds % 2 === 0 ? 'X' : 'O';
}

export function isPlayerActuallyOnline(
  player: RoomPlayer | null | undefined,
  serverNow: number
): boolean {
  if (!player) return false;
  if (!player.online) return false;
  if (typeof player.lastSeen !== 'number') return false;
  return serverNow - player.lastSeen < PRESENCE_STALE_MS;
}

export function filterOnlinePlayers(
  rawPresenceMap: Record<string, PresenceRecord | null | undefined> | null | undefined,
  myUid: string | null | undefined,
  serverNow: number,
  staleMs: number = PRESENCE_STALE_MS
): OnlinePlayerEntry[] {
  if (!rawPresenceMap || !myUid) return [];
  const list: OnlinePlayerEntry[] = [];
  for (const [playerUid, rec] of Object.entries(rawPresenceMap)) {
    if (!rec || playerUid === myUid) continue;
    if (rec.online !== true) continue;
    if (typeof rec.lastSeen !== 'number' || serverNow - rec.lastSeen >= staleMs) {
      continue;
    }
    if (!rec.name || typeof rec.name !== 'string') continue;
    const status: PresenceStatus =
      rec.status === 'in-game' || rec.status === 'searching' ? rec.status : 'lobby';
    list.push({
      uid: playerUid,
      name: rec.name,
      online: true,
      lastSeen: rec.lastSeen,
      status,
    });
  }
  const order: Record<PresenceStatus, number> = { lobby: 0, searching: 1, 'in-game': 2 };
  list.sort((a, b) => {
    if (order[a.status] !== order[b.status]) return order[a.status] - order[b.status];
    return a.name.localeCompare(b.name);
  });
  return list;
}

export function formatFirebaseError(err: unknown): string {
  if (!err || typeof err !== 'object') {
    return 'Something went wrong. Please try again.';
  }
  const maybeErr = err as { code?: string; message?: string };
  const code = (maybeErr.code || '').toUpperCase();
  const message = maybeErr.message || '';

  if (code.includes('PERMISSION_DENIED') || message.toLowerCase().includes('permission_denied') || message.toLowerCase().includes('permission denied')) {
    return 'PERMISSION_DENIED: Access denied by Firebase database rules. Please check published rules and try again.';
  }
  if (code.includes('NETWORK') || message.toLowerCase().includes('network')) {
    return 'Network connection lost. Check your internet and retry.';
  }
  if (code.includes('OPERATION-NOT-ALLOWED') || code.includes('ADMIN-RESTRICTED')) {
    return 'Anonymous sign-in is not enabled on this Firebase project.';
  }
  if (code.includes('DISCONNECTED')) {
    return 'Disconnected from server. Reconnecting…';
  }
  return code ? `${code}: ${message || 'Connection error. Please try again.'}` : message || 'Connection error. Please try again.';
}

/**
 * Coordinates (in a 300x300 SVG viewBox) for drawing the winning line through cell centers.
 */
export function getWinningLineCoords(line: [number, number, number]): {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
} {
  const cellCenter = (idx: number) => {
    const col = idx % 3;
    const row = Math.floor(idx / 3);
    return {
      x: col * 100 + 50,
      y: row * 100 + 50,
    };
  };
  const start = cellCenter(line[0]);
  const end = cellCenter(line[2]);
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const len = Math.hypot(dx, dy) || 1;
  const pad = 16;
  return {
    x1: start.x - (dx / len) * pad,
    y1: start.y - (dy / len) * pad,
    x2: end.x + (dx / len) * pad,
    y2: end.y + (dy / len) * pad,
  };
}
