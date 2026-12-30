import React, { memo } from 'react';
import { Trophy } from 'lucide-react';
import { RankedLeaderboardEntry } from '../types/game';

interface LeaderboardPanelProps {
  entries: RankedLeaderboardEntry[];
  myUid: string | null;
  loading: boolean;
}

const getRankStyles = (rank: number) => {
  if (rank === 1) {
    return 'text-amber-300 bg-amber-400/15 border border-amber-300/40';
  }
  if (rank === 2) {
    return 'text-slate-200 bg-slate-300/15 border border-slate-300/35';
  }
  if (rank === 3) {
    return 'text-orange-300 bg-orange-400/15 border border-orange-300/35';
  }
  return 'text-slate-400 bg-white/5 border border-white/10';
};

export const LeaderboardPanel: React.FC<LeaderboardPanelProps> = memo(
  ({ entries, myUid, loading }) => {
    const top10 = entries.slice(0, 10);
    const myEntry = myUid ? entries.find((e) => e.uid === myUid) ?? null : null;
    const isMyEntryInTop10 = myEntry ? myEntry.rank <= 10 : false;

    const renderRow = (entry: RankedLeaderboardEntry, isPinned = false) => {
      const isMe = entry.uid === myUid;
      return (
        <div
          key={`${isPinned ? 'pinned-' : ''}${entry.uid}`}
          className={`flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl transition-colors ${
            isMe
              ? 'bg-cyan-400/12 border border-cyan-300/35'
              : 'hover:bg-white/[0.04] border border-transparent'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <span
              className={`w-7 h-7 rounded-lg font-mono tabular-nums text-xs font-bold flex items-center justify-center shrink-0 ${getRankStyles(
                entry.rank
              )}`}
            >
              #{entry.rank}
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="text-sm font-semibold text-white truncate">
                  {entry.name}
                </span>
                {isMe && (
                  <span className="text-[11px] text-cyan-200 shrink-0">(you)</span>
                )}
              </div>
              <p className="text-xs font-mono tabular-nums text-slate-400">
                {entry.wins}W · {entry.losses}L · {entry.draws}D
              </p>
            </div>
          </div>

          <div className="text-right shrink-0">
            <div className="font-mono tabular-nums text-base font-bold text-white leading-none">
              {entry.wins}
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5">
              {entry.wins === 1 ? 'win' : 'wins'}
            </div>
          </div>
        </div>
      );
    };

    return (
      <section
        aria-label="Leaderboard"
        className="glass-panel rounded-3xl p-5 sm:p-6 flex flex-col gap-4 w-full min-w-0 overflow-hidden"
      >
        <div className="flex items-center justify-between gap-3">
          <h3 className="font-[var(--font-display)] text-lg sm:text-xl font-bold text-white flex items-center gap-2.5">
            <Trophy className="w-5 h-5 text-amber-300 shrink-0" aria-hidden="true" />
            <span>Leaderboard</span>
          </h3>
          {entries.length > 0 && (
            <span className="text-xs font-mono tabular-nums text-slate-400">
              Top {Math.min(10, entries.length)}
            </span>
          )}
        </div>

        {loading ? (
          <p className="text-sm text-slate-400 py-4 text-center">Loading rankings…</p>
        ) : top10.length === 0 ? (
          <p className="text-sm text-slate-400 py-6 text-center leading-relaxed">
            No ranked players yet — win a match to appear here.
          </p>
        ) : (
          <div className="space-y-1.5">
            {top10.map((entry) => renderRow(entry))}
            {myEntry && !isMyEntryInTop10 && (
              <>
                <div className="my-2 border-t border-white/10" aria-hidden="true" />
                {renderRow(myEntry, true)}
              </>
            )}
          </div>
        )}
      </section>
    );
  }
);
LeaderboardPanel.displayName = 'LeaderboardPanel';
