const USERNAME_KEY = 'xo_live_username';
const SOUND_KEY = 'xo_live_sound_enabled';

export function loadUsername(): string | null {
  try {
    const raw = window.localStorage.getItem(USERNAME_KEY);
    if (!raw) return null;
    const trimmed = raw.trim();
    if (!trimmed || trimmed.length > 16) return null;
    return trimmed;
  } catch {
    return null;
  }
}

export function saveUsername(name: string): void {
  try {
    window.localStorage.setItem(USERNAME_KEY, name.trim());
  } catch {
    // Ignore storage quota or privacy mode errors
  }
}

export function loadSoundEnabled(): boolean {
  try {
    const raw = window.localStorage.getItem(SOUND_KEY);
    if (raw === null) return true;
    return raw === 'true';
  } catch {
    return true;
  }
}

export function saveSoundEnabled(enabled: boolean): void {
  try {
    window.localStorage.setItem(SOUND_KEY, enabled ? 'true' : 'false');
  } catch {
    // Ignore storage quota or privacy mode errors
  }
}
