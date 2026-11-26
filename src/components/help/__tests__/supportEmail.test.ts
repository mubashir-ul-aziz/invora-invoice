import { buildSupportMailtoUrl, openSupportEmail } from '../supportEmail';

describe('support email', () => {
  it("builds exactly the URL Help & Support has always opened when there's no body", () => {
    expect(buildSupportMailtoUrl('help@example.com', 'Metriqo: Help & Support')).toBe(
      'mailto:help@example.com?subject=Metriqo%3A%20Help%20%26%20Support',
    );
  });

  it('encodes a prefilled body, line breaks included', () => {
    expect(buildSupportMailtoUrl('help@example.com', 'Hi', 'Line 1\nLine 2 & more')).toBe(
      'mailto:help@example.com?subject=Hi&body=Line%201%0ALine%202%20%26%20more',
    );
  });

  it('reports opened or failed instead of throwing', async () => {
    const ok = jest.fn().mockResolvedValue(undefined);
    const broken = jest.fn().mockRejectedValue(new Error('No activity found'));

    await expect(openSupportEmail({ supportEmail: 'a@b.co', subject: 'S' }, ok)).resolves.toBe('opened');
    await expect(openSupportEmail({ supportEmail: 'a@b.co', subject: 'S' }, broken)).resolves.toBe('failed');
  });
});
