import { render, waitFor } from '@testing-library/react-native';
import React from 'react';

import { InMemoryBusinessRepository } from '@/data/business/InMemoryBusinessRepository';
import { InMemoryBusinessCardRepository } from '@/data/businessCard/InMemoryBusinessCardRepository';
import type { ShareLinkService } from '@/data/shareLink/ShareLinkService';
import { EMPTY_BUSINESS_CARD_INPUT } from '@/domain/businessCard/types';
import { contextualMenuItems, pressContextualAction, withContextualMenu } from '@/lib/testing/contextualMenu';
import { createBusinessCardStore } from '@/state/businessCardStore';
import { createBusinessProfileStore } from '@/state/businessProfileStore';

const fakeShareLinkService: ShareLinkService = {
  getShareLink: (card) => `metriqo://card/${card.shareSlug}`,
};

let mockStore: ReturnType<typeof createBusinessProfileStore>;
let mockCardStore: ReturnType<typeof createBusinessCardStore>;

jest.mock('@/state/businessProfileStore', () => {
  const actual = jest.requireActual('@/state/businessProfileStore');
  return {
    ...actual,
    useBusinessProfileStore: (...args: unknown[]) =>
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (mockStore as any)(...args),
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

import { BusinessScreen } from '../BusinessScreen';

function renderScreen(navigation: object) {
  return render(<BusinessScreen navigation={navigation as never} route={{} as never} />);
}

describe('BusinessScreen header ☰ menu', () => {
  beforeEach(() => {
    mockStore = createBusinessProfileStore(new InMemoryBusinessRepository());
  });

  it('offers Edit Business Profile, and no Share until a business card exists', async () => {
    mockCardStore = createBusinessCardStore(new InMemoryBusinessCardRepository(), fakeShareLinkService);
    const navigation = withContextualMenu({ navigate: jest.fn(), goBack: jest.fn(), dispatch: jest.fn() });
    const view = await renderScreen(navigation);

    await waitFor(() => expect(view.getByTestId('business-empty')).toBeTruthy());
    expect(contextualMenuItems(navigation).map((item) => item.testID)).toEqual(['action-edit-business']);

    await pressContextualAction(navigation, 'action-edit-business');
    expect(navigation.navigate).toHaveBeenCalledWith('EditBusiness');
    // The settings rows are untouched.
    expect(view.getByTestId('settings-row-profile')).toBeTruthy();
  });

  it('offers Share Business Card once a card exists', async () => {
    const cards = new InMemoryBusinessCardRepository();
    await cards.saveCard({ ...EMPTY_BUSINESS_CARD_INPUT, businessName: 'Acme Co' });
    mockCardStore = createBusinessCardStore(cards, fakeShareLinkService);
    const navigation = withContextualMenu({ navigate: jest.fn(), goBack: jest.fn(), dispatch: jest.fn() });
    await renderScreen(navigation);

    await pressContextualAction(navigation, 'action-share-business-card');
    expect(navigation.navigate).toHaveBeenCalledWith('ShareCard');
  });
});
