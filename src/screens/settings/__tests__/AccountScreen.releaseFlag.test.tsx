import { render } from '@testing-library/react-native';
import React from 'react';

import { AccountScreen } from '../AccountScreen';

const navigation = { navigate: jest.fn(), goBack: jest.fn() };

/** M-20 — the unreleased "Metriqo Plus" cloud-storage promo is hidden by the release flag (off by default). */
describe('AccountScreen unreleased purchase UI (M-20)', () => {
  it('shows no Plus promo card or upgrade button', async () => {
    const view = await render(<AccountScreen navigation={navigation as never} route={{} as never} />);
    expect(view.getByText('Privacy & Legal')).toBeTruthy();
    expect(view.queryByTestId('account-upgrade')).toBeNull();
    expect(view.queryByText('MORE CLOUD STORAGE')).toBeNull();
  });
});
