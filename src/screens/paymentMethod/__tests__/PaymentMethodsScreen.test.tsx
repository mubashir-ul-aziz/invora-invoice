import { act, fireEvent, render, within, waitFor } from '@testing-library/react-native';
import React from 'react';
import { Dimensions, StyleSheet, Text } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { BOTTOM_SHEET_MAX_HEIGHT_RATIO, BottomSheet } from '@/components/shared/BottomSheet';
import type { PaymentMethod } from '@/domain/paymentMethod/types';
import { hasBottomActionBar, isTabBarHiddenFor } from '@/navigation/tabs';
import { useBusinessProfileStore } from '@/state/businessProfileStore';
import { usePaymentMethodStore } from '@/state/paymentMethodStore';

import { PaymentMethodsScreen } from '../PaymentMethodsScreen';

const METRICS = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 24, left: 0, right: 0, bottom: 34 } };

function method(overrides: Partial<PaymentMethod> & { id: string }): PaymentMethod {
  return {
    type: 'bank',
    providerName: `Provider ${overrides.id}`,
    accountHolder: null,
    accountId: null,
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

const MEEZAN = method({
  id: 'pm1',
  providerName: 'Meezan Bank',
  accountHolder: 'Acme Tiles',
  accountId: '0123456789',
  extraDetails: 'IBAN: PK36MEZN0001230123456789\nBranch 12',
  instructions: 'Use the invoice number as reference',
  isDefault: true,
});
const STRIPE = method({ id: 'pm2', type: 'link', providerName: 'Stripe', paymentLink: 'https://buy.stripe.com/x', showOnInvoice: false });

const navigation = { navigate: jest.fn(), goBack: jest.fn() };
const update = jest.fn();
const move = jest.fn();

function renderScreen() {
  return render(
    <SafeAreaProvider initialMetrics={METRICS}>
      <PaymentMethodsScreen navigation={navigation as never} route={{} as never} />
    </SafeAreaProvider>,
  );
}

beforeEach(() => {
  jest.clearAllMocks();
  update.mockImplementation(async (id: string, input: { isDefault: boolean }) => {
    // Like the real store: the list reloads with the saved values.
    usePaymentMethodStore.setState((state) => ({
      methods: state.methods.map((m) => (m.id === id ? { ...m, ...input } : m)),
    }));
  });
  usePaymentMethodStore.setState({ status: 'ready', methods: [MEEZAN, STRIPE], error: null, load: jest.fn(async () => undefined), update, move });
  useBusinessProfileStore.setState({ status: 'ready', profile: { businessName: 'Acme' } as never, load: jest.fn(async () => undefined) } as never);
});

describe('PaymentMethodsScreen empty state', () => {
  it('shows one centred card with the add button inside it, and no intro or bottom bar, like the empty Invoices list', async () => {
    usePaymentMethodStore.setState({ status: 'ready', methods: [] });
    const view = await renderScreen();

    const card = within(view.getByTestId('payment-methods-empty'));
    expect(card.getByText('No payment methods yet')).toBeTruthy();
    expect(card.getByText(/Each invoice can show up to 3 of them\./)).toBeTruthy();
    expect(view.queryByText(/Add how clients can pay you/)).toBeNull();
    expect(view.getAllByTestId('add-payment-method')).toHaveLength(1);

    await fireEvent.press(card.getByTestId('add-payment-method'));
    expect(navigation.navigate).toHaveBeenCalledWith('PaymentMethodForm');
  });

  it('keeps the intro and a floating Add button (like "Create invoice") once there are methods', async () => {
    const view = await renderScreen();
    expect(view.getByText(/Add how clients can pay you/)).toBeTruthy();
    expect(view.queryByTestId('payment-methods-empty')).toBeNull();

    const add = view.getByTestId('add-payment-method');
    expect(add).toHaveTextContent(/Add payment method/);
    expect(StyleSheet.flatten(add.props.style)).toMatchObject({ position: 'absolute', right: 16, bottom: 24, borderRadius: 999 });
    await fireEvent.press(add);
    expect(navigation.navigate).toHaveBeenCalledWith('PaymentMethodForm');

    // Still a focused flow (no tab bar), but no fixed bottom action bar under the list any more.
    expect(isTabBarHiddenFor({ name: 'PaymentMethods' })).toBe(true);
    expect(hasBottomActionBar({ name: 'PaymentMethods' })).toBe(false);
  });
});

describe('PaymentMethodsScreen cards', () => {
  it('shows only the provider and account holder, an Active badge on active methods, and keeps the move arrows', async () => {
    const view = await renderScreen();

    const card = within(view.getByTestId('payment-method-row-pm1'));
    expect(card.getByText('Meezan Bank')).toBeTruthy();
    expect(card.getByText('Acme Tiles')).toBeTruthy();
    expect(card.getByTestId('payment-method-active-pm1')).toHaveTextContent('Active');
    expect(card.queryByText(/0123456789/)).toBeNull();
    expect(card.queryByText('Bank')).toBeNull();
    expect(view.queryByText('Default')).toBeNull();
    // "Hidden" only on methods switched off for new invoices (Stripe), never on ones that are on.
    expect(view.getByTestId('payment-method-hidden-pm2')).toHaveTextContent('Hidden');
    expect(view.queryByTestId('payment-method-hidden-pm1')).toBeNull();
    expect(view.getAllByText('Hidden')).toHaveLength(1);
    expect(view.queryByTestId('payment-method-active-pm2')).toBeNull();

    await fireEvent.press(view.getByTestId('payment-method-down-pm1'));
    expect(move).toHaveBeenCalledWith('pm1', 1);
    expect(view.getByTestId('payment-method-up-pm1')).toBeDisabled();
    expect(view.getByTestId('payment-method-down-pm2')).toBeDisabled();
  });

  it('opens every detail in the bottom sheet instead of the edit form', async () => {
    const view = await renderScreen();
    expect(view.queryByTestId('payment-method-sheet')).toBeNull();

    await fireEvent.press(view.getByTestId('payment-method-open-pm1'));

    expect(navigation.navigate).not.toHaveBeenCalled();
    const sheet = within(view.getByTestId('payment-method-sheet'));
    expect(sheet.getByTestId('payment-method-sheet-title')).toHaveTextContent('Meezan Bank');
    expect(sheet.getByTestId('payment-method-sheet-type')).toHaveTextContent('TypeBank');
    expect(sheet.getByTestId('payment-method-sheet-account-holder')).toHaveTextContent('Account HolderAcme Tiles');
    expect(sheet.getByTestId('payment-method-sheet-account-id')).toHaveTextContent('Account Number0123456789');
    expect(sheet.getByText('IBAN: PK36MEZN0001230123456789\nBranch 12')).toBeTruthy();
    expect(sheet.getByTestId('payment-method-sheet-instructions')).toHaveTextContent(/Use the invoice number/);
    expect(sheet.getByTestId('payment-method-sheet-show-on-invoice')).toHaveTextContent('Show on InvoicesYes');
    // Empty fields are left out.
    expect(sheet.queryByTestId('payment-method-sheet-payment-link')).toBeNull();
    expect(sheet.getByTestId('payment-method-sheet-active')).toBeChecked();
  });

  it('makes a second method active from the sheet, saving every other field and keeping the first active', async () => {
    usePaymentMethodStore.setState({ methods: [MEEZAN, { ...STRIPE, showOnInvoice: true }] });
    const view = await renderScreen();
    await fireEvent.press(view.getByTestId('payment-method-open-pm2'));
    expect(view.getByTestId('payment-method-sheet-active')).not.toBeChecked();

    await act(async () => {
      await fireEvent.press(view.getByTestId('payment-method-sheet-active'));
    });

    expect(update).toHaveBeenCalledWith('pm2', {
      type: 'link',
      providerName: 'Stripe',
      accountHolder: null,
      accountId: null,
      extraDetails: null,
      paymentLink: 'https://buy.stripe.com/x',
      instructions: null,
      showOnInvoice: true,
      isDefault: true,
    });
    expect(view.getByTestId('payment-method-sheet-active')).toBeChecked();
    expect(view.getByTestId('payment-method-active-pm2')).toBeTruthy();
    expect(view.getByTestId('payment-method-active-pm1')).toBeTruthy();

    await act(async () => {
      await fireEvent.press(view.getByTestId('payment-method-sheet-active'));
    });
    expect(update).toHaveBeenLastCalledWith('pm2', expect.objectContaining({ isDefault: false }));
    expect(view.queryByTestId('payment-method-active-pm2')).toBeNull();
  });

  it('keeps a hidden method off and says why under the provider name when Active is tapped', async () => {
    const view = await renderScreen();
    await fireEvent.press(view.getByTestId('payment-method-open-pm2'));

    expect(view.queryByTestId('payment-method-sheet-active-message')).toBeNull();
    await fireEvent.press(view.getByTestId('payment-method-sheet-active'));
    expect(view.getByTestId('payment-method-sheet-active-message')).toHaveTextContent(/Show on invoices/);
    expect(view.getByTestId('payment-method-sheet-active')).not.toBeChecked();
    expect(update).not.toHaveBeenCalled();
  });

  it('refuses a fourth active method with a message, which is gone when another method is opened', async () => {
    const active = ['a', 'b', 'c'].map((id) => method({ id, isDefault: true }));
    usePaymentMethodStore.setState({ methods: [...active, method({ id: 'd' })] });
    const view = await renderScreen();

    await fireEvent.press(view.getByTestId('payment-method-open-d'));
    await fireEvent.press(view.getByTestId('payment-method-sheet-active'));
    expect(update).not.toHaveBeenCalled();
    expect(view.getByTestId('payment-method-sheet-active-message')).toHaveTextContent(/3 payment methods are already active/);

    await fireEvent.press(view.getByTestId('payment-method-open-a'));
    expect(view.queryByTestId('payment-method-sheet-active-message')).toBeNull();
    await fireEvent.press(view.getByTestId('payment-method-sheet-active'));
    expect(update).toHaveBeenCalledWith('a', expect.objectContaining({ isDefault: false }));
  });

  it('closes the sheet and opens the edit form from the Edit button', async () => {
    const view = await renderScreen();
    await fireEvent.press(view.getByTestId('payment-method-open-pm1'));

    await fireEvent.press(view.getByTestId('payment-method-sheet-edit'));

    expect(navigation.navigate).toHaveBeenCalledWith('PaymentMethodForm', { methodId: 'pm1' });
    await waitFor(() => expect(view.queryByTestId('payment-method-sheet')).toBeNull());
  });
});

describe('BottomSheet', () => {
  function renderSheet(onClose = jest.fn()) {
    return render(
      <SafeAreaProvider initialMetrics={METRICS}>
        <BottomSheet visible onClose={onClose} header={<Text>Header</Text>} footer={<Text testID="footer">Footer</Text>}>
          <Text>Body</Text>
        </BottomSheet>
      </SafeAreaProvider>,
    );
  }

  it('grows to at most 77% of the screen, scrolls only the body and keeps the footer outside the scroll', async () => {
    const view = await renderSheet();

    const sheetStyle = StyleSheet.flatten(view.getByTestId('bottom-sheet').props.style);
    expect(BOTTOM_SHEET_MAX_HEIGHT_RATIO).toBe(0.77);
    expect(sheetStyle.maxHeight).toBe(Math.round(Dimensions.get('window').height * 0.77));

    const scroll = view.getByTestId('bottom-sheet-scroll');
    expect(within(scroll).getByText('Body')).toBeTruthy();
    expect(within(scroll).queryByText('Header')).toBeNull();
    expect(within(scroll).queryByTestId('footer')).toBeNull();
    expect(StyleSheet.flatten(scroll.props.style)).toMatchObject({ flexGrow: 0, flexShrink: 1 });
  });

  it('closes on a backdrop tap', async () => {
    const onClose = jest.fn();
    const view = await renderSheet(onClose);
    await fireEvent.press(view.getByTestId('bottom-sheet-backdrop'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
