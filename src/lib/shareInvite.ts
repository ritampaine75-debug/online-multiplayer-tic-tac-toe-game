import { buildInviteUrl } from '../lib/gameLogic';

/**
 * Shares or copies the invite link `?room=CODE`.
 * Uses navigator.share when supported (e.g. mobile devices), falling back to clipboard copy.
 * Returns `'shared' | 'copied' | 'cancelled' | 'failed'`.
 */
export async function shareOrCopyInviteLink(
  roomCode: string
): Promise<'shared' | 'copied' | 'cancelled' | 'failed'> {
  const url = buildInviteUrl(roomCode);

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({
        title: 'XO Live — Tic Tac Toe Invite',
        text: `Join my Tic Tac Toe room (${roomCode}) on XO Live.`,
        url,
      });
      return 'shared';
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return 'cancelled';
      }
      // Fall through to clipboard copy if share API fails for another reason
    }
  }

  try {
    await navigator.clipboard.writeText(url);
    return 'copied';
  } catch {
    const textarea = document.createElement('textarea');
    textarea.value = url;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    try {
      const ok = document.execCommand('copy');
      document.body.removeChild(textarea);
      return ok ? 'copied' : 'failed';
    } catch {
      document.body.removeChild(textarea);
      return 'failed';
    }
  }
}
