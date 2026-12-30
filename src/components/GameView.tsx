import React, { memo, useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Eye,
  EyeOff,
  Link2,
  Loader2,
  LogOut,
  RotateCcw,
  WifiOff,
  UserMinus,
} from 'lucide-react';
import { CellValue, PlayerSymbol, RoomData, WinnerValue } from '../types/game';
import {
  getWinningLineCoords,
  isPlayerActuallyOnline,
  normalizeBoard,
} from '../lib/gameLogic';
import { shareOrCopyInviteLink } from '../lib/shareInvite';
import { MarkO, MarkX, SymbolBadge } from './MarkIcons';

interface BoardCellProps {
  index: number;
  cell: CellValue;
  myRole: PlayerSymbol;
  winner: WinnerValue;
  isWinningCell: boolean;
  canClick: boolean;
  isPending: boolean;
  onSelect: (index: number) => void;
}

const BoardCell = memo<BoardCellProps>(
  ({ index, cell, myRole, winner, isWinningCell, canClick, isPending, onSelect }) => {
    const row = Math.floor(index / 3) + 1;
    const col = (index % 3) + 1;
    const isEmpty = cell === '-';
    const cellStateLabel = isEmpty ? 'empty' : `occupied by ${cell}`;
    const winClass = isWinningCell
      ? winner === 'X'
        ? 'bg-cyan-400/18 border-cyan-300/60'
        : 'bg-rose-400/18 border-rose-300/60'
      : '';

    return (
      <button
        type="button"
        role="gridcell"
        onClick={() => canClick && onSelect(index)}
        disabled={!canClick}
        aria-label={`Row ${row}, Column ${col}, ${cellStateLabel}${
          canClick ? '. Place your mark' : ''
        }`}
        className={`group relative aspect-square rounded-2xl glass-tile flex items-center justify-center transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 ${
          canClick
            ? 'cursor-pointer hover:bg-white/[0.1] hover:border-white/25 active:scale-[0.95]'
            : 'cursor-default'
        } ${winClass}`}
      >
        {cell === 'X' && <MarkX className="w-[56%] h-[56%]" animate />}
        {cell === 'O' && <MarkO className="w-[56%] h-[56%]" animate />}
        {canClick && (
          <span className="hidden sm:flex items-center justify-center w-full h-full opacity-0 group-hover:opacity-100 transition-opacity duration-150 pointer-events-none">
            {myRole === 'X' ? (
              <MarkX className="w-[50%] h-[50%]" preview />
            ) : (
              <MarkO className="w-[50%] h-[50%]" preview />
            )}
          </span>
        )}
        {isPending && isEmpty && (
          <Loader2 className="w-6 h-6 text-slate-300/70 animate-spin" aria-hidden="true" />
        )}
      </button>
    );
  }
);
BoardCell.displayName = 'BoardCell';

interface GameViewProps {
  room: RoomData;
  myRole: PlayerSymbol;
  myUid: string;
  serverNow: number;
  lastOpponentName: string;
  movePendingIndex: number | null;
  rematchPending: boolean;
  leaving: boolean;
  actionError: string | null;
  onClearError: () => void;
  onMakeMove: (index: number) => void;
  onRematch: () => void;
  onLeave: () => void;
  onCopySuccess: () => void;
}

export const GameView: React.FC<GameViewProps> = memo(({
  room,
  myRole,
  myUid,
  serverNow,
  lastOpponentName,
  movePendingIndex,
  rematchPending,
  leaving,
  actionError,
  onClearError,
  onMakeMove,
  onRematch,
  onLeave,
  onCopySuccess,
}) => {
  const [confirmLeaveOpen, setConfirmLeaveOpen] = useState(false);
  const [showOverlay, setShowOverlay] = useState(false);
  const [overlayDismissed, setOverlayDismissed] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const oppRole: PlayerSymbol = myRole === 'X' ? 'O' : 'X';
  const playerX = room.players?.X ?? null;
  const playerO = room.players?.O ?? null;
  const opponent = oppRole === 'X' ? playerX : playerO;

  const opponentLeft = !opponent;
  const opponentOnline = opponent ? isPlayerActuallyOnline(opponent, serverNow) : false;
  const xOnline = playerX ? isPlayerActuallyOnline(playerX, serverNow) : false;
  const oOnline = playerO ? isPlayerActuallyOnline(playerO, serverNow) : false;

  const board = useMemo(() => normalizeBoard(room.board), [room.board]);
  const isFinished = room.status === 'finished';
  const isMyTurn =
    room.status === 'playing' &&
    !opponentLeft &&
    room.turn === myRole &&
    room.players?.[myRole]?.uid === myUid;

  const w0 = room.winningLine?.[0];
  const w1 = room.winningLine?.[1];
  const w2 = room.winningLine?.[2];

  const { winLineSet, winningCoords } = useMemo(() => {
    if (w0 === undefined || w1 === undefined || w2 === undefined) {
      return { winLineSet: new Set<number>(), winningCoords: null };
    }
    const line: [number, number, number] = [w0, w1, w2];
    return {
      winLineSet: new Set<number>(line),
      winningCoords: getWinningLineCoords(line),
    };
  }, [w0, w1, w2]);

  const myRematch = Boolean(room.rematch?.[myRole]);
  const oppRematch = Boolean(room.rematch?.[oppRole]);
  const rematchCount = (myRematch ? 1 : 0) + (oppRematch ? 1 : 0);

  // Brief delay before revealing result overlay so the winning-line animation plays clearly
  useEffect(() => {
    if (isFinished && !opponentLeft) {
      setOverlayDismissed(false);
      const timer = window.setTimeout(() => {
        setShowOverlay(true);
      }, 520);
      return () => window.clearTimeout(timer);
    } else {
      setShowOverlay(false);
      setOverlayDismissed(false);
    }
  }, [isFinished, opponentLeft, room.winner, room.scores?.X, room.scores?.O, room.scores?.draws]);

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(room.code);
      setCopied(true);
      onCopySuccess();
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleCopyInviteLink = async () => {
    const result = await shareOrCopyInviteLink(room.code);
    if (result === 'copied' || result === 'shared') {
      setCopiedLink(true);
      onCopySuccess();
      window.setTimeout(() => setCopiedLink(false), 1800);
    }
  };

  const handleLeaveClick = () => {
    if (room.status === 'playing' && !opponentLeft) {
      setConfirmLeaveOpen(true);
    } else {
      onLeave();
    }
  };

  const opponentDisplayName = opponent?.name || lastOpponentName || 'Opponent';

  let turnLabel = '';
  if (opponentLeft) {
    turnLabel = `${opponentDisplayName} left the room`;
  } else if (isFinished) {
    if (room.winner === 'draw') turnLabel = "It's a draw";
    else if (room.winner === myRole) turnLabel = 'You won!';
    else turnLabel = `${opponentDisplayName} won`;
  } else if (isMyTurn) {
    turnLabel = 'Your turn';
  } else {
    turnLabel = `Waiting for ${opponentDisplayName}`;
  }

  let resultHeadline = '';
  let resultSubtext = '';
  let resultTone = 'text-white';
  if (room.winner === myRole) {
    resultHeadline = 'Victory!';
    resultSubtext = 'You claimed three in a row.';
    resultTone = myRole === 'X' ? 'text-cyan-300' : 'text-rose-300';
  } else if (room.winner === 'draw') {
    resultHeadline = "It's a draw";
    resultSubtext = 'Evenly matched. Run it back?';
    resultTone = 'text-indigo-200';
  } else {
    resultHeadline = 'Defeat';
    resultSubtext = `${opponentDisplayName} took this round.`;
    resultTone = 'text-rose-300';
  }

  const winningStrokeColor = room.winner === 'X' ? '#22d3ee' : '#fb7185';
  const winningGlowColor =
    room.winner === 'X' ? 'rgba(34, 211, 238, 0.75)' : 'rgba(251, 113, 133, 0.75)';

  return (
    <main className="w-full max-w-2xl mx-auto flex-1 flex flex-col justify-center px-4 sm:px-6 py-4 sm:py-6 gap-4 animate-panel-enter">
      {/* Compact room bar: room code + invite link + leave button */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleCopyCode}
            aria-label={`Copy room code ${room.code}`}
            className="glass-tile min-h-[44px] px-3.5 rounded-xl flex items-center gap-2 text-xs sm:text-sm text-slate-300 hover:text-white hover:border-white/25 transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
          >
            <span>Room</span>
            <span className="font-mono tabular-nums font-bold text-white tracking-widest">
              {room.code}
            </span>
            {copied ? (
              <Check className="w-3.5 h-3.5 text-emerald-300" aria-hidden="true" />
            ) : (
              <Copy className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            onClick={() => void handleCopyInviteLink()}
            aria-label="Copy invite link"
            className="glass-tile min-h-[44px] px-3 rounded-xl flex items-center gap-1.5 text-xs sm:text-sm font-medium text-cyan-200 hover:text-white hover:border-cyan-300/40 transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 whitespace-nowrap"
          >
            {copiedLink ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-300" aria-hidden="true" />
                <span className="hidden sm:inline">Link copied</span>
              </>
            ) : (
              <>
                <Link2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Copy invite link</span>
              </>
            )}
          </button>
        </div>

        <button
          type="button"
          onClick={handleLeaveClick}
          disabled={leaving}
          className="glass-tile min-h-[44px] px-3.5 rounded-xl flex items-center gap-2 text-xs sm:text-sm font-medium text-slate-200 hover:text-rose-200 hover:border-rose-300/35 transition-all cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400 whitespace-nowrap"
        >
          <LogOut className="w-4 h-4" aria-hidden="true" />
          <span>{leaving ? 'Leaving…' : 'Leave room'}</span>
        </button>
      </div>

      {/* Opponent left or disconnected banners */}
      {opponentLeft && (
        <div
          role="alert"
          className="glass-panel rounded-2xl px-4 py-3.5 border-amber-300/40 bg-amber-500/12 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-center gap-3 text-sm text-amber-100">
            <UserMinus className="w-5 h-5 text-amber-300 shrink-0" aria-hidden="true" />
            <span>
              <strong className="font-semibold text-white">{opponentDisplayName}</strong> left the room.
            </span>
          </div>
          <button
            type="button"
            onClick={onLeave}
            disabled={leaving}
            className="min-h-[40px] px-4 rounded-xl bg-amber-400 text-slate-950 text-xs font-bold hover:bg-amber-300 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            Back to home
          </button>
        </div>
      )}

      {!opponentLeft && !opponentOnline && (
        <div
          role="status"
          className="glass-panel rounded-2xl px-4 py-3 border-amber-300/35 bg-amber-500/10 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
        >
          <div className="flex items-center gap-2.5 text-sm text-amber-100">
            <WifiOff className="w-4 h-4 text-amber-300 shrink-0" aria-hidden="true" />
            <span>
              Opponent disconnected. Wait for them to return or leave the room.
            </span>
          </div>
          <button
            type="button"
            onClick={onLeave}
            disabled={leaving}
            className="min-h-[38px] px-3.5 rounded-lg bg-white/10 border border-white/20 text-xs font-semibold text-white hover:bg-white/20 transition-colors cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-auto"
          >
            Leave room
          </button>
        </div>
      )}

      {actionError && (
        <div
          role="alert"
          className="rounded-2xl px-4 py-3 bg-rose-500/14 border border-rose-400/35 text-sm text-rose-100 flex items-center justify-between gap-3"
        >
          <span>{actionError}</span>
          <button
            type="button"
            onClick={onClearError}
            className="text-xs font-semibold underline hover:text-white cursor-pointer whitespace-nowrap"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Player cards */}
      <div className="grid grid-cols-2 gap-3">
        {(
          [
            { role: 'X' as const, player: playerX, online: xOnline },
            { role: 'O' as const, player: playerO, online: oOnline },
          ] as const
        ).map(({ role, player, online }) => {
          const isMe = role === myRole;
          const isActiveTurn = room.status === 'playing' && !opponentLeft && room.turn === role;
          const activeBorder =
            role === 'X'
              ? 'border-cyan-300/60 shadow-[0_0_24px_-8px_rgba(34,211,238,0.5)]'
              : 'border-rose-300/60 shadow-[0_0_24px_-8px_rgba(251,113,133,0.5)]';

          return (
            <div
              key={role}
              className={`glass-panel rounded-2xl p-3.5 sm:p-4 transition-all duration-200 ${
                isActiveTurn ? activeBorder : ''
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <SymbolBadge symbol={role} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="font-[var(--font-display)] text-sm sm:text-base font-bold text-white truncate">
                      {player?.name || (isMe ? 'You' : lastOpponentName || 'Opponent')}
                    </span>
                    {isMe && (
                      <span className="text-[11px] text-slate-400 shrink-0">(you)</span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 mt-0.5 text-xs">
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      aria-hidden="true"
                      style={{
                        backgroundColor: !player
                          ? '#94a3b8'
                          : online
                          ? '#34d399'
                          : '#f87171',
                        boxShadow:
                          player && online ? '0 0 8px rgba(52, 211, 153, 0.7)' : undefined,
                      }}
                    />
                    <span className={!player ? 'text-slate-400' : online ? 'text-emerald-200' : 'text-rose-300'}>
                      {!player ? 'Left' : online ? 'Online' : 'Offline'}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Turn indicator + compact scoreboard */}
      <div className="glass-tile rounded-2xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div
          className="flex items-center gap-2.5 text-sm sm:text-base font-semibold"
          aria-live="polite"
        >
          {room.status === 'playing' && !opponentLeft && (
            <SymbolBadge symbol={room.turn} size="sm" />
          )}
          <span
            className={
              isMyTurn
                ? myRole === 'X'
                  ? 'text-cyan-200'
                  : 'text-rose-200'
                : 'text-slate-200'
            }
          >
            {turnLabel}
          </span>
        </div>

        <div
          className="flex items-center gap-4 text-xs sm:text-sm font-mono tabular-nums text-slate-300"
          aria-label={`Scoreboard: X ${room.scores?.X ?? 0}, Draws ${room.scores?.draws ?? 0}, O ${room.scores?.O ?? 0}`}
        >
          <span>
            <span className="text-cyan-300 font-semibold">X</span>{' '}
            <strong className="text-white">{room.scores?.X ?? 0}</strong>
          </span>
          <span className="text-slate-600" aria-hidden="true">·</span>
          <span>
            <span className="text-slate-400">Draw</span>{' '}
            <strong className="text-white">{room.scores?.draws ?? 0}</strong>
          </span>
          <span className="text-slate-600" aria-hidden="true">·</span>
          <span>
            <span className="text-rose-400 font-semibold">O</span>{' '}
            <strong className="text-white">{room.scores?.O ?? 0}</strong>
          </span>
        </div>
      </div>

      {/* 3x3 Frosted-Glass Game Board */}
      <div className="relative mx-auto w-full max-w-[390px] sm:max-w-[430px] aspect-square">
        <div
          role="grid"
          aria-label="Tic Tac Toe board"
          className="glass-panel rounded-[28px] p-3 sm:p-4 w-full h-full grid grid-cols-3 gap-2.5 sm:gap-3"
        >
          {board.map((cell, idx) => (
            <BoardCell
              key={idx}
              index={idx}
              cell={cell}
              myRole={myRole}
              winner={room.winner ?? null}
              isWinningCell={winLineSet.has(idx)}
              canClick={isMyTurn && cell === '-' && movePendingIndex === null}
              isPending={movePendingIndex === idx}
              onSelect={onMakeMove}
            />
          ))}
        </div>

        {/* Glowing Winning Line SVG Overlay */}
        {winningCoords && (
          <svg
            viewBox="0 0 300 300"
            className="pointer-events-none absolute inset-3 sm:inset-4 w-[calc(100%-1.5rem)] sm:w-[calc(100%-2rem)] h-[calc(100%-1.5rem)] sm:h-[calc(100%-2rem)]"
            aria-hidden="true"
          >
            <line
              x1={winningCoords.x1}
              y1={winningCoords.y1}
              x2={winningCoords.x2}
              y2={winningCoords.y2}
              stroke={winningStrokeColor}
              strokeWidth="10"
              strokeLinecap="round"
              pathLength={1}
              className="animate-win-line"
              style={{
                filter: `drop-shadow(0 0 12px ${winningGlowColor}) drop-shadow(0 0 24px ${winningGlowColor})`,
              }}
            />
          </svg>
        )}

        {/* End-of-game overlay (backdrop blur strictly on sibling scrim, card crisp & opaque) */}
        {isFinished && !opponentLeft && showOverlay && !overlayDismissed && (
          <div
            role="dialog"
            aria-modal="false"
            aria-label={resultHeadline}
            className="absolute inset-0 rounded-[28px] flex items-center justify-center p-4 overflow-hidden"
          >
            <div
              className="absolute inset-0 bg-slate-950/48 backdrop-blur-[2px]"
              aria-hidden="true"
            />
            <div className="relative z-10 dialog-surface w-full max-w-[300px] rounded-3xl p-5 sm:p-6 text-center animate-dialog-enter">
              <h2 className={`font-[var(--font-display)] text-3xl font-extrabold tracking-tight ${resultTone}`}>
                {resultHeadline}
              </h2>
              <p className="mt-1.5 text-sm text-slate-300">{resultSubtext}</p>

              <div className="mt-5 space-y-2.5">
                <button
                  type="button"
                  onClick={onRematch}
                  disabled={rematchPending || myRematch}
                  className="w-full min-h-[48px] px-4 rounded-xl bg-gradient-to-r from-cyan-400 to-sky-400 text-slate-950 text-sm font-bold hover:from-cyan-300 hover:to-sky-300 active:scale-[0.98] transition-all flex items-center justify-center gap-2 shadow-lg shadow-cyan-500/20 cursor-pointer disabled:opacity-75 disabled:cursor-default focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
                >
                  {rematchPending ? (
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <RotateCcw className="w-4 h-4" aria-hidden="true" />
                  )}
                  <span>
                    {myRematch
                      ? `Waiting for ${opponentDisplayName} (${rematchCount}/2)`
                      : oppRematch
                      ? 'Accept rematch (1/2)'
                      : 'Rematch'}
                  </span>
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setOverlayDismissed(true)}
                    className="flex-1 min-h-[44px] px-3 rounded-xl glass-tile text-xs font-semibold text-slate-200 hover:text-white hover:border-white/25 transition-all inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>View board</span>
                  </button>
                  <button
                    type="button"
                    onClick={onLeave}
                    disabled={leaving}
                    className="flex-1 min-h-[44px] px-3 rounded-xl glass-tile text-xs font-semibold text-slate-200 hover:text-rose-200 hover:border-rose-300/35 transition-all inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Leave</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Compact rematch controls shown below board if player toggled "View board" */}
      {isFinished && !opponentLeft && overlayDismissed && (
        <div className="flex items-center justify-center gap-2.5 flex-wrap">
          <button
            type="button"
            onClick={onRematch}
            disabled={rematchPending || myRematch}
            className="min-h-[46px] px-5 rounded-xl bg-gradient-to-r from-cyan-400 to-sky-400 text-slate-950 text-sm font-bold hover:from-cyan-300 hover:to-sky-300 transition-all inline-flex items-center gap-2 cursor-pointer disabled:opacity-75"
          >
            <RotateCcw className="w-4 h-4" aria-hidden="true" />
            <span>
              {myRematch
                ? `Waiting (${rematchCount}/2)`
                : oppRematch
                ? 'Accept rematch (1/2)'
                : 'Rematch'}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setOverlayDismissed(false)}
            className="min-h-[46px] px-4 rounded-xl glass-tile text-sm font-medium text-slate-200 hover:text-white transition-all inline-flex items-center gap-2 cursor-pointer"
          >
            <EyeOff className="w-4 h-4" aria-hidden="true" />
            <span>Show result</span>
          </button>
        </div>
      )}

      {/* Opponent accepted rematch subtle nudge when opponent clicked first */}
      {isFinished && !opponentLeft && oppRematch && !myRematch && overlayDismissed && (
        <p className="text-center text-sm text-cyan-200" aria-live="polite">
          {opponentDisplayName} wants a rematch.
        </p>
      )}

      {/* Leave room confirmation modal for active games */}
      {confirmLeaveOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Leave active game"
        >
          <div
            className="absolute inset-0 bg-slate-950/72 backdrop-blur-sm"
            aria-hidden="true"
            onClick={() => setConfirmLeaveOpen(false)}
          />
          <div className="relative z-10 dialog-surface w-full max-w-sm rounded-3xl p-6 text-center animate-dialog-enter">
            <h3 className="font-[var(--font-display)] text-xl font-bold text-white">
              Leave this match?
            </h3>
            <p className="mt-2 text-sm text-slate-300">
              {opponentDisplayName} will be notified immediately that you left the room.
            </p>
            <div className="mt-6 flex items-center gap-3">
              <button
                type="button"
                onClick={() => setConfirmLeaveOpen(false)}
                className="flex-1 min-h-[46px] px-4 rounded-xl glass-tile text-sm font-semibold text-slate-200 hover:text-white transition-all cursor-pointer"
              >
                Keep playing
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmLeaveOpen(false);
                  onLeave();
                }}
                disabled={leaving}
                className="flex-1 min-h-[46px] px-4 rounded-xl bg-rose-500 text-white text-sm font-bold hover:bg-rose-400 transition-all cursor-pointer disabled:opacity-50"
              >
                {leaving ? 'Leaving…' : 'Leave room'}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
});
GameView.displayName = 'GameView';
