import { render, waitFor, fireEvent } from '@testing-library/react-native';
import React from 'react';

import { createBusinessProfileStore } from '@/state/businessProfileStore';
import { InMemoryBusinessRepository } from '@/data/business/InMemoryBusinessRepository';
import { createBusinessCardStore } from '@/state/businessCardStore';
import { InMemoryBusinessCardRepository } from '@/data/businessCard/InMemoryBusinessCardRepository';
import type { ShareLinkService } from '@/data/shareLink/ShareLinkService';

const fakeShareLinkService: ShareLinkService = {
  getShareLink: (card) => `metriqo://card/${card.shareSlug}`,
};

let mockProfileStore: ReturnType<typeof createBusinessProfileStore>;
let mockCardStore: ReturnType<typeof createBusinessCardStore>;

jest.mock('@/state/businessProfileStore', () => {
  const actual = jest.requireActual('@/state/businessProfileStore');
  return {
    ...actual,
    useBusinessProfileStore: (...args: unknown[]) =>
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (mockProfileStore as any)(...args),
  };
});

jest.mock('@/state/businessCardStore', () => {
  const actual = jest.requireActual('@/state/businessCardStore');
  return {
    ...actual,
    useBusinessCardStore: (...args: unknown[]) =>
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (mockCardStore as any)(...args),
  };
});

jest.mock('expo-image-picker', () => ({
  requestMediaLibraryPermissionsAsync: jest.fn().mockResolvedValue({ granted: true }),
  launchImageLibraryAsync: jest.fn().mockResolvedValue({ canceled: true, assets: [] }),
}));

import { EditBusinessScreen } from '../EditBusinessScreen';

const navigation = { navigate: jest.fn(), goBack: jest.fn() };

function renderScreen() {
  return render(<EditBusinessScreen navigation={navigation as never} route={{} as never} />);
}

describe('EditBusinessScreen — opened directly after an app restart (H-01)', () => {
  it('loads both stores itself, so saving keeps the owner name and social links', async () => {
    const profileRepo = new InMemoryBusinessRepository();
    const cardRepo = new InMemoryBusinessCardRepository();

    // First session: set Owner + WhatsApp + Facebook and save.
    mockProfileStore = createBusinessProfileStore(profileRepo);
    mockCardStore = createBusinessCardStore(cardRepo, fakeShareLinkService);
    const first = await renderScreen();
    await waitFor(() => expect(first.getByTestId('field-businessName')).toBeTruthy());
    await waitFor(() => expect(mockCardStore.getState().status).toBe('ready'));
    fireEvent.changeText(first.getByTestId('field-businessName'), 'Acme Co');
    fireEvent.changeText(first.getByTestId('field-ownerName'), 'Jane Doe');
    fireEvent.changeText(first.getByTestId('field-whatsapp'), '+15551234567');
    fireEvent.changeText(first.getByTestId('field-facebook'), 'https://facebook.com/acme');
    fireEvent.press(first.getByTestId('save-business'));
    await waitFor(() => expect(navigation.goBack).toHaveBeenCalledTimes(1));

    // "Restart": fresh, never-loaded stores over the same data — nothing else loads the card store first.
    mockProfileStore = createBusinessProfileStore(profileRepo);
    mockCardStore = createBusinessCardStore(cardRepo, fakeShareLinkService);
    expect(mockCardStore.getState().status).toBe('idle');

    const view = await renderScreen();
    await waitFor(() => expect(view.getByTestId('field-ownerName').props.value).toBe('Jane Doe'));
    fireEvent.changeText(view.getByTestId('field-phone'), '+1 555 000 1111');
    fireEvent.press(view.getByTestId('save-business'));
    await waitFor(() => expect(navigation.goBack).toHaveBeenCalledTimes(2));

    const card = await cardRepo.getCard();
    expect(card?.ownerName).toBe('Jane Doe');
    expect(card?.socialLinks).toEqual(
      expect.arrayContaining([
        { platform: 'whatsapp', value: '+15551234567' },
        { platform: 'facebook', value: 'https://facebook.com/acme' },
      ]),
    );
    expect((await profileRepo.getProfile())?.phone).toBe('+1 555 000 1111');
  });
});
