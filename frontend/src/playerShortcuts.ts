/**
 * Keyboard and speed rules for the lesson video player, kept free of React and the DOM so they
 * can be unit tested.
 *
 * Speeds stop at 2x on purpose: the server credits watched time up to twice real time, so faster
 * playback would silently stop counting towards lesson completion.
 */
export const playbackRates = [0.75, 1, 1.25, 1.5, 1.75, 2] as const;
export const SEEK_SECONDS = 10;
const rateKey = 'ileri.playbackRate';

export type PlayerAction =
  | { type: 'toggle' }
  | { type: 'seek'; seconds: number }
  | { type: 'mute' }
  | { type: 'fullscreen' }
  | { type: 'captions' }
  | { type: 'rate'; direction: 1 | -1 };

export interface KeyInput {
  key: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  /** Tag name of the focused element, e.g. "INPUT"; undefined or "BODY" when nothing is focused. */
  targetTag?: string;
  targetEditable?: boolean;
  /** True when focus is inside the player itself (the video or its toolbar). */
  insidePlayer?: boolean;
}

const typingTags = new Set(['INPUT', 'TEXTAREA', 'SELECT']);
const interactiveTags = new Set(['BUTTON', 'A', 'SUMMARY']);

/** Maps a key press to a player action, or null when the page should handle the key itself. */
export function shortcutAction(input: KeyInput): PlayerAction | null {
  if (input.ctrlKey || input.metaKey || input.altKey) return null;
  const tag = input.targetTag?.toUpperCase();
  if (input.targetEditable || (tag && typingTags.has(tag))) return null;
  const key = input.key;
  // Space and Enter must keep activating a focused button or link elsewhere on the page.
  if ((key === ' ' || key === 'Enter') && tag && interactiveTags.has(tag) && !input.insidePlayer)
    return null;
  switch (key) {
    case ' ':
    case 'k':
    case 'K':
      return { type: 'toggle' };
    case 'ArrowLeft':
    case 'j':
    case 'J':
      return { type: 'seek', seconds: -SEEK_SECONDS };
    case 'ArrowRight':
    case 'l':
    case 'L':
      return { type: 'seek', seconds: SEEK_SECONDS };
    case 'm':
    case 'M':
      return { type: 'mute' };
    case 'f':
    case 'F':
      return { type: 'fullscreen' };
    case 'c':
    case 'C':
      return { type: 'captions' };
    case '>':
      return { type: 'rate', direction: 1 };
    case '<':
      return { type: 'rate', direction: -1 };
    default:
      return null;
  }
}

/** The next supported speed in the given direction, staying at the ends of the range. */
export function nextRate(current: number, direction: 1 | -1): number {
  const index = playbackRates.findIndex((rate) => Math.abs(rate - current) < 0.001);
  const start = index === -1 ? playbackRates.indexOf(1) : index;
  const next = Math.min(playbackRates.length - 1, Math.max(0, start + direction));
  return playbackRates[next];
}

/** Position after seeking, kept inside the video. */
export function seekTarget(current: number, delta: number, duration: number): number {
  const end = Number.isFinite(duration) && duration > 0 ? duration : Number.POSITIVE_INFINITY;
  return Math.min(end, Math.max(0, current + delta));
}

export function savedRate(): number {
  try {
    const value = Number(localStorage.getItem(rateKey));
    return playbackRates.some((rate) => rate === value) ? value : 1;
  } catch {
    return 1;
  }
}
export function saveRate(rate: number) {
  try {
    localStorage.setItem(rateKey, String(rate));
  } catch {
    /* Speed still applies to this lesson. */
  }
}
