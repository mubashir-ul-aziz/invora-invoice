import { effectiveSelection, paymentMethodsToSave, toggleSelection } from '../selection';
import { freezeSelectedMethods, parsePaymentMethodsSnapshot, serializePaymentMethodsSnapshot } from '../snapshot';
import {
  activeSwitchBlockedReason,
  defaultSelection,
  describePaymentMethod,
  getPaymentMethodType,
  MAX_PAYMENT_METHODS_PER_INVOICE,
  type PaymentMethod,
} from '../types';
import { looksLikeEmail, paymentMethodFormSchema, paymentMethodFormToInput, paymentMethodToFormDefaults } from '../validation';

function method(overrides: Partial<PaymentMethod> & { id: string }): PaymentMethod {
  return {
    type: 'bank',
    providerName: `Provider ${overrides.id}`,
    accountHolder: null,
    accountId: `acct-${overrides.id}`,
    extraDetails: null,
    paymentLink: null,
    instructions: null,
    showOnInvoice: true,
    isDefault: false,
    sortOrder: 0,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

const FORM = {
  type: 'bank' as const,
  providerName: 'Meezan Bank',
  accountHolder: '',
  accountId: '0123456789',
  extraDetails: '',
  paymentLink: '',
  instructions: '',
  showOnInvoice: true,
  isDefault: false,
};

describe('payment method form validation', () => {
  it('accepts a bank account and turns empty optional fields into null', () => {
    const parsed = paymentMethodFormSchema.parse({ ...FORM, providerName: '  Meezan Bank  ' });
    expect(paymentMethodFormToInput(parsed)).toEqual({ ...FORM, accountHolder: null, extraDetails: null, paymentLink: null, instructions: null });
  });

  it('requires a provider name', () => {
    const result = paymentMethodFormSchema.safeParse({ ...FORM, providerName: '   ' });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]).toMatchObject({ path: ['providerName'], message: 'Provider name is required.' });
  });

  it('requires an account ID unless there is a payment link', () => {
    const missing = paymentMethodFormSchema.safeParse({ ...FORM, accountId: '' });
    expect(missing.success).toBe(false);
    expect(missing.error?.issues[0]).toMatchObject({ path: ['accountId'] });

    const linkOnly = paymentMethodFormSchema.safeParse({ ...FORM, type: 'link', accountId: '', paymentLink: 'https://buy.stripe.com/abc' });
    expect(linkOnly.success).toBe(true);
  });

  it.each(['stripe.com/pay', 'ftp://example.com', 'https://has space.com', 'javascript:alert(1)'])('rejects the payment link %s', (link) => {
    const result = paymentMethodFormSchema.safeParse({ ...FORM, paymentLink: link });
    expect(result.success).toBe(false);
    expect(result.error?.issues.some((issue) => issue.path[0] === 'paymentLink')).toBe(true);
  });

  it('limits field lengths without reformatting the value', () => {
    expect(paymentMethodFormSchema.safeParse({ ...FORM, accountId: 'x'.repeat(61) }).success).toBe(false);
    expect(paymentMethodFormSchema.parse({ ...FORM, accountId: 'PK36 MEZN-0001' }).accountId).toBe('PK36 MEZN-0001');
  });

  it('round-trips a saved method through the form defaults', () => {
    const saved = method({ id: 'a', accountHolder: 'Acme', instructions: 'Use invoice number' });
    const input = paymentMethodFormToInput(paymentMethodFormSchema.parse(paymentMethodToFormDefaults(saved)));
    expect(input).toMatchObject({ providerName: 'Provider a', accountHolder: 'Acme', accountId: 'acct-a', instructions: 'Use invoice number' });
  });

  it('spots a PayPal email (warning only)', () => {
    expect(looksLikeEmail('owner@acme.com')).toBe(true);
    expect(looksLikeEmail('acme-paypal')).toBe(false);
  });
});

describe('payment method types', () => {
  it('labels the account ID by type and falls back to Other for unknown types', () => {
    expect(getPaymentMethodType('paypal').accountIdLabel).toBe('PayPal Email');
    expect(getPaymentMethodType('nonsense').value).toBe('other');
    expect(describePaymentMethod({ type: 'wallet', accountId: '0300-1234567', paymentLink: null })).toBe('Wallet Number: 0300-1234567');
    expect(describePaymentMethod({ type: 'link', accountId: null, paymentLink: 'https://pay.me' })).toBe('https://pay.me');
  });

  it('ticks every active method shown on invoices, at most three', () => {
    const active = (id: string) => method({ id, isDefault: true });
    expect(defaultSelection([active('a'), method({ id: 'b' }), active('c')])).toEqual(['a', 'c']);
    expect(defaultSelection([active('a'), active('b'), active('c'), active('d')])).toEqual(['a', 'b', 'c']);
    expect(defaultSelection([method({ id: 'b', isDefault: true, showOnInvoice: false })])).toEqual([]);
  });

  it('blocks the Active switch for a hidden method and for a fourth active one, never for one already active', () => {
    const three = ['a', 'b', 'c'].map((id) => method({ id, isDefault: true }));
    const methods = [...three, method({ id: 'd' })];
    expect(activeSwitchBlockedReason(methods, 'd', true)).toMatch(/3 payment methods are already active/);
    expect(activeSwitchBlockedReason(methods, null, true)).toMatch(/already active/);
    expect(activeSwitchBlockedReason(methods, 'a', true)).toBeNull();
    expect(activeSwitchBlockedReason(methods.slice(1), 'd', true)).toBeNull();
    expect(activeSwitchBlockedReason([], null, false)).toMatch(/Show on invoices/);
  });

  it('never saves a hidden method as active', () => {
    const parsed = paymentMethodFormSchema.parse({ ...FORM, showOnInvoice: false, isDefault: true });
    expect(paymentMethodFormToInput(parsed)).toMatchObject({ showOnInvoice: false, isDefault: false });
  });
});

describe('invoice selection', () => {
  const methods = [method({ id: 'a', isDefault: true }), method({ id: 'b' }), method({ id: 'c' }), method({ id: 'd' }), method({ id: 'hidden', showOnInvoice: false })];

  it('uses the default for an untouched new invoice, and drops deleted, hidden and extra ids', () => {
    expect(effectiveSelection(methods, null)).toEqual(['a']);
    expect(effectiveSelection(methods, ['gone', 'hidden', 'b'])).toEqual(['b']);
    expect(effectiveSelection(methods, ['a', 'b', 'c', 'd'])).toHaveLength(MAX_PAYMENT_METHODS_PER_INVOICE);
  });

  it('refuses a fourth tick and allows unticking', () => {
    expect(toggleSelection(['a', 'b'], 'c')).toEqual(['a', 'b', 'c']);
    expect(toggleSelection(['a', 'b', 'c'], 'd')).toBeNull();
    expect(toggleSelection(['a', 'b', 'c'], 'b')).toEqual(['a', 'c']);
  });

  it('freezes the ticked methods in the saved order, not the tick order', () => {
    const frozen = freezeSelectedMethods(methods, ['c', 'a']);
    expect(frozen.map((m) => m.id)).toEqual(['a', 'c']);
    expect(frozen[0]).toEqual({
      id: 'a',
      type: 'bank',
      providerName: 'Provider a',
      accountHolder: null,
      accountId: 'acct-a',
      extraDetails: null,
      paymentLink: null,
      instructions: null,
    });
  });

  it('saves [] for a new invoice with nothing ticked, and keeps an untouched edit as issued', () => {
    expect(paymentMethodsToSave({ mode: 'create', methods, draftIds: [], touched: true })).toEqual([]);
    expect(paymentMethodsToSave({ mode: 'duplicate', methods, draftIds: null, touched: false })?.map((m) => m.id)).toEqual(['a']);
    expect(paymentMethodsToSave({ mode: 'edit', methods, draftIds: ['b'], touched: false })).toBeUndefined();
    expect(paymentMethodsToSave({ mode: 'edit', methods, draftIds: ['b'], touched: true })?.map((m) => m.id)).toEqual(['b']);
  });
});

describe('payment methods snapshot', () => {
  it('keeps null (legacy) apart from [] (chose none)', () => {
    expect(serializePaymentMethodsSnapshot(null)).toBeNull();
    expect(serializePaymentMethodsSnapshot([])).toBe('[]');
    expect(parsePaymentMethodsSnapshot(null)).toBeNull();
    expect(parsePaymentMethodsSnapshot('[]')).toEqual([]);
  });

  it('round-trips frozen methods', () => {
    const frozen = freezeSelectedMethods([method({ id: 'a', paymentLink: 'https://pay.me' })], ['a']);
    expect(parsePaymentMethodsSnapshot(serializePaymentMethodsSnapshot(frozen))).toEqual(frozen);
  });

  it('treats damaged JSON as legacy and drops entries without a provider', () => {
    expect(parsePaymentMethodsSnapshot('{oops')).toBeNull();
    expect(parsePaymentMethodsSnapshot('{"a":1}')).toBeNull();
    expect(parsePaymentMethodsSnapshot('[{"providerName":""},null,{"providerName":"Easypaisa","type":"weird"}]')).toEqual([
      expect.objectContaining({ providerName: 'Easypaisa', type: 'other', accountId: null }),
    ]);
  });
});
