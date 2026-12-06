import { InMemoryBusinessRepository } from '@/data/business/InMemoryBusinessRepository';
import { formatCurrency } from '@/domain/business/currency';
import { EMPTY_BUSINESS_PROFILE_INPUT, EMPTY_INVOICE_SETTINGS_INPUT } from '@/domain/business/types';

import { createBusinessProfileStore } from '../businessProfileStore';
import { linkBusinessStores } from '../businessStoreSync';
import { createInvoiceSettingsStore } from '../invoiceSettingsStore';

const noAssets = { importLogo: async (uri: string) => uri, isManaged: () => true };

async function setup() {
  const repo = new InMemoryBusinessRepository();
  await repo.saveProfile({ ...EMPTY_BUSINESS_PROFILE_INPUT, businessName: 'Acme', currency: 'USD' });
  const profileStore = createBusinessProfileStore(repo, noAssets);
  const settingsStore = createInvoiceSettingsStore(repo);
  await profileStore.getState().load();
  await settingsStore.getState().load();
  const unlink = linkBusinessStores(profileStore, settingsStore);
  return { profileStore, settingsStore, unlink };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

/** M-04 — the currency saved on either screen is the currency shown everywhere, straight away. */
describe('linkBusinessStores (M-04)', () => {
  it('Invoice Settings -> EUR: the profile store (the app-wide currency) switches to EUR', async () => {
    const { profileStore, settingsStore, unlink } = await setup();

    await settingsStore.getState().save({ ...EMPTY_INVOICE_SETTINGS_INPUT, currency: 'EUR' });
    await flush();

    expect(profileStore.getState().profile?.currency).toBe('EUR');
    expect(formatCurrency(45.5, profileStore.getState().profile?.currency)).toBe('€45.50');
    unlink();
  });

  it('Business profile -> back to USD: the settings store (Settings currency row) follows', async () => {
    const { profileStore, settingsStore, unlink } = await setup();
    await settingsStore.getState().save({ ...EMPTY_INVOICE_SETTINGS_INPUT, currency: 'EUR' });
    await flush();

    await profileStore.getState().save({ ...EMPTY_BUSINESS_PROFILE_INPUT, businessName: 'Acme', currency: 'USD' });
    await flush();

    expect(settingsStore.getState().settings?.currency).toBe('USD');
    unlink();
  });

  it('ignores anything that is not a real store (e.g. a mocked hook)', () => {
    expect(() => linkBusinessStores((() => undefined) as never)).not.toThrow();
  });
});
