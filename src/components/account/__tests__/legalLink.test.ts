import { normalizeLegalUrl, openLegalPage } from '../legalLink';

describe('legalLink (H-05)', () => {
  it('accepts only an http(s) web address', () => {
    expect(normalizeLegalUrl('  https://metriqo.app/legal  ')).toBe('https://metriqo.app/legal');
    expect(normalizeLegalUrl('http://example.com')).toBe('http://example.com');
    expect(normalizeLegalUrl('')).toBeNull();
    expect(normalizeLegalUrl('   ')).toBeNull();
    expect(normalizeLegalUrl(undefined)).toBeNull();
    expect(normalizeLegalUrl(null)).toBeNull();
    expect(normalizeLegalUrl('metriqo.app/legal')).toBeNull();
    expect(normalizeLegalUrl('javascript:alert(1)')).toBeNull();
  });

  it('opens the configured page in the browser', async () => {
    const openUrl = jest.fn().mockResolvedValue(undefined);
    await expect(openLegalPage('https://metriqo.app/legal', openUrl)).resolves.toBe('opened');
    expect(openUrl).toHaveBeenCalledWith('https://metriqo.app/legal');
  });

  it('does nothing (and does not crash) when no URL is configured', async () => {
    const openUrl = jest.fn();
    await expect(openLegalPage(null, openUrl)).resolves.toBe('unavailable');
    await expect(openLegalPage('', openUrl)).resolves.toBe('unavailable');
    expect(openUrl).not.toHaveBeenCalled();
  });

  it('reports a failure instead of throwing when the browser cannot open', async () => {
    const openUrl = jest.fn().mockRejectedValue(new Error('no browser'));
    await expect(openLegalPage('https://metriqo.app/legal', openUrl)).resolves.toBe('failed');
  });
});
