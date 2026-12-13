import { CLOSE_VOICE_MIN_LEVEL, SILENCE_LEVEL, TOO_FAR_GRACE_MS, VOLUME_RAW_MAX } from './dictationConfig';

/** Maps a raw `volumechange` value (≈ -2…10) to 0–1; anything inaudible is 0. */
export function normaliseVolume(raw: number): number {
  if (!Number.isFinite(raw)) {
    return 0;
  }
  return Math.min(1, Math.max(0, raw / VOLUME_RAW_MAX));
}

export interface LoudnessState {
  /** When the current run of quiet-but-audible speech began, or null. */
  quietSince: number | null;
  /** Last time any audible input (above SILENCE_LEVEL) arrived. */
  lastSoundAt: number | null;
  tooFar: boolean;
}

export const INITIAL_LOUDNESS: LoudnessState = { quietSince: null, lastSoundAt: null, tooFar: false };

/**
 * One step of the "too far from the phone" check (a loudness estimate, not a
 * real distance — see `dictationConfig.ts`).
 *
 * - Loud enough → clears the warning at once.
 * - Audible but quiet for longer than TOO_FAR_GRACE_MS → warning on.
 * - Silence is neutral (gaps between words); a long silence starts the quiet
 *   run over, but leaves an existing warning up until the voice is loud again.
 */
export function trackLoudness(prev: LoudnessState, level: number, now: number): LoudnessState {
  if (level <= SILENCE_LEVEL) {
    if (prev.quietSince !== null && prev.lastSoundAt !== null && now - prev.lastSoundAt > TOO_FAR_GRACE_MS) {
      return { ...prev, quietSince: null };
    }
    return prev;
  }
  if (level >= CLOSE_VOICE_MIN_LEVEL) {
    return { quietSince: null, lastSoundAt: now, tooFar: false };
  }
  const quietSince = prev.quietSince ?? now;
  return { quietSince, lastSoundAt: now, tooFar: prev.tooFar || now - quietSince > TOO_FAR_GRACE_MS };
}
