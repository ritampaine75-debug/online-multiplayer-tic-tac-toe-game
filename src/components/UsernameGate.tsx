import React, { useState, useEffect, useRef } from 'react';
import { ArrowRight, X } from 'lucide-react';
import { validateUsername } from '../lib/gameLogic';
import { MarkX, MarkO } from './MarkIcons';

interface UsernameGateProps {
  initialValue?: string;
  mode: 'first-time' | 'edit';
  onSave: (name: string) => void;
  onCancel?: () => void;
}

export const UsernameGate: React.FC<UsernameGateProps> = ({
  initialValue = '',
  mode,
  onSave,
  onCancel,
}) => {
  const [value, setValue] = useState(initialValue);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const res = validateUsername(value);
    if (!res.valid) {
      setError(res.error || 'Please enter a valid username.');
      return;
    }
    setError(null);
    onSave(res.cleaned);
  };

  const formContent = (
    <div
      className={`w-full max-w-md rounded-3xl p-6 sm:p-8 ${
        mode === 'edit' ? 'relative z-10 dialog-surface animate-dialog-enter' : 'glass-panel animate-panel-enter'
      }`}
    >
      <div className="flex items-start justify-between gap-4 mb-6">
        <div>
          <div className="flex items-center gap-2.5 mb-4" aria-hidden="true">
            <MarkX className="w-7 h-7" />
            <MarkO className="w-7 h-7" />
          </div>
          <h2 className="font-[var(--font-display)] text-2xl sm:text-3xl font-bold tracking-tight text-white">
            {mode === 'first-time' ? 'Choose your player name' : 'Edit player name'}
          </h2>
          <p className="mt-2 text-sm text-slate-300 leading-relaxed">
            {mode === 'first-time'
              ? 'Opponents will see this name during live matches. You can change it anytime.'
              : 'Your new name will appear in future matches and rooms.'}
          </p>
        </div>

        {mode === 'edit' && onCancel && (
          <button
            type="button"
            onClick={onCancel}
            aria-label="Close name editor"
            className="min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 -mr-2 -mt-2"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <div>
          <div className="flex items-center justify-between mb-2">
            <label htmlFor="username-input" className="text-sm font-medium text-slate-200">
              Username
            </label>
            <span className="text-xs font-mono tabular-nums text-slate-400">
              {value.trim().length}/16
            </span>
          </div>
          <input
            ref={inputRef}
            id="username-input"
            type="text"
            value={value}
            maxLength={16}
            autoComplete="nickname"
            placeholder="e.g. Alex"
            onChange={(e) => {
              setValue(e.target.value);
              if (error) setError(null);
            }}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? 'username-error' : undefined}
            className="w-full min-h-[48px] px-4 rounded-xl bg-slate-950/60 border border-white/15 text-base text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-300/70 focus:ring-2 focus:ring-cyan-400/25 transition-all"
          />
          {error && (
            <p id="username-error" role="alert" className="mt-2 text-sm text-rose-300">
              {error}
            </p>
          )}
        </div>

        <div className="flex items-center gap-3 pt-1">
          {mode === 'edit' && onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="flex-1 min-h-[48px] px-5 rounded-xl glass-tile text-sm font-semibold text-slate-200 hover:text-white hover:border-white/25 transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
            >
              Cancel
            </button>
          )}
          <button
            type="submit"
            className="flex-1 min-h-[48px] px-5 rounded-xl bg-gradient-to-r from-cyan-400 to-sky-400 text-slate-950 text-sm font-bold tracking-wide hover:from-cyan-300 hover:to-sky-300 active:scale-[0.98] transition-all flex items-center justify-center gap-2 shadow-lg shadow-cyan-500/20 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950 whitespace-nowrap"
          >
            <span>{mode === 'first-time' ? 'Continue' : 'Save name'}</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </form>
    </div>
  );

  if (mode === 'edit') {
    return (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center p-4"
        role="dialog"
        aria-modal="true"
        aria-label="Edit player name"
      >
        <div
          className="absolute inset-0 bg-slate-950/72 backdrop-blur-sm"
          aria-hidden="true"
          onClick={onCancel}
        />
        {formContent}
      </div>
    );
  }

  return (
    <div className="w-full flex-1 flex items-center justify-center px-4 py-8">
      {formContent}
    </div>
  );
};
