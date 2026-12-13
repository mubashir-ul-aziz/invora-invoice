/**
 * Every tunable number for voice dictation (`useDictation`, `DictationSheet`,
 * `DictationButton`) lives here, so tuning on a real device means editing
 * this one file.
 *
 * Volume levels are NORMALISED to 0–1. expo-speech-recognition's
 * `volumechange` event reports roughly -2…10 (anything below 0 is inaudible);
 * `normaliseVolume` maps 0…VOLUME_RAW_MAX onto 0…1.
 */

/** Raw `volumechange` value treated as full scale (1.0). */
export const VOLUME_RAW_MAX = 10;

/** How often the recognizer emits `volumechange` events. */
export const VOLUME_EVENT_INTERVAL_MS = 100;

/** How many recent levels the hook keeps (newest last) for the level graph. */
export const VOLUME_HISTORY_LENGTH = 30;

/** Number of bars drawn in the sheet's level graph (≤ VOLUME_HISTORY_LENGTH). */
export const VOLUME_BAR_COUNT = 28;

/*
 * "Speak within 6 inches of the phone" rule.
 *
 * NOTE: this is a LOUDNESS ESTIMATE, not a distance measurement — phones have
 * no sensor that measures how far the mouth is from the microphone. A voice
 * that is clearly speech (above SILENCE_LEVEL) but stays quiet (below
 * CLOSE_VOICE_MIN_LEVEL) for longer than TOO_FAR_GRACE_MS is treated as "too
 * far". Microphones, cases and voices differ a lot, so these three constants
 * MUST be tuned on real Android and iOS devices before shipping.
 */

/** Below this level the input counts as silence (no speech). */
export const SILENCE_LEVEL = 0.15;

/** Speech at or above this level counts as "close enough" (≈ within 6 inches, normal voice). */
export const CLOSE_VOICE_MIN_LEVEL = 0.4;

/** How long speech may stay quieter than CLOSE_VOICE_MIN_LEVEL before the "too far" warning shows. */
export const TOO_FAR_GRACE_MS = 1500;

/** After speech has been heard, this much continuous silence stops listening (the sheet stays open). */
export const SILENCE_AUTO_STOP_MS = 2000;

/** If nothing has been said at all since listening (re)started, stop after this long instead. */
export const NO_SPEECH_AUTO_STOP_MS = 6000;

/** How long Confirm waits for the recognizer's last final result before using what it already has. */
export const FINALIZE_TIMEOUT_MS = 1500;

/** How long Resume waits for the previous recognizer session to wind down before starting a new one. */
export const RESTART_WAIT_MS = 1000;

/** How often the elapsed timer and the silence check run while listening. */
export const TICK_MS = 200;

/** Fallback recognition language when the device is not set to an English locale. */
export const DEFAULT_DICTATION_LANGUAGE = 'en-US';
