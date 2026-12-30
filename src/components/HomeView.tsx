import React, { useState } from 'react';
import { ArrowRight, KeyRound, Pencil, Plus, Shuffle, Loader2 } from 'lucide-react';
import {
  MatchRequest,
  OnlinePlayerEntry,
  RankedLeaderboardEntry,
} from '../types/game';
import { MarkX, MarkO } from './MarkIcons';
import { OnlinePlayersPanel } from './OnlinePlayersPanel';
import { LeaderboardPanel } from './LeaderboardPanel';
import { OutgoingRequestBanner } from './MatchRequestBanner';

interface HomeViewProps {
  username: string;
  myUid: string | null;
  isConnected: boolean;
  busyAction: 'random' | 'create' | 'join' | null;
  error: string | null;
  notice: string | null;
  onlinePlayers: OnlinePlayerEntry[];
  leaderboardEntries: RankedLeaderboardEntry[];
  leaderboardLoading: boolean;
  outgoingRequest: MatchRequest | null;
  outgoingSecondsLeft: number;
  sendingRequestToUid: string | null;
  cancellingRequest: boolean;
  hasIncomingPending: boolean;
  onClearError: () => void;
  onClearNotice: () => void;
  onEditUsername: () => void;
  onFindRandom: () => void;
  onCreateRoom: () => void;
  onJoinRoom: (code: string) => void;
  onChallengePlayer: (player: OnlinePlayerEntry) => void;
  onCancelOutgoingRequest: () => void;
}

export const HomeView: React.FC<HomeViewProps> = ({
  username,
  myUid,
  isConnected,
  busyAction,
  error,
  notice,
  onlinePlayers,
  leaderboardEntries,
  leaderboardLoading,
  outgoingRequest,
  outgoingSecondsLeft,
  sendingRequestToUid,
  cancellingRequest,
  hasIncomingPending,
  onClearError,
  onClearNotice,
  onEditUsername,
  onFindRandom,
  onCreateRoom,
  onJoinRoom,
  onChallengePlayer,
  onCancelOutgoingRequest,
}) => {
  const [roomCode, setRoomCode] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);

  const displayedError = localError || error;
  const hasPendingChallenge = outgoingRequest !== null || sendingRequestToUid !== null || hasIncomingPending;
  const isBusy = busyAction !== null || hasPendingChallenge;

  const handleJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const digits = roomCode.replace(/\D/g, '').slice(0, 4);
    if (digits.length !== 4) {
      setLocalError('Enter a 4-digit room code.');
      return;
    }
    setLocalError(null);
    onClearError();
    onJoinRoom(digits);
  };

  return (
    <main className="w-full max-w-5xl mx-auto flex-1 flex flex-col justify-center px-4 sm:px-6 py-6 sm:py-8 gap-8">
      {/* Outgoing challenge waiting banner */}
      {outgoingRequest && (
        <OutgoingRequestBanner
          request={outgoingRequest}
          secondsLeft={outgoingSecondsLeft}
          cancelling={cancellingRequest}
          onCancel={onCancelOutgoingRequest}
        />
      )}

      {/* Info notice (e.g. challenge declined / expired) */}
      {notice && !displayedError && (
        <div
          role="status"
          className="rounded-2xl px-4 py-3 bg-indigo-500/15 border border-indigo-300/35 text-sm text-indigo-100 flex items-center justify-between gap-3 animate-panel-enter"
        >
          <span>{notice}</span>
          <button
            type="button"
            onClick={onClearNotice}
            className="text-xs font-semibold text-indigo-200 hover:text-white underline whitespace-nowrap cursor-pointer min-h-[36px] px-1"
          >
            Dismiss
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
        {/* Left column: Hero intro + current player identity */}
        <section className="lg:col-span-6 min-w-0 space-y-6 animate-panel-enter">
          <div className="inline-flex items-center gap-3">
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0"
              aria-hidden="true"
              style={{
                backgroundColor: isConnected ? '#34d399' : '#fbbf24',
                boxShadow: isConnected
                  ? '0 0 10px rgba(52,211,153,0.7)'
                  : '0 0 10px rgba(251,191,36,0.7)',
              }}
            />
            <span className="text-sm text-slate-300">
              {isConnected ? 'Online lobby ready' : 'Connecting to server…'}
            </span>
          </div>

          <h2 className="font-[var(--font-display)] text-[clamp(2.25rem,4.6vw,3.75rem)] font-extrabold leading-[1.06] tracking-tight text-white [text-wrap:balance]">
            Tic Tac Toe, played live.
          </h2>

          <p className="text-base text-slate-300 leading-relaxed max-w-md">
            Challenge a random online opponent, invite a friend with a link or 4-digit code, or pick someone live from the lobby below.
          </p>

          {/* Compact player identity row */}
          <div className="pt-1 flex items-center gap-3 flex-wrap">
            <span className="text-sm text-slate-400">Playing as</span>
            <span className="font-[var(--font-display)] text-base font-semibold text-white">
              {username}
            </span>
            <button
              type="button"
              onClick={onEditUsername}
              disabled={isBusy}
              className="min-h-[40px] px-3 rounded-lg glass-tile text-xs font-medium text-cyan-200 hover:text-white hover:border-cyan-300/40 transition-all inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 whitespace-nowrap"
            >
              <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Edit name</span>
            </button>
          </div>

          {/* Subtle glass emblem board visible on desktop */}
          <div
            className="hidden lg:grid grid-cols-3 gap-2.5 w-44 pt-2 opacity-90 select-none"
            aria-hidden="true"
          >
            {(['X', '', 'O', '', 'X', '', 'O', '', 'X'] as const).map((cell, idx) => (
              <div
                key={idx}
                className="aspect-square rounded-xl glass-tile flex items-center justify-center"
              >
                {cell === 'X' && <MarkX className="w-6 h-6" />}
                {cell === 'O' && <MarkO className="w-6 h-6" />}
              </div>
            ))}
          </div>
        </section>

        {/* Right column: Mode action cards */}
        <section className="lg:col-span-6 min-w-0 space-y-4 animate-panel-enter">
          {displayedError && (
            <div
              role="alert"
              className="rounded-2xl px-4 py-3 bg-rose-500/14 border border-rose-400/35 text-sm text-rose-100 flex items-center justify-between gap-3"
            >
              <span>{displayedError}</span>
              <button
                type="button"
                onClick={() => {
                  setLocalError(null);
                  onClearError();
                }}
                className="text-xs font-semibold text-rose-200 hover:text-white underline whitespace-nowrap cursor-pointer min-h-[36px] px-1"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* Primary card: Find Random Player */}
          <button
            type="button"
            onClick={() => {
              setLocalError(null);
              onClearError();
              onFindRandom();
            }}
            disabled={isBusy || !isConnected}
            className="w-full text-left glass-panel rounded-3xl p-5 sm:p-6 hover:border-cyan-300/40 active:scale-[0.99] transition-all cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
          >
            <div className="flex items-center justify-between gap-4">
              <div className="space-y-1.5">
                <h3 className="font-[var(--font-display)] text-xl font-bold text-white flex items-center gap-2.5">
                  <Shuffle className="w-5 h-5 text-cyan-300 shrink-0" aria-hidden="true" />
                  <span>Find random player</span>
                </h3>
                <p className="text-sm text-slate-300">
                  Match with a real online player in the queue right now.
                </p>
              </div>
              <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-cyan-400 to-sky-400 text-slate-950 flex items-center justify-center shrink-0 shadow-lg shadow-cyan-500/20 group-hover:translate-x-0.5 transition-transform">
                {busyAction === 'random' ? (
                  <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
                ) : (
                  <ArrowRight className="w-5 h-5" aria-hidden="true" />
                )}
              </div>
            </div>
          </button>

          {/* Secondary card: Create Private Room */}
          <button
            type="button"
            onClick={() => {
              setLocalError(null);
              onClearError();
              onCreateRoom();
            }}
            disabled={isBusy || !isConnected}
            className="w-full text-left glass-panel rounded-3xl p-5 sm:p-6 hover:border-rose-300/40 active:scale-[0.99] transition-all cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-300"
          >
            <div className="flex items-center justify-between gap-4">
              <div className="space-y-1.5">
                <h3 className="font-[var(--font-display)] text-xl font-bold text-white flex items-center gap-2.5">
                  <Plus className="w-5 h-5 text-rose-400 shrink-0" aria-hidden="true" />
                  <span>Create room</span>
                </h3>
                <p className="text-sm text-slate-300">
                  Generate a private 4-digit code or shareable invite link.
                </p>
              </div>
              <div className="w-11 h-11 rounded-2xl glass-tile text-rose-300 flex items-center justify-center shrink-0 group-hover:border-rose-300/40 group-hover:text-rose-200 transition-colors">
                {busyAction === 'create' ? (
                  <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
                ) : (
                  <ArrowRight className="w-5 h-5" aria-hidden="true" />
                )}
              </div>
            </div>
          </button>

          {/* Tertiary card: Join Room */}
          <div className="glass-panel rounded-3xl p-5 sm:p-6">
            <h3 className="font-[var(--font-display)] text-xl font-bold text-white flex items-center gap-2.5 mb-1.5">
              <KeyRound className="w-5 h-5 text-indigo-300 shrink-0" aria-hidden="true" />
              <span>Join room</span>
            </h3>
            <p className="text-sm text-slate-300 mb-4">
              Enter your friend’s 4-digit room code to join as O.
            </p>
            <form onSubmit={handleJoinSubmit} noValidate className="flex items-stretch gap-2.5">
              <label htmlFor="join-room-code" className="sr-only">
                4-digit room code
              </label>
              <input
                id="join-room-code"
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={4}
                placeholder="0000"
                value={roomCode}
                onChange={(e) => {
                  const digits = e.target.value.replace(/\D/g, '').slice(0, 4);
                  setRoomCode(digits);
                  if (localError) setLocalError(null);
                  if (error) onClearError();
                }}
                disabled={isBusy}
                className="flex-1 min-w-0 min-h-[48px] px-4 rounded-xl bg-slate-950/60 border border-white/15 font-mono tabular-nums text-lg font-semibold tracking-[0.26em] text-center text-white placeholder:text-slate-600 placeholder:tracking-[0.26em] focus:outline-none focus:border-cyan-300/70 focus:ring-2 focus:ring-cyan-400/25 transition-all disabled:opacity-60"
              />
              <button
                type="submit"
                disabled={isBusy || !isConnected || roomCode.length !== 4}
                className="min-h-[48px] px-5 sm:px-6 rounded-xl bg-white/12 border border-white/20 text-sm font-semibold text-white hover:bg-white/20 active:scale-[0.98] transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 whitespace-nowrap shrink-0"
              >
                {busyAction === 'join' ? (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                ) : (
                  <span>Join</span>
                )}
              </button>
            </form>
          </div>
        </section>
      </div>

      {/* Bottom 2-column live panels: Online players & Leaderboard */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start animate-panel-enter">
        <div className="lg:col-span-6 min-w-0">
          <OnlinePlayersPanel
            players={onlinePlayers}
            canSendRequest={isConnected && !isBusy}
            sendingToUid={sendingRequestToUid}
            onChallenge={onChallengePlayer}
          />
        </div>
        <div className="lg:col-span-6 min-w-0">
          <LeaderboardPanel
            entries={leaderboardEntries}
            myUid={myUid}
            loading={leaderboardLoading}
          />
        </div>
      </div>
    </main>
  );
};
