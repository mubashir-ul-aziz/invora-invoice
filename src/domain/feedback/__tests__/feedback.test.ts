import { buildFeedbackEmail, FEEDBACK_MAX_LENGTH, getSupportEmail, validateFeedbackMessage } from '../feedback';

describe('validateFeedbackMessage', () => {
  it('asks for a message when empty or blank', () => {
    expect(validateFeedbackMessage('')).toMatch(/write your message/i);
    expect(validateFeedbackMessage('    ')).toMatch(/write your message/i);
  });

  it('asks for a bit more when too short', () => {
    expect(validateFeedbackMessage('bad')).toMatch(/a little more/i);
  });

  it('rejects very long messages', () => {
    expect(validateFeedbackMessage('a'.repeat(FEEDBACK_MAX_LENGTH + 1))).toMatch(/under/);
  });

  it('accepts a normal message', () => {
    expect(validateFeedbackMessage('The PDF button does nothing.')).toBeNull();
  });
});

describe('buildFeedbackEmail', () => {
  it('uses a subject per category and only the typed message plus app version', () => {
    expect(buildFeedbackEmail('feature', '  Please add reminders.  ', '1.0.4')).toEqual({
      subject: 'Metriqo: Feature suggestion',
      body: 'Please add reminders.\n\n---\nMetriqo app version 1.0.4',
    });
    expect(buildFeedbackEmail('support', 'How do I export?', null).body).toBe('How do I export?');
    expect(buildFeedbackEmail('problem', 'x', null).subject).toBe('Metriqo: Problem report');
  });
});

describe('getSupportEmail', () => {
  it('returns a valid configured address and nothing otherwise', () => {
    expect(getSupportEmail(' help@example.com ')).toBe('help@example.com');
    expect(getSupportEmail('')).toBeUndefined();
    expect(getSupportEmail('not-an-email')).toBeUndefined();
    expect(getSupportEmail(undefined)).toBeUndefined();
  });
});
