import { screenTransition } from '../transitions';

const animationOf = (name: string, params?: object, reduceMotion = false) =>
  screenTransition({ name, params }, reduceMotion).animation;

describe('screenTransition', () => {
  it.each(['InvoiceDetail', 'EditCustomer', 'CreateInvoiceItems', 'EditInvoiceLine', 'InvoiceReview', 'Security'])(
    'slides %s in from the right',
    (name) => expect(animationOf(name)).toBe('ios_from_right'),
  );

  it.each(['CreateCustomer', 'CreateItem', 'RecordPayment'])('raises %s from the bottom', (name) =>
    expect(animationOf(name)).toBe('slide_from_bottom'),
  );

  it('raises a list from the bottom only when it opens a new flow as a picker', () => {
    const pick = () => {};
    expect(animationOf('CustomerList', { onSelectCustomer: pick })).toBe('slide_from_bottom');
    expect(animationOf('InvoiceList', { onSelectInvoice: pick })).toBe('slide_from_bottom');
    expect(animationOf('CustomerList')).toBe('ios_from_right');
    expect(animationOf('InvoiceList')).toBe('ios_from_right');
    // A step inside the invoice flow, not the start of one.
    expect(animationOf('ItemList', { onSelectItem: pick })).toBe('ios_from_right');
  });

  it('raises the payment method form when adding, slides it when editing', () => {
    expect(animationOf('PaymentMethodForm')).toBe('slide_from_bottom');
    expect(animationOf('PaymentMethodForm', { methodId: 'm1' })).toBe('ios_from_right');
  });

  it('does not animate the edit-invoice loader, which replaces itself with a screen that does', () => {
    expect(animationOf('EditInvoice', { invoiceId: 'i1' })).toBe('none');
  });

  it('fades instead of sliding when the device asks for reduced motion', () => {
    expect(animationOf('InvoiceDetail', undefined, true)).toBe('fade');
    expect(animationOf('CreateCustomer', undefined, true)).toBe('fade');
  });
});
