import { render, waitFor, fireEvent } from '@testing-library/react-native';
import React from 'react';

import { createBusinessProfileStore } from '@/state/businessProfileStore';
import { InMemoryBusinessRepository } from '@/data/business/InMemoryBusinessRepository';
import { EMPTY_BUSINESS_PROFILE_INPUT } from '@/domain/business/types';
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

async function renderScreen() {
  return render(<EditBusinessScreen navigation={navigation as never} route={{} as never} />);
}

/** One submitting flow per file. */
describe('EditBusinessScreen — invalid stored currency (BUG-08)', () => {
  it('shows a stored "POU" as-is, refuses to save it, and saves once a valid currency is picked', async () => {
    const repo = new InMemoryBusinessRepository();
    await repo.saveProfile({ ...EMPTY_BUSINESS_PROFILE_INPUT, businessName: 'Acme Co', currency: 'POU' });
    mockProfileStore = createBusinessProfileStore(repo);
    mockCardStore = createBusinessCardStore(new InMemoryBusinessCardRepository(), fakeShareLinkService);
    // Both entry points load the two stores before opening this screen.
    await mockProfileStore.getState().load();
    await mockCardStore.getState().load();

    const view = await renderScreen();
    await waitFor(() => expect(view.getByText('POU — not a recognised currency')).toBeTruthy());

    await fireEvent.press(view.getByTestId('save-business'));
    await waitFor(() =>
      expect(view.getByTestId('field-currency-error').props.children).toBe('Choose a currency from the list.'),
    );
    expect(navigation.goBack).not.toHaveBeenCalled();
    expect((await repo.getProfile())?.currency).toBe('POU');

    await fireEvent.press(view.getByTestId('field-currency-trigger'));
    await fireEvent.changeText(view.getByTestId('field-currency-search'), 'british');
    await fireEvent.press(view.getByTestId('field-currency-option-GBP'));
    await waitFor(() => expect(view.getByText('GBP — British Pound')).toBeTruthy());

    await fireEvent.press(view.getByTestId('save-business'));
    await waitFor(() => expect(navigation.goBack).toHaveBeenCalled());
    expect((await repo.getProfile())?.currency).toBe('GBP');
  });
});
