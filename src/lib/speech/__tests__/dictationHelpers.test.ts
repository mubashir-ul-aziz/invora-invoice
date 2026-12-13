import { CLOSE_VOICE_MIN_LEVEL, SILENCE_LEVEL, TOO_FAR_GRACE_MS } from '../dictationConfig';
import { resolveDictationLanguage } from '../dictationLanguage';
import { INITIAL_LOUDNESS, normaliseVolume, trackLoudness } from '../loudness';

describe('resolveDictationLanguage', () => {
  it.each([
    ['en-IN', 'en-IN'],
    ['en-GB', 'en-GB'],
    ['en_PK', 'en-PK'],
    ['en-Latn-AU', 'en-AU'],
    ['en-us', 'en-US'],
    ['en', 'en-US'],
    ['ur-PK', 'en-US'],
    ['fr-FR', 'en-US'],
    ['hi-IN', 'en-US'],
    [undefined, 'en-US'],
  ])('%s → %s (always English)', (locale, expected) => {
    expect(resolveDictationLanguage(locale)).toBe(expected);
  });
});

describe('normaliseVolume', () => {
  it('maps the recognizer range onto 0–1 and treats inaudible input as 0', () => {
    expect(normaliseVolume(-2)).toBe(0);
    expect(normaliseVolume(5)).toBeCloseTo(0.5);
    expect(normaliseVolume(14)).toBe(1);
    expect(normaliseVolume(Number.NaN)).toBe(0);
  });
});

describe('trackLoudness', () => {
  const quiet = (SILENCE_LEVEL + CLOSE_VOICE_MIN_LEVEL) / 2;

  it('ignores silence and short gaps between words', () => {
    let state = trackLoudness(INITIAL_LOUDNESS, quiet, 0);
    state = trackLoudness(state, 0, 300);
    state = trackLoudness(state, quiet, TOO_FAR_GRACE_MS);
    expect(state.tooFar).toBe(false);
    state = trackLoudness(state, quiet, TOO_FAR_GRACE_MS + 1);
    expect(state.tooFar).toBe(true);
  });

  it('starts the quiet run over after a long silence', () => {
    let state = trackLoudness(INITIAL_LOUDNESS, quiet, 0);
    state = trackLoudness(state, 0, TOO_FAR_GRACE_MS + 500);
    state = trackLoudness(state, quiet, TOO_FAR_GRACE_MS + 600);
    expect(state.tooFar).toBe(false);
  });

  it('clears the warning as soon as the voice is loud enough', () => {
    let state = trackLoudness(INITIAL_LOUDNESS, quiet, 0);
    state = trackLoudness(state, quiet, TOO_FAR_GRACE_MS + 1);
    expect(state.tooFar).toBe(true);
    state = trackLoudness(state, CLOSE_VOICE_MIN_LEVEL, TOO_FAR_GRACE_MS + 100);
    expect(state.tooFar).toBe(false);
  });
});
