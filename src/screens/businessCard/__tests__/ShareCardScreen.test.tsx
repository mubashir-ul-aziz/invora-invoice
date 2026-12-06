import { render, waitFor, fireEvent } from '@testing-library/react-native';
import React from 'react';

import { createBusinessCardStore } from '@/state/businessCardStore';
import { InMemoryBusinessCardRepository } from '@/data/businessCard/InMemoryBusinessCardRepository';
import { EMPTY_BUSINESS_CARD_INPUT } from '@/domain/businessCard/types';
import type { ShareLinkService } from '@/data/shareLink/ShareLinkService';

const fakeShareLinkService: ShareLinkService = {
  getShareLink: (card) => `metriqo://card/${card.shareSlug}`,
};

let mockStore: ReturnType<typeof createBusinessCardStore>;

jest.mock('@/state/businessCardStore', () => {
  const actual = jest.requireActual('@/state/businessCardStore');
  return {
    ...actual,
    useBusinessCardStore: (...args: unknown[]) =>
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (mockStore as any)(...args),
  };
});

jest.mock('@/lib/shareBusinessCard', () => ({ shareBusinessCard: jest.fn().mockResolvedValue(undefined) }));

import { shareBusinessCard } from '@/lib/shareBusinessCard';
import { ShareCardScreen } from '../ShareCardScreen';

const navigation = { navigate: jest.fn(), goBack: jest.fn() };

function renderScreen() {
  return render(<ShareCardScreen navigation={navigation as never} route={{} as never} />);
}

describe('ShareCardScreen', () => {
  it('shows an empty-state prompt when there is no business card yet', async () => {
    mockStore = createBusinessCardStore(new InMemoryBusinessCardRepository(), fakeShareLinkService);
    const view = await renderScreen();
    await waitFor(() => expect(view.getByTestId('share-empty')).toBeTruthy());
  });

  it('shares the card as text plus a .vcf file, with no dead link on screen (M-24)', async () => {
    const repo = new InMemoryBusinessCardRepository();
    const saved = await repo.saveCard({
      ...EMPTY_BUSINESS_CARD_INPUT,
      businessName: 'Acme Co',
      phone: '+15551234567',
    });
    mockStore = createBusinessCardStore(repo, fakeShareLinkService);
    await mockStore.getState().load();

    const view = await renderScreen();
    await waitFor(() => expect(view.getByTestId('share-button')).toBeTruthy());
    expect(view.queryByTestId('share-link-text')).toBeNull();
    fireEvent.press(view.getByTestId('share-button'));

    await waitFor(() => expect(shareBusinessCard).toHaveBeenCalledWith(expect.objectContaining({ id: saved.id })));
  });

  it('navigates to the QR code screen', async () => {
    const repo = new InMemoryBusinessCardRepository();
    await repo.saveCard({
      ...EMPTY_BUSINESS_CARD_INPUT,
      businessName: 'Acme Co',
      phone: '+15551234567',
    });
    mockStore = createBusinessCardStore(repo, fakeShareLinkService);
    await mockStore.getState().load();

    const view = await renderScreen();
    await waitFor(() => expect(view.getByTestId('share-qr-button')).toBeTruthy());
    fireEvent.press(view.getByTestId('share-qr-button'));

    expect(navigation.navigate).toHaveBeenCalledWith('QRCode');
  });
});
