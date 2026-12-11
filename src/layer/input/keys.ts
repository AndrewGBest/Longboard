// Keyboard and remote mapping. IR and Flirc-style remotes arrive as keyboards,
// and HDMI-CEC is translated to key events by an external helper, so this one
// table covers all three.
import type { Action } from '../../shared/actions';
import { actionFor, type ActionName } from '../../shared/config';

/** The parts of a key event the mapping reads, so tests can pass a plain object. */
export interface KeyLike {
  key: string;
  ctrlKey?: boolean;
  altKey?: boolean;
  metaKey?: boolean;
  shiftKey?: boolean;
}

/**
 * What the keys mean now: moving the highlight, a player's keys, or typing
 * in a field. "picture" is a player that is one part of a longer page, with
 * the highlight on its picture: the player's keys, except that OK selects
 * (it fills the screen with the picture).
 */
export type Mode = 'browse' | 'player' | 'picture' | 'text';

/** Whether the arrows and the skip keys are a player's in this mode. */
export const watching = (mode: Mode): boolean => mode === 'player' || mode === 'picture';

/** Seconds skipped by one press of a seek key. */
const SEEK_STEP = 10;

/**
 * `overrides` are the user's own mappings from the config file; they win over
 * the built-in table. While typing in a text field only non-character keys
 * can be remapped, so a mapping never eats a letter. An override of "none"
 * hands the key to the page untouched.
 */
export function keyToAction(
  e: KeyLike,
  mode: Mode,
  overrides: Readonly<Record<string, ActionName>> = {},
): Action | null {
  if (e.altKey || e.metaKey) return null;

  const spec = e.ctrlKey ? `Ctrl+${e.key.length === 1 ? e.key.toLowerCase() : e.key}` : e.key;
  if (Object.hasOwn(overrides, spec) && !(mode === 'text' && !e.ctrlKey && e.key.length === 1)) {
    return actionFor(overrides[spec]!);
  }

  if (e.ctrlKey) {
    switch (e.key.toLowerCase()) {
      case 'q':
        return { type: 'exit' };
      case 'o':
        return { type: 'menu' };
      case 'd':
        return e.shiftKey ? { type: 'diagnostics' } : null;
      // What a Windows Media Center remote sends for fast forward and rewind
      // when its receiver is a keyboard (Microsoft's shortcuts for Media
      // Center: Ctrl+Shift+F and Ctrl+Shift+B).
      // Only while a video is watched: elsewhere they are the page's own.
      case 'f':
        return e.shiftKey && watching(mode) ? { type: 'seek', seconds: SEEK_STEP } : null;
      case 'b':
        return e.shiftKey && watching(mode) ? { type: 'seek', seconds: -SEEK_STEP } : null;
      default:
        return null;
    }
  }

  // While typing, only the keys that leave the field are Crumpet Browser's; letters belong to the field.
  if (mode === 'text') {
    switch (e.key) {
      case 'Escape':
      case 'BrowserBack':
        return { type: 'back' };
      case 'ArrowUp':
        return { type: 'move', dir: 'up' };
      case 'ArrowDown':
        return { type: 'move', dir: 'down' };
      case 'ContextMenu':
      case 'Info':
      case 'Help':
        return { type: 'menu' };
      case 'F2':
        return { type: 'pointer' };
      default:
        return null;
    }
  }

  switch (e.key) {
    case 'ArrowUp':
      return { type: 'move', dir: 'up' };
    case 'ArrowDown':
      return { type: 'move', dir: 'down' };
    case 'ArrowLeft':
      return watching(mode) ? { type: 'seek', seconds: -SEEK_STEP } : { type: 'move', dir: 'left' };
    case 'ArrowRight':
      return watching(mode) ? { type: 'seek', seconds: SEEK_STEP } : { type: 'move', dir: 'right' };
    // A remote's OK button. Remotes differ in what it sends: Enter on most,
    // Space on some, and a few send the dedicated Select or Accept key. All of
    // them select while browsing and play or pause on the picture. On a
    // picture that is part of a page they select: it fills the screen.
    case 'Enter':
    case ' ':
    case 'Select':
    case 'Accept':
      return mode === 'player' ? { type: 'playPause' } : { type: 'select' };
    case 'MediaPlayPause':
    case 'MediaPlay':
    case 'MediaPause':
      return { type: 'playPause' };
    // Fast forward and rewind, under every name a remote's buttons arrive
    // by. The first of each is what Linux makes of the usual codes (measured
    // 2026-11-29: XF86AudioForward and XF86AudioRewind). The track keys are
    // here because many remotes have only those two, drawn as double
    // arrows, and a film has no next track to go to. The others are in the
    // standard list of key names and cost nothing.
    case 'MediaFastForward':
    case 'MediaTrackNext':
    case 'MediaSkipForward':
    case 'MediaStepForward':
      return { type: 'seek', seconds: SEEK_STEP };
    case 'MediaRewind':
    case 'MediaTrackPrevious':
    case 'MediaSkipBackward':
    case 'MediaStepBackward':
      return { type: 'seek', seconds: -SEEK_STEP };
    // Some remotes send "forward" as the browser's key. On a video it can only mean this.
    case 'BrowserForward':
      return watching(mode) ? { type: 'seek', seconds: SEEK_STEP } : null;
    case 'Backspace':
    case 'Escape':
    case 'BrowserBack':
    case 'GoBack':
    case 'MediaStop':
      return { type: 'back' };
    case '/':
    case 'BrowserSearch':
      return { type: 'search' };
    // Menu, info and help buttons on remotes and media keyboards.
    case 'ContextMenu':
    case 'Info':
    case 'Help':
      return { type: 'menu' };
    // Pointer mode. No remote has a key for it; F2 is the built-in choice
    // and Settings can map any other (DECISIONS.md).
    case 'F2':
      return { type: 'pointer' };
    default:
      return null;
  }
}

/** The keys an app made for TVs is left to answer by itself. */
const OWN_REMOTE_KEYS = new Set([
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Enter',
  ' ',
  'MediaPlayPause',
  'MediaPlay',
  'MediaPause',
  'MediaStop',
  'MediaTrackNext',
  'MediaTrackPrevious',
  'MediaFastForward',
  'MediaRewind',
  'MediaSkipForward',
  'MediaSkipBackward',
  'MediaStepForward',
  'MediaStepBackward',
]);

/**
 * True when a key press belongs to a site that answers the remote itself
 * (a profile's `view.device: "tv"`) and is left untouched. For Back that is
 * only the keys such apps know as Back; any other Back is pressed for the
 * site as its own (parts/back.ts). The menu, the pointer and the rest stay
 * Crumpet Browser's.
 */
export function ownRemoteKey(action: string, key: string): boolean {
  if (action === 'back') return key === 'Escape' || key === 'Backspace';
  if (action === 'menu' || action === 'exit' || action === 'diagnostics') return false;
  return OWN_REMOTE_KEYS.has(key);
}
