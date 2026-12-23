import { qrCodeSvg } from '../qrSvg';

describe('qrCodeSvg', () => {
  it('draws a payment link as a sized inline SVG with a white quiet zone', () => {
    const svg = qrCodeSvg('https://buy.stripe.com/test_abc123', 64);
    expect(svg).toMatch(/^<svg xmlns="http:\/\/www.w3.org\/2000\/svg" width="64" height="64" viewBox="0 0 (\d+) \1"/);
    expect(svg).toContain('<rect');
    expect(svg).toMatch(/<path d="(M\d+ \d+h1v1h-1z)+" fill="#000"\/>/);
  });

  it('is the same for the same link and different for another', () => {
    expect(qrCodeSvg('https://pay.me/a', 64)).toBe(qrCodeSvg('https://pay.me/a', 64));
    expect(qrCodeSvg('https://pay.me/a', 64)).not.toBe(qrCodeSvg('https://pay.me/b', 64));
  });

  it('returns null for text too long to encode', () => {
    expect(qrCodeSvg(`https://pay.me/${'x'.repeat(5000)}`, 64)).toBeNull();
  });
});
