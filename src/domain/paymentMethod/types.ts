/**
 * How a client can pay the business. Every kind (bank, mobile wallet, PayPal, payment link, other) uses the same
 * fields; the type only changes the form's labels and hints (`PAYMENT_METHOD_TYPES`). Stored one row per method in
 * `payment_method`, and up to `MAX_PAYMENT_METHODS_PER_INVOICE` are frozen onto each invoice (`snapshot.ts`).
 */
export type PaymentMethodType = 'bank' | 'wallet' | 'paypal' | 'link' | 'other';

export interface PaymentMethod {
  id: string;
  type: PaymentMethodType;
  /** "Meezan Bank", "JazzCash", "PayPal", "Stripe". */
  providerName: string;
  accountHolder: string | null;
  /** Account number, wallet phone number, PayPal email, ...; null only when `paymentLink` is set. */
  accountId: string | null;
  /** IBAN / SWIFT / branch code, free multi-line text. */
  extraDetails: string | null;
  /** An http(s) "pay here" link; printed with a QR code on the invoice PDF. */
  paymentLink: string | null;
  instructions: string | null;
  /** False = kept saved but never offered on invoices. */
  showOnInvoice: boolean;
  /**
   * "Active" in the app: already ticked on new invoices. Up to `MAX_ACTIVE_PAYMENT_METHODS` at once, and never a
   * hidden method. The name (and the `is_default` column) dates from when only one was allowed.
   */
  isDefault: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

/** What the Add/Edit Payment Method form collects; id, order and timestamps are repository-managed. */
export type PaymentMethodInput = Omit<PaymentMethod, 'id' | 'sortOrder' | 'createdAt' | 'updatedAt'>;

export const EMPTY_PAYMENT_METHOD_INPUT: PaymentMethodInput = {
  type: 'bank',
  providerName: '',
  accountHolder: null,
  accountId: null,
  extraDetails: null,
  paymentLink: null,
  instructions: null,
  showOnInvoice: true,
  isDefault: false,
};

/** An invoice shows at most this many payment methods, so the "How to Pay" box stays small. */
export const MAX_PAYMENT_METHODS_PER_INVOICE = 3;

/** An untouched new invoice ticks every active method, so no more can be active than an invoice can show. */
export const MAX_ACTIVE_PAYMENT_METHODS = MAX_PAYMENT_METHODS_PER_INVOICE;

/** Field length limits, shared by the form and its validation. */
export const PAYMENT_METHOD_LIMITS = {
  providerName: 60,
  accountHolder: 60,
  accountId: 60,
  extraDetails: 200,
  paymentLink: 300,
  instructions: 200,
} as const;

export interface PaymentMethodTypeDefinition {
  value: PaymentMethodType;
  /** Shown on the type picker. */
  label: string;
  /** Label of the Account ID field, also printed before it on the invoice ("Account No: 0123..."). */
  accountIdLabel: string;
  providerPlaceholder: string;
  accountIdPlaceholder: string;
  extraDetailsPlaceholder: string;
  paymentLinkPlaceholder: string;
}

export const PAYMENT_METHOD_TYPES: PaymentMethodTypeDefinition[] = [
  {
    value: 'bank',
    label: 'Bank',
    accountIdLabel: 'Account Number',
    providerPlaceholder: 'e.g. Meezan Bank',
    accountIdPlaceholder: 'e.g. 0123456789',
    extraDetailsPlaceholder: 'e.g. IBAN: PK36MEZN0001230123456789\nSWIFT: MEZNPKKA',
    paymentLinkPlaceholder: 'Optional',
  },
  {
    value: 'wallet',
    label: 'Mobile Wallet',
    accountIdLabel: 'Wallet Number',
    providerPlaceholder: 'e.g. JazzCash, Easypaisa, M-Pesa',
    accountIdPlaceholder: 'e.g. 0300 1234567',
    extraDetailsPlaceholder: 'Optional',
    paymentLinkPlaceholder: 'Optional',
  },
  {
    value: 'paypal',
    label: 'PayPal',
    accountIdLabel: 'PayPal Email',
    providerPlaceholder: 'PayPal',
    accountIdPlaceholder: 'e.g. pay@yourbusiness.com',
    extraDetailsPlaceholder: 'Optional',
    paymentLinkPlaceholder: 'e.g. https://paypal.me/yourbusiness',
  },
  {
    value: 'link',
    label: 'Payment Link',
    accountIdLabel: 'Account / ID',
    providerPlaceholder: 'e.g. Stripe, Square, Razorpay',
    accountIdPlaceholder: 'Optional when a link is given',
    extraDetailsPlaceholder: 'Optional',
    paymentLinkPlaceholder: 'e.g. https://buy.stripe.com/...',
  },
  {
    value: 'other',
    label: 'Other',
    accountIdLabel: 'Account / ID',
    providerPlaceholder: 'e.g. Wise, Venmo',
    accountIdPlaceholder: 'e.g. @yourbusiness',
    extraDetailsPlaceholder: 'Optional',
    paymentLinkPlaceholder: 'Optional',
  },
];

/** The type's labels; anything unrecognised (a damaged row) reads as Other. */
export function getPaymentMethodType(type: string | null | undefined): PaymentMethodTypeDefinition {
  return PAYMENT_METHOD_TYPES.find((def) => def.value === type) ?? PAYMENT_METHOD_TYPES[PAYMENT_METHOD_TYPES.length - 1];
}

export function normalizePaymentMethodType(type: string | null | undefined): PaymentMethodType {
  return getPaymentMethodType(type).value;
}

/** The methods a new invoice can show, in the owner's order: hidden ones are left out. */
export function selectableMethods(methods: PaymentMethod[]): PaymentMethod[] {
  return methods.filter((method) => method.showOnInvoice);
}

/** What a brand-new invoice starts with ticked: every active method shown on invoices, in the owner's order. */
export function defaultSelection(methods: PaymentMethod[]): string[] {
  return selectableMethods(methods)
    .filter((method) => method.isDefault)
    .slice(0, MAX_ACTIVE_PAYMENT_METHODS)
    .map((method) => method.id);
}

/**
 * True when `id` (null for a method not saved yet) can't be made active because enough others already are. A method
 * that is already active is never blocked, so it can always be saved again.
 */
export function isActiveLimitReached(methods: PaymentMethod[], id: string | null): boolean {
  const activeIds = methods.filter((method) => method.isDefault && method.showOnInvoice).map((method) => method.id);
  return (id === null || !activeIds.includes(id)) && activeIds.length >= MAX_ACTIVE_PAYMENT_METHODS;
}

/** Why the Active switch is disabled for a method, or null when it can be used. */
export function activeSwitchBlockedReason(methods: PaymentMethod[], id: string | null, showOnInvoice: boolean): string | null {
  if (!showOnInvoice) {
    return 'Turn on "Show on invoices" to make this active.';
  }
  if (isActiveLimitReached(methods, id)) {
    return `${MAX_ACTIVE_PAYMENT_METHODS} payment methods are already active. Turn one off first.`;
  }
  return null;
}

/** A method hidden from invoices is never active, so it doesn't use one of the active places. */
export function withoutHiddenActive<T extends Pick<PaymentMethod, 'showOnInvoice' | 'isDefault'>>(method: T): T {
  return method.isDefault && !method.showOnInvoice ? { ...method, isDefault: false } : method;
}

/** A one-line summary for lists: "Account Number: 0123..." or the link. */
export function describePaymentMethod(method: Pick<PaymentMethod, 'type' | 'accountId' | 'paymentLink'>): string {
  if (method.accountId) {
    return `${getPaymentMethodType(method.type).accountIdLabel}: ${method.accountId}`;
  }
  return method.paymentLink ?? '';
}

/** A saved method's editable fields, e.g. to save it again with one change (the Active switch). */
export function paymentMethodToInput(method: PaymentMethod): PaymentMethodInput {
  return {
    type: method.type,
    providerName: method.providerName,
    accountHolder: method.accountHolder,
    accountId: method.accountId,
    extraDetails: method.extraDetails,
    paymentLink: method.paymentLink,
    instructions: method.instructions,
    showOnInvoice: method.showOnInvoice,
    isDefault: method.isDefault,
  };
}
