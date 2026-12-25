import type { InvoiceTemplate } from '@/domain/business/types';
import { calculateLineTotal, sumInvoiceTotals, toLineCalcInput } from '@/domain/invoice/calculations';
import { addDaysIso } from '@/domain/invoice/formMapping';
import { reconcileInvoiceLineWithFieldConfig } from '@/domain/invoice/snapshot';
import { computeInvoiceStatus } from '@/domain/invoice/status';
import {
  EMPTY_INVOICE_ITEM_INPUT,
  type Invoice,
  type InvoiceItemInput,
  type InvoiceItemSnapshot,
  type InvoiceStatus,
} from '@/domain/invoice/types';
import type { FieldKey } from '@/domain/invoiceType/fieldCatalog';
import { getInvoiceTypeDefinition, type InvoiceTypeId } from '@/domain/invoiceType/invoiceTypeRegistry';
import { resolveInvoiceFieldConfig, type InvoiceFieldConfig } from '@/domain/invoiceType/types';
import { sumPayments } from '@/domain/payment/calculations';
import type { Payment, PaymentMethod } from '@/domain/payment/types';
import type { InvoicePaymentMethodSnapshot } from '@/domain/paymentMethod/snapshot';
import type { PaymentMethodType } from '@/domain/paymentMethod/types';
import { buildInvoicePdfData } from '@/domain/pdf/buildInvoicePdfData';
import type { PdfPageSize } from '@/domain/pdf/pageSize';
import type { InvoicePdfData } from '@/domain/pdf/types';

import { EXAMPLE_LOGO_DATA_URI, EXAMPLE_SIGNATURE_DATA_URI, EXAMPLE_STAMP_DATA_URI } from './images';

/**
 * The example invoices: one per invoice type, built in code and never saved. They are not in the database, so they
 * can't be edited or deleted and never touch the plan limit, dashboard totals, customers, numbering or backups.
 *
 * Between them they show every calculation the app has. The four items of each invoice are the four combinations of
 * measurement mode (Calculate / Enter Total) and price mode (Unit Price / Total Item Price), with no adjustment, a
 * discount, a tax, and both (`LINE_MODES`). Every amount comes from the app's own calculators.
 *
 * They can be shared with anyone, so nothing in them can be used: the web addresses end in the reserved ".test",
 * the phone numbers are reserved for fiction and the account numbers are zeros.
 */

/** Printed beside the invoice number, in the app and on the PDF. */
export const EXAMPLE_INVOICE_FLAG = 'Example Invoice';

export interface ExampleInvoice {
  /** Also the example's identity: there is exactly one per invoice type. */
  typeId: InvoiceTypeId;
  typeLabel: string;
  status: InvoiceStatus;
  /** Everything the preview and the PDF show. */
  data: InvoicePdfData;
}

export interface ExampleInvoiceOptions {
  /** `YYYY-MM-DD`. Every date is relative to it, so an "overdue" or "partial" example always stays that. */
  today: string;
  /** The business's own currency; USD until it has one. */
  currency?: string | null;
  pageSize?: PdfPageSize;
}

/** Items 1 to 4 of every example. */
const LINE_MODES: Pick<InvoiceItemInput, 'measurementMode' | 'priceMode' | 'discountPercent' | 'taxPercent'>[] = [
  { measurementMode: 'calculate', priceMode: 'unit', discountPercent: null, taxPercent: null },
  { measurementMode: 'total', priceMode: 'unit', discountPercent: 10, taxPercent: null },
  { measurementMode: 'calculate', priceMode: 'total', discountPercent: null, taxPercent: 5 },
  { measurementMode: 'total', priceMode: 'total', discountPercent: 10, taxPercent: 5 },
];

/** `price` is the unit price for items 1 and 2, and the whole item's price for items 3 and 4. */
type ExampleLine = Partial<InvoiceItemInput> & { itemName: string; description: string; sku: string; price: number };

interface ExamplePayment {
  daysAgo: number;
  method: PaymentMethod;
  amount: number;
  reference: string | null;
}

interface ExampleDefinition {
  typeId: InvoiceTypeId;
  template: InvoiceTemplate;
  customer: { name: string; address: string; phone: string; email: string };
  issuedDaysAgo: number;
  /** Negative = already past. */
  dueInDays: number;
  cancelled?: boolean;
  methods: [PaymentMethodType, PaymentMethodType, PaymentMethodType];
  lines: [ExampleLine, ExampleLine, ExampleLine, ExampleLine];
  payments: ExamplePayment[];
  notes: string;
}

const BUSINESS_NAME = 'Trading Co.';

const BUSINESS = {
  businessName: BUSINESS_NAME,
  address: '12 Market Street\nSpringfield',
  phone: '+1 555-0100',
  email: 'billing@tradingco.test',
  website: 'www.tradingco.test',
  taxId: 'TAX-000000',
  signatoryName: 'Alex Morgan',
  signatoryTitle: 'Accounts Manager',
};

const TERMS = 'Please pay by the due date and quote the invoice number with your payment.';

const PAYMENT_METHODS: Record<PaymentMethodType, InvoicePaymentMethodSnapshot> = {
  bank: {
    id: 'bank',
    type: 'bank',
    providerName: 'Bank Account',
    accountHolder: BUSINESS_NAME,
    accountId: '0000000000',
    extraDetails: 'IBAN: XX00 0000 0000 0000 0000\nSWIFT: XXXXXXXX',
    paymentLink: null,
    instructions: null,
  },
  wallet: {
    id: 'wallet',
    type: 'wallet',
    providerName: 'Mobile Wallet',
    accountHolder: BUSINESS_NAME,
    accountId: '+1 555-0100',
    extraDetails: null,
    paymentLink: null,
    instructions: 'Send a screenshot after paying.',
  },
  paypal: {
    id: 'paypal',
    type: 'paypal',
    providerName: 'PayPal',
    accountHolder: BUSINESS_NAME,
    accountId: 'pay@tradingco.test',
    extraDetails: null,
    paymentLink: null,
    instructions: null,
  },
  link: {
    id: 'link',
    type: 'link',
    providerName: 'Pay by Card Online',
    accountHolder: null,
    accountId: null,
    extraDetails: null,
    paymentLink: 'https://pay.tradingco.test/invoice',
    instructions: 'Scan the code or open the link.',
  },
  other: {
    id: 'other',
    type: 'other',
    providerName: 'Cheque',
    accountHolder: BUSINESS_NAME,
    accountId: 'Payable to the business name',
    extraDetails: null,
    paymentLink: null,
    instructions: null,
  },
};

/** The Custom example's own field choice: a quantity-priced item that also records its weight and size. */
const CUSTOM_FIELDS: FieldKey[] = [
  'itemName',
  'description',
  'sku',
  'quantity',
  'unit',
  'weight',
  'length',
  'width',
  'height',
  'unitPrice',
  'discount',
  'tax',
];

const DEFINITIONS: ExampleDefinition[] = [
  {
    typeId: 'general',
    template: 'classic',
    customer: { name: 'Greenfield School', address: '4 College Road, Springfield', phone: '+1 555-0101', email: 'office@greenfield.test' },
    issuedDaysAgo: 30,
    dueInDays: -5,
    methods: ['bank', 'wallet', 'paypal'],
    lines: [
      { itemName: 'Printer Paper', description: 'A4, 80 gsm', sku: 'OFF-101', quantity: 10, unit: 'box', price: 20 },
      { itemName: 'Ballpoint Pens', description: 'Blue ink', sku: 'OFF-102', quantity: 20, unit: 'pack', price: 5 },
      { itemName: 'Desk Lamps', description: 'LED, adjustable', sku: 'OFF-103', quantity: 4, unit: 'pcs', price: 100 },
      { itemName: 'Office Chairs', description: 'Set of two', sku: 'OFF-104', quantity: 2, unit: 'set', price: 200 },
    ],
    payments: [
      { daysAgo: 25, method: 'cash', amount: 200, reference: 'Receipt 14' },
      { daysAgo: 15, method: 'bank_transfer', amount: 200, reference: 'TRX-20114' },
      { daysAgo: 8, method: 'card', amount: 184, reference: 'Card ending 0000' },
    ],
    notes: 'Delivered to the school office. Thank you for your order.',
  },
  {
    typeId: 'quantity',
    template: 'modern',
    customer: { name: 'Riverside Gift Shop', address: '27 River Lane, Springfield', phone: '+1 555-0102', email: 'orders@riverside.test' },
    issuedDaysAgo: 10,
    dueInDays: 10,
    methods: ['wallet', 'link', 'other'],
    lines: [
      { itemName: 'Printed T-Shirts', description: 'Cotton, mixed sizes', sku: 'SHP-201', quantity: 20, unit: 'pcs', price: 15 },
      { itemName: 'Coffee Mugs', description: 'White ceramic', sku: 'SHP-202', quantity: 5, unit: 'dozen', price: 40 },
      { itemName: 'Baseball Caps', description: 'Embroidered logo', sku: 'SHP-203', quantity: 30, unit: 'pcs', price: 200 },
      { itemName: 'Gift Boxes', description: 'Ribbon included', sku: 'SHP-204', quantity: 10, unit: 'box', price: 400 },
    ],
    payments: [
      { daysAgo: 10, method: 'cash', amount: 300, reference: 'Advance' },
      { daysAgo: 4, method: 'card', amount: 200, reference: 'Card ending 0000' },
    ],
    notes: 'The rest is due after the second delivery.',
  },
  {
    typeId: 'weight',
    template: 'compact',
    customer: { name: 'Corner Grocery', address: '8 Station Road, Springfield', phone: '+1 555-0103', email: 'buyer@cornergrocery.test' },
    issuedDaysAgo: 6,
    dueInDays: 8,
    methods: ['bank', 'paypal', 'link'],
    lines: [
      { itemName: 'Basmati Rice', description: 'Long grain', sku: 'GRO-301', weight: 25, weightUnit: 'kg', price: 4 },
      { itemName: 'Ground Spice', description: 'Mixed spice', sku: 'GRO-302', weight: 500, weightUnit: 'g', price: 0.2 },
      { itemName: 'Coffee Beans', description: 'Medium roast', sku: 'GRO-303', weight: 10, weightUnit: 'lb', price: 100 },
      { itemName: 'Green Tea', description: 'Loose leaf', sku: 'GRO-304', weight: 40, weightUnit: 'oz', price: 200 },
    ],
    payments: [
      { daysAgo: 6, method: 'cash', amount: 284, reference: 'Paid on delivery' },
      { daysAgo: 3, method: 'card', amount: 200, reference: 'Card ending 0000' },
    ],
    notes: 'Weighed and packed at our warehouse.',
  },
  {
    typeId: 'length',
    template: 'classic',
    customer: { name: 'Hillside Interiors', address: '61 Hill Street, Springfield', phone: '+1 555-0104', email: 'accounts@hillside.test' },
    issuedDaysAgo: 45,
    dueInDays: -15,
    methods: ['bank', 'wallet', 'other'],
    lines: [
      { itemName: 'Electric Cable', description: 'Copper, 2.5 mm', sku: 'LEN-401', length: 50, lengthUnit: 'm', price: 3 },
      { itemName: 'Satin Ribbon', description: 'Gold', sku: 'LEN-402', length: 300, lengthUnit: 'cm', price: 0.5 },
      { itemName: 'Wood Trim', description: 'Oak finish', sku: 'LEN-403', length: 40, lengthUnit: 'ft', price: 200 },
      { itemName: 'Curtain Fabric', description: 'Linen blend', sku: 'LEN-404', length: 20, lengthUnit: 'yd', price: 400 },
    ],
    payments: [
      { daysAgo: 30, method: 'bank_transfer', amount: 200, reference: 'TRX-20177' },
      { daysAgo: 20, method: 'cash', amount: 173, reference: 'Receipt 22' },
    ],
    notes: 'This invoice is past its due date. Please pay the remaining balance.',
  },
  {
    typeId: 'area',
    template: 'modern',
    customer: { name: 'Lakeview Homes', address: '15 Lake Avenue, Springfield', phone: '+1 555-0105', email: 'projects@lakeview.test' },
    issuedDaysAgo: 14,
    dueInDays: 16,
    methods: ['bank', 'paypal', 'other'],
    lines: [
      { itemName: 'Floor Tiles', description: 'Supplied and fitted', sku: 'ARE-501', length: 5, width: 4, lengthUnit: 'm', price: 25 },
      { itemName: 'Wall Painting', description: 'Two coats', sku: 'ARE-502', totalMeasurement: 200, lengthUnit: 'ft', price: 2 },
      { itemName: 'Glass Panel', description: 'Tempered', sku: 'ARE-503', length: 24, width: 36, lengthUnit: 'in', price: 100 },
      { itemName: 'Carpet', description: 'Fitted, bedrooms', sku: 'ARE-504', totalMeasurement: 30, lengthUnit: 'yd', price: 600 },
    ],
    payments: [
      { daysAgo: 14, method: 'bank_transfer', amount: 500, reference: 'TRX-20230' },
      { daysAgo: 9, method: 'cash', amount: 300, reference: 'Receipt 31' },
      { daysAgo: 2, method: 'paypal', amount: 200, reference: 'PP-0000' },
    ],
    notes: 'All rooms were measured on site before work started.',
  },
  {
    typeId: 'volume',
    template: 'compact',
    customer: { name: 'Stonebridge Builders', address: '90 Mill Road, Springfield', phone: '+1 555-0106', email: 'site@stonebridge.test' },
    issuedDaysAgo: 2,
    dueInDays: 28,
    methods: ['wallet', 'paypal', 'link'],
    lines: [
      { itemName: 'Ready-Mix Concrete', description: 'Foundation slab', sku: 'VOL-601', length: 4, width: 3, height: 0.5, lengthUnit: 'm', price: 100 },
      { itemName: 'Garden Soil', description: 'Screened topsoil', sku: 'VOL-602', totalMeasurement: 50, lengthUnit: 'ft', price: 4 },
      { itemName: 'Storage Box', description: 'Heavy duty', sku: 'VOL-603', length: 60, width: 40, height: 30, lengthUnit: 'cm', price: 80 },
      { itemName: 'Machined Metal Part', description: 'Made to order', sku: 'VOL-604', totalMeasurement: 8000, lengthUnit: 'mm', price: 200 },
    ],
    payments: [
      { daysAgo: 2, method: 'cash', amount: 200, reference: 'Advance' },
      { daysAgo: 1, method: 'bank_transfer', amount: 253, reference: 'TRX-20281' },
    ],
    notes: 'Delivery to the site is included.',
  },
  {
    typeId: 'time',
    template: 'classic',
    customer: { name: 'Brightside Media', address: '33 Park Square, Springfield', phone: '+1 555-0107', email: 'finance@brightside.test' },
    issuedDaysAgo: 20,
    dueInDays: 10,
    methods: ['bank', 'link', 'other'],
    lines: [
      { itemName: 'Website Design', description: 'Home and contact pages', sku: '', quantity: 10, timeUnit: 'hour', price: 50 },
      { itemName: 'Phone Support', description: 'Remote help', sku: '', quantity: 100, timeUnit: 'minute', price: 2 },
      { itemName: 'On-Site Work', description: 'Setup and training', sku: '', quantity: 3, timeUnit: 'day', price: 600 },
      { itemName: 'Project Management', description: 'Planning and reports', sku: '', quantity: 1, timeUnit: 'week', price: 1000 },
    ],
    payments: [
      { daysAgo: 18, method: 'paypal', amount: 1000, reference: 'PP-0000' },
      { daysAgo: 5, method: 'bank_transfer', amount: 500, reference: 'TRX-20262' },
    ],
    notes: 'Time sheets are available on request.',
  },
  {
    typeId: 'service',
    template: 'modern',
    customer: { name: 'Maple Court Apartments', address: '2 Maple Court, Springfield', phone: '+1 555-0108', email: 'manager@maplecourt.test' },
    issuedDaysAgo: 18,
    dueInDays: -4,
    methods: ['wallet', 'paypal', 'other'],
    lines: [
      { itemName: 'Air Conditioner Repair', description: 'Two units', sku: 'SRV-801', quantity: 2, unit: 'unit', price: 75 },
      { itemName: 'Deep Cleaning', description: 'Shared areas', sku: 'SRV-802', quantity: 4, unit: 'hr', price: 25 },
      { itemName: 'Water Heater Installation', description: 'Parts included', sku: 'SRV-803', quantity: 1, unit: 'unit', price: 300 },
      { itemName: 'Yearly Maintenance', description: 'Four visits', sku: 'SRV-804', quantity: 1, unit: 'set', price: 400 },
    ],
    payments: [
      { daysAgo: 16, method: 'card', amount: 500, reference: 'Card ending 0000' },
      { daysAgo: 6, method: 'other', amount: 433, reference: 'Cheque 000118' },
    ],
    notes: 'All repairs have a 90-day guarantee.',
  },
  {
    typeId: 'custom',
    template: 'compact',
    customer: { name: 'Oakwood Cafe', address: '19 High Street, Springfield', phone: '+1 555-0109', email: 'hello@oakwoodcafe.test' },
    issuedDaysAgo: 12,
    dueInDays: 18,
    cancelled: true,
    methods: ['bank', 'wallet', 'link'],
    lines: [
      { itemName: 'Wooden Table', description: 'Solid oak', sku: 'FUR-901', quantity: 2, unit: 'pcs', weight: 35, length: 180, width: 90, height: 75, price: 250 },
      { itemName: 'Display Cabinet', description: 'Glass doors', sku: 'FUR-902', quantity: 1, unit: 'pcs', weight: 48, length: 100, width: 45, height: 190, price: 400 },
      { itemName: 'Dining Chairs', description: 'Padded seats', sku: 'FUR-903', quantity: 6, unit: 'pcs', weight: 5.5, length: 45, width: 50, height: 90, price: 300 },
      { itemName: 'Bookshelf', description: 'Five shelves', sku: 'FUR-904', quantity: 2, unit: 'pcs', weight: 28, length: 80, width: 30, height: 200, price: 600 },
    ],
    payments: [
      { daysAgo: 11, method: 'cash', amount: 300, reference: 'Deposit' },
      { daysAgo: 7, method: 'card', amount: 200, reference: 'Card ending 0000' },
    ],
    notes: 'The customer cancelled this order. Weights are in kg and sizes in cm.',
  },
];

function buildLine(line: ExampleLine, index: number, typeId: InvoiceTypeId, fieldConfig: InvoiceFieldConfig): InvoiceItemSnapshot {
  const { price, ...fields } = line;
  const mode = LINE_MODES[index];
  const isTotalPrice = mode.priceMode === 'total';
  const input = reconcileInvoiceLineWithFieldConfig(
    {
      ...EMPTY_INVOICE_ITEM_INPUT,
      ...fields,
      ...mode,
      unitPrice: isTotalPrice ? 0 : price,
      totalPrice: isTotalPrice ? price : null,
    },
    fieldConfig,
  );
  const { subtotal, discountAmount, taxAmount, lineTotal } = calculateLineTotal(toLineCalcInput(input), typeId);
  return { ...input, id: `example-${typeId}-${index + 1}`, subtotal, discountAmount, taxAmount, lineTotal };
}

function buildExample(definition: ExampleDefinition, index: number, options: ExampleInvoiceOptions): ExampleInvoice {
  const { typeId, customer } = definition;
  const { today } = options;
  const id = `example-${typeId}`;
  const invoiceNumber = `INV-${String(index + 1).padStart(2, '0')}`;
  const issueDate = addDaysIso(today, -definition.issuedDaysAgo);
  const customFieldKeys = typeId === 'custom' ? CUSTOM_FIELDS : [];
  const fieldConfig = resolveInvoiceFieldConfig({ invoiceTypeId: typeId, customFieldKeys });

  const invoice: Invoice = {
    id,
    invoiceNumber,
    customerId: id,
    customerName: customer.name,
    invoiceTypeId: typeId,
    issueDate,
    dueDate: addDaysIso(today, definition.dueInDays),
    notes: definition.notes,
    terms: TERMS,
    currency: options.currency || 'USD',
    businessSnapshot: BUSINESS,
    customerSnapshot: { ...customer, website: null },
    paymentMethods: definition.methods.map((type) => PAYMENT_METHODS[type]),
    cancelledAt: definition.cancelled ? `${today}T00:00:00.000Z` : null,
    items: definition.lines.map((line, lineIndex) => buildLine(line, lineIndex, typeId, fieldConfig)),
    createdAt: issueDate,
    updatedAt: issueDate,
  };
  const payments: Payment[] = definition.payments.map((payment, paymentIndex) => {
    const paymentDate = addDaysIso(today, -payment.daysAgo);
    return {
      id: `${id}-payment-${paymentIndex + 1}`,
      invoiceId: id,
      invoiceNumber,
      customerId: id,
      customerName: customer.name,
      amount: payment.amount,
      paymentDate,
      method: payment.method,
      reference: payment.reference,
      notes: null,
      createdAt: paymentDate,
      updatedAt: paymentDate,
    };
  });

  const totals = sumInvoiceTotals(invoice.items);
  const status = computeInvoiceStatus({
    grandTotal: totals.grandTotal,
    amountPaid: sumPayments(payments),
    dueDate: invoice.dueDate,
    cancelledAt: invoice.cancelledAt,
    today,
  });

  return {
    typeId,
    typeLabel: getInvoiceTypeDefinition(typeId).label,
    status,
    data: {
      ...buildInvoicePdfData({
        template: definition.template,
        pageSize: options.pageSize,
        invoice,
        totals,
        status,
        payments,
        business: null,
        customer: null,
        fieldConfig,
        logoDataUri: EXAMPLE_LOGO_DATA_URI,
        signatureDataUri: EXAMPLE_SIGNATURE_DATA_URI,
        stampDataUri: EXAMPLE_STAMP_DATA_URI,
      }),
      invoiceFlag: EXAMPLE_INVOICE_FLAG,
    },
  };
}

/** All examples, in the invoice types' own order. */
export function getExampleInvoices(options: ExampleInvoiceOptions): ExampleInvoice[] {
  return DEFINITIONS.map((definition, index) => buildExample(definition, index, options));
}

export function getExampleInvoice(typeId: InvoiceTypeId, options: ExampleInvoiceOptions): ExampleInvoice | null {
  return getExampleInvoices(options).find((example) => example.typeId === typeId) ?? null;
}
