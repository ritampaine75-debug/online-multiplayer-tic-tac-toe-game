import React from 'react';
import { Volume2, VolumeX } from 'lucide-react';

interface TopHeaderProps {
  soundEnabled: boolean;
  onToggleSound: () => void;
  onGoHome?: () => void;
  canGoHome?: boolean;
}

export const TopHeader: React.FC<TopHeaderProps> = ({
  soundEnabled,
  onToggleSound,
  onGoHome,
  canGoHome = false,
}) => {
  return (
    <header className="relative z-20 w-full max-w-5xl mx-auto px-4 sm:px-6 pt-4 pb-2 flex items-center justify-between gap-4">
      {canGoHome && onGoHome ? (
        <button
          type="button"
          onClick={onGoHome}
          className="font-[var(--font-display)] text-xl sm:text-2xl font-bold tracking-tight text-white hover:text-cyan-200 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 rounded-lg px-1 -ml-1 min-h-[44px] flex items-center"
          aria-label="XO Live — back to home"
        >
          XO Live
        </button>
      ) : (
        <h1 className="font-[var(--font-display)] text-xl sm:text-2xl font-bold tracking-tight text-white whitespace-nowrap shrink-0 min-h-[44px] flex items-center">
          XO Live
        </h1>
      )}

      <button
        type="button"
        onClick={onToggleSound}
        aria-label={soundEnabled ? 'Mute sound effects' : 'Enable sound effects'}
        aria-pressed={soundEnabled}
        className="glass-tile min-h-[44px] min-w-[44px] px-3.5 rounded-xl flex items-center justify-center gap-2 text-sm font-medium text-slate-200 hover:text-white hover:border-white/25 active:scale-[0.97] transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 shrink-0 whitespace-nowrap"
      >
        {soundEnabled ? (
          <>
            <Volume2 className="w-4 h-4 text-cyan-300" aria-hidden="true" />
            <span className="hidden sm:inline">Sound on</span>
          </>
        ) : (
          <>
            <VolumeX className="w-4 h-4 text-slate-400" aria-hidden="true" />
            <span className="hidden sm:inline">Sound off</span>
          </>
        )}
      </button>
    </header>
  );
};
