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

/** One submitting test per file — see the codebase-wide note on react-hook-form's async resolver. */
describe('EditBusinessScreen — opened as the "business required before first invoice" step', () => {
  it('saves as usual, navigates back, then continues the invoice via onSaved', async () => {
    mockProfileStore = createBusinessProfileStore(new InMemoryBusinessRepository());
    mockCardStore = createBusinessCardStore(new InMemoryBusinessCardRepository(), fakeShareLinkService);
    await mockProfileStore.getState().load();
    await mockCardStore.getState().load();
    const order: string[] = [];
    const navigation = { navigate: jest.fn(), goBack: jest.fn(() => order.push('goBack')) };
    const onSaved = jest.fn(() => order.push('onSaved'));

    const view = await render(
      <EditBusinessScreen navigation={navigation as never} route={{ params: { onSaved } } as never} />,
    );
    await waitFor(() => expect(view.getByTestId('field-businessName')).toBeTruthy());

    fireEvent.changeText(view.getByTestId('field-businessName'), 'Acme Co');
    fireEvent.press(view.getByTestId('save-business'));

    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
    expect(order).toEqual(['goBack', 'onSaved']);
    expect(mockProfileStore.getState().profile?.businessName).toBe('Acme Co');
  });
});
