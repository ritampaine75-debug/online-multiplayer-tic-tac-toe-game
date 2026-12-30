import React, { memo } from 'react';
import { PlayerSymbol } from '../types/game';

interface MarkProps {
  className?: string;
  animate?: boolean;
  preview?: boolean;
}

export const MarkX: React.FC<MarkProps> = memo(
  ({ className = 'w-14 h-14', animate = false, preview = false }) => (
    <svg
      viewBox="0 0 100 100"
      fill="none"
      aria-hidden="true"
      className={`${className} ${preview ? 'opacity-25' : 'glow-x'} ${animate ? 'animate-mark-pop' : ''}`}
    >
      <line
        x1="22"
        y1="22"
        x2="78"
        y2="78"
        stroke="currentColor"
        strokeWidth="12"
        strokeLinecap="round"
        pathLength={100}
        className={`text-cyan-300 ${animate ? 'animate-stroke-draw' : ''}`}
      />
      <line
        x1="78"
        y1="22"
        x2="22"
        y2="78"
        stroke="currentColor"
        strokeWidth="12"
        strokeLinecap="round"
        pathLength={100}
        className={`text-cyan-300 ${animate ? 'animate-stroke-draw-delay' : ''}`}
      />
    </svg>
  )
);
MarkX.displayName = 'MarkX';

export const MarkO: React.FC<MarkProps> = memo(
  ({ className = 'w-14 h-14', animate = false, preview = false }) => (
    <svg
      viewBox="0 0 100 100"
      fill="none"
      aria-hidden="true"
      className={`${className} ${preview ? 'opacity-25' : 'glow-o'} ${animate ? 'animate-mark-pop' : ''}`}
    >
      <circle
        cx="50"
        cy="50"
        r="30"
        stroke="currentColor"
        strokeWidth="12"
        strokeLinecap="round"
        pathLength={100}
        className={`text-rose-400 ${animate ? 'animate-stroke-draw' : ''}`}
      />
    </svg>
  )
);
MarkO.displayName = 'MarkO';

export const SymbolBadge: React.FC<{ symbol: PlayerSymbol; size?: 'sm' | 'md' }> = memo(
  ({ symbol, size = 'md' }) => {
    const box = size === 'sm' ? 'w-6 h-6 rounded-md' : 'w-8 h-8 rounded-lg';
    const icon = size === 'sm' ? 'w-3.5 h-3.5' : 'w-5 h-5';
    const surface =
      symbol === 'X'
        ? 'bg-cyan-400/12 border border-cyan-300/30 text-cyan-300 glow-x-soft'
        : 'bg-rose-400/12 border border-rose-300/30 text-rose-400 glow-o-soft';

    return (
      <span className={`inline-flex items-center justify-center shrink-0 ${box} ${surface}`} aria-hidden="true">
        {symbol === 'X' ? (
          <svg viewBox="0 0 100 100" fill="none" className={icon}>
            <line x1="20" y1="20" x2="80" y2="80" stroke="currentColor" strokeWidth="14" strokeLinecap="round" />
            <line x1="80" y1="20" x2="20" y2="80" stroke="currentColor" strokeWidth="14" strokeLinecap="round" />
          </svg>
        ) : (
          <svg viewBox="0 0 100 100" fill="none" className={icon}>
            <circle cx="50" cy="50" r="30" stroke="currentColor" strokeWidth="14" />
          </svg>
        )}
      </span>
    );
  }
);
SymbolBadge.displayName = 'SymbolBadge';
