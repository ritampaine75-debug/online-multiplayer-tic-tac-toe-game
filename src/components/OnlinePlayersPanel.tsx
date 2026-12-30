import React, { memo } from 'react';
import { Loader2, Swords, Users } from 'lucide-react';
import { OnlinePlayerEntry, PresenceStatus } from '../types/game';

interface OnlinePlayersPanelProps {
  players: OnlinePlayerEntry[];
  canSendRequest: boolean;
  sendingToUid: string | null;
  onChallenge: (player: OnlinePlayerEntry) => void;
}

const statusLabelMap: Record<PresenceStatus, string> = {
  lobby: 'In lobby',
  searching: 'Searching',
  'in-game': 'In game',
};

const statusTextClassMap: Record<PresenceStatus, string> = {
  lobby: 'text-emerald-200',
  searching: 'text-amber-200',
  'in-game': 'text-slate-400',
};

export const OnlinePlayersPanel: React.FC<OnlinePlayersPanelProps> = memo(
  ({ players, canSendRequest, sendingToUid, onChallenge }) => {
    return (
      <section
        aria-label="Online players"
        className="glass-panel rounded-3xl p-5 sm:p-6 flex flex-col gap-4 w-full min-w-0 overflow-hidden"
      >
        <div className="flex items-center justify-between gap-3">
          <h3 className="font-[var(--font-display)] text-lg sm:text-xl font-bold text-white flex items-center gap-2.5">
            <Users className="w-5 h-5 text-emerald-300 shrink-0" aria-hidden="true" />
            <span>Online players</span>
          </h3>
          <span className="text-xs font-mono tabular-nums text-slate-400">
            {players.length} online
          </span>
        </div>

        {players.length === 0 ? (
          <p className="text-sm text-slate-400 py-6 text-center">
            No other players online right now.
          </p>
        ) : (
          <ul className="space-y-2 max-h-72 overflow-y-auto pr-0.5">
            {players.map((player) => {
              const isAvailable = player.status === 'lobby';
              const isSending = sendingToUid === player.uid;
              const disabled = !isAvailable || !canSendRequest || sendingToUid !== null;

              return (
                <li
                  key={player.uid}
                  className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-2xl glass-tile"
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      aria-hidden="true"
                      style={{
                        backgroundColor: isAvailable ? '#34d399' : '#fbbf24',
                        boxShadow: isAvailable
                          ? '0 0 8px rgba(52, 211, 153, 0.7)'
                          : '0 0 8px rgba(251, 191, 36, 0.45)',
                      }}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-white truncate">
                        {player.name}
                      </p>
                      <p className={`text-xs ${statusTextClassMap[player.status]}`}>
                        {statusLabelMap[player.status]}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onChallenge(player)}
                    disabled={disabled}
                    aria-label={`Challenge ${player.name}`}
                    className="min-h-[44px] px-3.5 rounded-xl bg-cyan-400/15 border border-cyan-300/35 text-xs font-semibold text-cyan-200 hover:bg-cyan-400/25 hover:text-white active:scale-[0.97] transition-all inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
                  >
                    {isSending ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Swords className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    <span>{isSending ? 'Sending…' : 'Challenge'}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    );
  }
);
OnlinePlayersPanel.displayName = 'OnlinePlayersPanel';
