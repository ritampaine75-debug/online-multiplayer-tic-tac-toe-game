import React, { useState } from 'react';
import { Check, Copy, Link2, X } from 'lucide-react';
import { MarkX, MarkO } from './MarkIcons';
import { shareOrCopyInviteLink } from '../lib/shareInvite';

interface WaitingViewProps {
  mode: 'matchmaking' | 'private';
  roomCode: string;
  acceptedOpponentName?: string | null;
  onCancel: () => void;
  onCopySuccess: () => void;
  cancelling: boolean;
}

export const WaitingView: React.FC<WaitingViewProps> = ({
  mode,
  roomCode,
  acceptedOpponentName = null,
  onCancel,
  onCopySuccess,
  cancelling,
}) => {
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(roomCode);
      setCopiedCode(true);
      onCopySuccess();
      window.setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = roomCode;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.focus();
      textarea.select();
      try {
        document.execCommand('copy');
        setCopiedCode(true);
        onCopySuccess();
        window.setTimeout(() => setCopiedCode(false), 1800);
      } catch {
        // Ignore copy fallback failure
      }
      document.body.removeChild(textarea);
    }
  };

  const handleCopyLink = async () => {
    const result = await shareOrCopyInviteLink(roomCode);
    if (result === 'copied' || result === 'shared') {
      setCopiedLink(true);
      onCopySuccess();
      window.setTimeout(() => setCopiedLink(false), 1800);
    }
  };

  return (
    <section
      className="w-full flex-1 flex items-center justify-center px-4 py-8"
      aria-live="polite"
    >
      <div className="glass-panel w-full max-w-md rounded-3xl p-6 sm:p-8 text-center animate-panel-enter">
        {mode === 'matchmaking' ? (
          <>
            <div className="relative w-24 h-24 mx-auto mb-6 flex items-center justify-center" aria-hidden="true">
              <span className="absolute inset-0 rounded-full border border-cyan-300/35 animate-radar-pulse" />
              <span className="absolute inset-0 rounded-full border border-rose-300/30 animate-radar-pulse-delay" />
              <div className="w-16 h-16 rounded-full glass-tile flex items-center justify-center relative">
                <div className="absolute inset-0 rounded-full border-2 border-transparent border-t-cyan-300 border-r-rose-400/70 animate-radar-spin" />
                <div className="flex items-center gap-0.5">
                  <MarkX className="w-5 h-5" />
                  <MarkO className="w-5 h-5" />
                </div>
              </div>
            </div>

            <h2 className="font-[var(--font-display)] text-2xl sm:text-3xl font-bold tracking-tight text-white">
              Searching for a player…
            </h2>
            <p className="mt-2 text-sm text-slate-300 leading-relaxed max-w-xs mx-auto">
              Stay on this screen. The match begins automatically the moment another player joins.
            </p>
            <p className="mt-5 text-xs font-mono tabular-nums text-slate-400">
              Room {roomCode} · You play X
            </p>
            <button
              type="button"
              onClick={() => void handleCopyLink()}
              className="mt-4 w-full min-h-[44px] px-4 rounded-xl glass-tile text-xs font-semibold text-cyan-200 hover:text-white hover:border-cyan-300/40 transition-all flex items-center justify-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
            >
              {copiedLink ? (
                <>
                  <Check className="w-4 h-4 text-emerald-300" aria-hidden="true" />
                  <span>Invite link copied</span>
                </>
              ) : (
                <>
                  <Link2 className="w-4 h-4" aria-hidden="true" />
                  <span>Copy invite link</span>
                </>
              )}
            </button>
          </>
        ) : (
          <>
            <div className="flex items-center justify-center gap-2 mb-4" aria-hidden="true">
              <MarkX className="w-7 h-7" />
            </div>
            <h2 className="font-[var(--font-display)] text-2xl font-bold tracking-tight text-white">
              {acceptedOpponentName
                ? `Starting with ${acceptedOpponentName}…`
                : 'Waiting for opponent'}
            </h2>
            <p className="mt-2 text-sm text-slate-300">
              {acceptedOpponentName
                ? 'Waiting for your opponent to connect to the room.'
                : 'Share this 4-digit code or invite link with a friend to start the game.'}
            </p>

            <div className="my-6 py-5 px-4 rounded-2xl bg-slate-950/55 border border-white/12">
              <p className="text-xs text-slate-400 mb-2">Room code</p>
              <div
                className="font-mono tabular-nums text-5xl sm:text-6xl font-bold tracking-[0.22em] text-cyan-200 pl-[0.22em] select-all"
                aria-label={`Room code ${roomCode.split('').join(' ')}`}
              >
                {roomCode}
              </div>
            </div>

            <div className="space-y-2.5">
              <button
                type="button"
                onClick={() => void handleCopyCode()}
                className="w-full min-h-[48px] px-5 rounded-xl bg-gradient-to-r from-cyan-400 to-sky-400 text-slate-950 text-sm font-bold hover:from-cyan-300 hover:to-sky-300 active:scale-[0.98] transition-all flex items-center justify-center gap-2 shadow-lg shadow-cyan-500/20 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
              >
                {copiedCode ? (
                  <>
                    <Check className="w-4 h-4" aria-hidden="true" />
                    <span>Code copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4" aria-hidden="true" />
                    <span>Copy code</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => void handleCopyLink()}
                className="w-full min-h-[48px] px-5 rounded-xl glass-tile text-sm font-semibold text-cyan-200 hover:text-white hover:border-cyan-300/40 active:scale-[0.98] transition-all flex items-center justify-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
              >
                {copiedLink ? (
                  <>
                    <Check className="w-4 h-4 text-emerald-300" aria-hidden="true" />
                    <span>Invite link copied</span>
                  </>
                ) : (
                  <>
                    <Link2 className="w-4 h-4" aria-hidden="true" />
                    <span>Copy invite link</span>
                  </>
                )}
              </button>
            </div>
          </>
        )}

        <button
          type="button"
          onClick={onCancel}
          disabled={cancelling}
          className="mt-3 w-full min-h-[48px] px-5 rounded-xl glass-tile text-sm font-semibold text-slate-200 hover:text-white hover:border-white/25 active:scale-[0.98] transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
        >
          <X className="w-4 h-4" aria-hidden="true" />
          <span>{cancelling ? 'Cancelling…' : 'Cancel'}</span>
        </button>
      </div>
    </section>
  );
};
