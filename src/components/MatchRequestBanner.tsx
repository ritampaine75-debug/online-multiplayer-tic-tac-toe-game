import React, { memo } from 'react';
import { Check, Loader2, Swords, X } from 'lucide-react';
import { MatchRequest } from '../types/game';

interface IncomingRequestModalProps {
  request: MatchRequest;
  secondsLeft: number;
  busyAction: 'accept' | 'decline' | null;
  onAccept: (request: MatchRequest) => void;
  onDecline: (request: MatchRequest) => void;
}

export const IncomingRequestModal: React.FC<IncomingRequestModalProps> = memo(
  ({ request, secondsLeft, busyAction, onAccept, onDecline }) => {
    const isBusy = busyAction !== null;

    return (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center p-4"
        role="dialog"
        aria-modal="true"
        aria-label={`Incoming match request from ${request.fromName}`}
      >
        <div
          className="absolute inset-0 bg-slate-950/72 backdrop-blur-sm"
          aria-hidden="true"
        />
        <div className="relative z-10 dialog-surface w-full max-w-sm rounded-3xl p-6 text-center animate-dialog-enter">
          <div
            className="w-14 h-14 mx-auto mb-4 rounded-2xl bg-cyan-400/15 border border-cyan-300/35 flex items-center justify-center text-cyan-300"
            aria-hidden="true"
          >
            <Swords className="w-7 h-7" />
          </div>

          <h2 className="font-[var(--font-display)] text-2xl font-bold text-white tracking-tight">
            {request.fromName} wants to play
          </h2>
          <p className="mt-2 text-sm text-slate-300">
            Accept to start a live Tic Tac Toe match. You will play as X.
          </p>

          <p className="mt-3 text-xs font-mono tabular-nums text-slate-400">
            Expires in {Math.max(0, secondsLeft)}s
          </p>

          <div className="mt-6 flex items-center gap-3">
            <button
              type="button"
              onClick={() => onDecline(request)}
              disabled={isBusy}
              className="flex-1 min-h-[48px] px-4 rounded-xl glass-tile text-sm font-semibold text-slate-200 hover:text-rose-200 hover:border-rose-300/35 transition-all inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400"
            >
              {busyAction === 'decline' ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : (
                <X className="w-4 h-4" aria-hidden="true" />
              )}
              <span>Decline</span>
            </button>
            <button
              type="button"
              onClick={() => onAccept(request)}
              disabled={isBusy}
              className="flex-1 min-h-[48px] px-4 rounded-xl bg-gradient-to-r from-cyan-400 to-sky-400 text-slate-950 text-sm font-bold hover:from-cyan-300 hover:to-sky-300 active:scale-[0.98] transition-all inline-flex items-center justify-center gap-1.5 shadow-lg shadow-cyan-500/20 cursor-pointer disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
            >
              {busyAction === 'accept' ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : (
                <Check className="w-4 h-4" aria-hidden="true" />
              )}
              <span>Accept</span>
            </button>
          </div>
        </div>
      </div>
    );
  }
);
IncomingRequestModal.displayName = 'IncomingRequestModal';

interface OutgoingRequestBannerProps {
  request: MatchRequest;
  secondsLeft: number;
  cancelling: boolean;
  onCancel: () => void;
}

export const OutgoingRequestBanner: React.FC<OutgoingRequestBannerProps> = memo(
  ({ request, secondsLeft, cancelling, onCancel }) => {
    return (
      <div
        role="status"
        aria-live="polite"
        className="glass-panel rounded-2xl px-4 py-3.5 border-cyan-300/40 bg-cyan-500/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3 animate-panel-enter"
      >
        <div className="flex items-center gap-3 text-sm text-cyan-100 min-w-0">
          <Loader2 className="w-4 h-4 text-cyan-300 animate-spin shrink-0" aria-hidden="true" />
          <div className="min-w-0">
            <p className="truncate">
              Request sent to <strong className="font-semibold text-white">{request.toName}</strong> — waiting for response…
            </p>
            <p className="text-xs font-mono tabular-nums text-cyan-200/80 mt-0.5">
              Expires in {Math.max(0, secondsLeft)}s
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onCancel}
          disabled={cancelling}
          className="min-h-[40px] px-4 rounded-xl glass-tile text-xs font-semibold text-white hover:text-rose-200 hover:border-rose-300/35 transition-all cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          {cancelling ? 'Cancelling…' : 'Cancel'}
        </button>
      </div>
    );
  }
);
OutgoingRequestBanner.displayName = 'OutgoingRequestBanner';
