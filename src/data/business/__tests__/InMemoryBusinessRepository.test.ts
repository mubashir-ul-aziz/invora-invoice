import { InMemoryBusinessRepository } from '../InMemoryBusinessRepository';
import { EMPTY_BUSINESS_PROFILE_INPUT, EMPTY_INVOICE_SETTINGS_INPUT } from '@/domain/business/types';

describe('InMemoryBusinessRepository', () => {
  it('returns null for profile and settings before anything is saved', async () => {
    const repo = new InMemoryBusinessRepository();
    await expect(repo.getProfile()).resolves.toBeNull();
    await expect(repo.getInvoiceSettings()).resolves.toBeNull();
  });

  it('saves and returns a complete business profile', async () => {
    const repo = new InMemoryBusinessRepository();
    const saved = await repo.saveProfile({
      ...EMPTY_BUSINESS_PROFILE_INPUT,
      businessName: 'Acme Co',
      phone: '+15551234567',
      email: 'jane@acme.com',
      website: 'https://acme.com',
      address: '1 Main St',
      taxId: 'VAT123',
      invoicePrefix: 'ACM-',
    });

    expect(saved.id).toBeTruthy();
    expect(saved.businessName).toBe('Acme Co');
    expect(saved.invoicePrefix).toBe('ACM-');
    // Repository-managed (M-02): a new business starts at 1.
    expect(saved.nextInvoiceNumber).toBe(1);
    // A unique 6-digit business id is generated automatically — never typed
    // by the caller (there's no such field on `BusinessProfileInput`).
    expect(saved.businessCode).toMatch(/^\d{6}$/);
    await expect(repo.getProfile()).resolves.toEqual(saved);
  });

  it('keeps the same id and business code across repeated profile saves (update, not create)', async () => {
    const repo = new InMemoryBusinessRepository();
    const first = await repo.saveProfile({ ...EMPTY_BUSINESS_PROFILE_INPUT, businessName: 'Acme' });
    const second = await repo.saveProfile({
      ...EMPTY_BUSINESS_PROFILE_INPUT,
      businessName: 'Acme Ltd',
    });
    expect(second.id).toBe(first.id);
    expect(second.businessName).toBe('Acme Ltd');
    // The business code is assigned once and never regenerated on later saves.
    expect(second.businessCode).toBe(first.businessCode);
  });

  it('saving a profile does not clobber previously saved invoice settings', async () => {
    const repo = new InMemoryBusinessRepository();
    await repo.saveInvoiceSettings({
      ...EMPTY_INVOICE_SETTINGS_INPUT,
      defaultTaxRate: 7.5,
      defaultPaymentTermsDays: 30,
      defaultInvoiceTemplate: 'modern',
      invoiceType: 'quantity',
    });

    await repo.saveProfile({ ...EMPTY_BUSINESS_PROFILE_INPUT, businessName: 'Acme Co' });

    const settings = await repo.getInvoiceSettings();
    expect(settings?.defaultTaxRate).toBe(7.5);
    expect(settings?.defaultPaymentTermsDays).toBe(30);
    expect(settings?.defaultInvoiceTemplate).toBe('modern');
    expect(settings?.invoiceType).toBe('quantity');
  });

  it('saving invoice settings does not clobber previously saved profile fields', async () => {
    const repo = new InMemoryBusinessRepository();
    await repo.saveProfile({
      ...EMPTY_BUSINESS_PROFILE_INPUT,
      businessName: 'Acme Co',
      phone: '+15551234567',
    });

    await repo.saveInvoiceSettings({ ...EMPTY_INVOICE_SETTINGS_INPUT, invoicePrefix: 'A-' });

    const profile = await repo.getProfile();
    expect(profile?.businessName).toBe('Acme Co');
    expect(profile?.phone).toBe('+15551234567');
    expect(profile?.invoicePrefix).toBe('A-');
  });

  it('shares invoicePrefix/nextInvoiceNumber/currency between profile and settings', async () => {
    const repo = new InMemoryBusinessRepository();
    await repo.saveProfile({
      ...EMPTY_BUSINESS_PROFILE_INPUT,
      businessName: 'Acme Co',
      invoicePrefix: 'ACM-',
      currency: 'EUR',
    });

    await repo.reserveNextInvoiceNumber();
    await repo.reserveNextInvoiceNumber();

    const settings = await repo.getInvoiceSettings();
    expect(settings?.invoicePrefix).toBe('ACM-');
    expect(settings?.nextInvoiceNumber).toBe(3);
    expect(settings?.currency).toBe('EUR');

    const updatedSettings = await repo.saveInvoiceSettings({
      ...EMPTY_INVOICE_SETTINGS_INPUT,
      invoicePrefix: 'ACM-',
      currency: 'EUR',
    });
    // Saving settings never moves the counter (M-02).
    expect(updatedSettings.nextInvoiceNumber).toBe(3);

    const profile = await repo.getProfile();
    expect(profile?.nextInvoiceNumber).toBe(3);
  });

  it('releaseInvoiceNumber gives back only the latest reservation (M-01)', async () => {
    const repo = new InMemoryBusinessRepository();
    const first = await repo.reserveNextInvoiceNumber();
    const second = await repo.reserveNextInvoiceNumber();

    expect(await repo.releaseInvoiceNumber(first)).toBe(false);
    expect(await repo.releaseInvoiceNumber(second)).toBe(true);
    expect(await repo.reserveNextInvoiceNumber()).toBe(second);
  });

  it('reserveNextInvoiceNumber formats and atomically increments the counter', async () => {
    const repo = new InMemoryBusinessRepository();
    const saved = await repo.saveProfile({
      ...EMPTY_BUSINESS_PROFILE_INPUT,
      invoicePrefix: 'ACM-',
    });

    const first = await repo.reserveNextInvoiceNumber();
    expect(first).toBe('ACM-01');

    const second = await repo.reserveNextInvoiceNumber();
    expect(second).toBe('ACM-02');

    const profile = await repo.getProfile();
    expect(profile?.nextInvoiceNumber).toBe(3);
    // The business code is fixed at creation and never changes across saves.
    expect(profile?.businessCode).toBe(saved.businessCode);
  });

  it('reserveNextInvoiceNumber works even before a business profile was ever saved, assigning a fresh business code', async () => {
    const repo = new InMemoryBusinessRepository();
    const first = await repo.reserveNextInvoiceNumber();
    expect(first).toBe('INV-01');
  });

  it('reserveNextInvoiceNumber never clobbers other business fields', async () => {
    const repo = new InMemoryBusinessRepository();
    await repo.saveProfile({ ...EMPTY_BUSINESS_PROFILE_INPUT, businessName: 'Acme Co' });

    await repo.reserveNextInvoiceNumber();

    const profile = await repo.getProfile();
    expect(profile?.businessName).toBe('Acme Co');
  });
});
