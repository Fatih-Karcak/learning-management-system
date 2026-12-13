import { describe, expect, it } from 'vitest';
import { nextRate, playbackRates, seekTarget, shortcutAction } from './playerShortcuts';

describe('player shortcuts', () => {
  it('maps the common video keys', () => {
    expect(shortcutAction({ key: ' ' })).toEqual({ type: 'toggle' });
    expect(shortcutAction({ key: 'k' })).toEqual({ type: 'toggle' });
    expect(shortcutAction({ key: 'ArrowLeft' })).toEqual({ type: 'seek', seconds: -10 });
    expect(shortcutAction({ key: 'l' })).toEqual({ type: 'seek', seconds: 10 });
    expect(shortcutAction({ key: 'm' })).toEqual({ type: 'mute' });
    expect(shortcutAction({ key: 'F' })).toEqual({ type: 'fullscreen' });
    expect(shortcutAction({ key: '>' })).toEqual({ type: 'rate', direction: 1 });
    expect(shortcutAction({ key: 'x' })).toBeNull();
  });

  it('never steals keys while the user types or uses browser shortcuts', () => {
    for (const targetTag of ['INPUT', 'TEXTAREA', 'SELECT', 'input'])
      expect(shortcutAction({ key: 'k', targetTag })).toBeNull();
    expect(shortcutAction({ key: ' ', targetTag: 'DIV', targetEditable: true })).toBeNull();
    expect(shortcutAction({ key: 'ArrowLeft', ctrlKey: true })).toBeNull();
    expect(shortcutAction({ key: 'f', metaKey: true })).toBeNull();
  });

  it('lets space activate a focused button outside the player', () => {
    expect(shortcutAction({ key: ' ', targetTag: 'BUTTON' })).toBeNull();
    expect(shortcutAction({ key: ' ', targetTag: 'BUTTON', insidePlayer: true })).toEqual({
      type: 'toggle',
    });
    expect(shortcutAction({ key: 'ArrowRight', targetTag: 'BUTTON' })).toEqual({
      type: 'seek',
      seconds: 10,
    });
  });

  it('steps through speeds and stops at the ends', () => {
    expect(nextRate(1, 1)).toBe(1.25);
    expect(nextRate(1, -1)).toBe(0.75);
    expect(nextRate(2, 1)).toBe(2);
    expect(nextRate(0.75, -1)).toBe(0.75);
    expect(nextRate(3, 1)).toBe(1.25);
    // The server credits at most 2x real time; the menu must never offer more.
    expect(Math.max(...playbackRates)).toBe(2);
  });

  it('keeps seeking inside the video', () => {
    expect(seekTarget(5, -10, 100)).toBe(0);
    expect(seekTarget(95, 10, 100)).toBe(100);
    expect(seekTarget(30, 10, Number.NaN)).toBe(40);
  });
});
