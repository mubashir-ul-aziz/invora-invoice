import { fireEvent, render } from '@testing-library/react-native';
import React from 'react';
import { Dimensions, PixelRatio, StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { MAX_FONT_SCALE } from '@/components/shared/ScaledText';
import { usePaymentMethodStore } from '@/state/paymentMethodStore';

import { PaymentMethodFormScreen } from '../PaymentMethodFormScreen';

const METRICS = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 24, left: 0, right: 0, bottom: 34 } };

async function renderForm() {
  usePaymentMethodStore.setState({ status: 'ready', methods: [] });
  return render(
    <SafeAreaProvider initialMetrics={METRICS}>
      <PaymentMethodFormScreen navigation={{ navigate: jest.fn(), goBack: jest.fn() } as never} route={{ params: undefined } as never} />
    </SafeAreaProvider>,
  );
}

describe('PaymentMethodFormScreen placeholders', () => {
  it('keeps single-line placeholders on one line so they do not jump on focus', async () => {
    const view = await renderForm();

    expect(view.getByTestId('field-accountHolder').props.placeholder).toBe('e.g. Acme Tiles');
    for (const id of ['field-providerName', 'field-accountHolder', 'field-accountId', 'field-paymentLink']) {
      expect(view.getByTestId(id).props.numberOfLines).toBe(1);
    }
  });

  it.each(['field-extraDetails', 'field-instructions'])(
    '%s: is at least 3 text lines tall and its placeholder has the typed text\'s font size and line height',
    async (id) => {
      const view = await renderForm();
      const input = view.getByTestId(id);
      const inputStyle = StyleSheet.flatten(input.props.style);
      const placeholder = view.getByTestId(`${id}-placeholder`, { includeHiddenElements: true });
      const placeholderStyle = StyleSheet.flatten(placeholder.props.style);

      expect(input.props.numberOfLines).toBeUndefined();
      expect(input.props.placeholder).toBeUndefined();
      expect(input.props.accessibilityHint).toBe(placeholder.props.children);
      expect(placeholderStyle.fontSize).toBe(inputStyle.fontSize);
      expect(placeholderStyle.lineHeight).toBe(inputStyle.lineHeight);
      expect(inputStyle).toMatchObject({ fontSize: 15, lineHeight: 20 });

      // 3 lines rounded up to whole device pixels, plus padding, border and 4px so the 3rd line never grows the box.
      const line = Math.ceil(PixelRatio.getPixelSizeForLayoutSize(20 * Math.min(Dimensions.get('window').fontScale, MAX_FONT_SCALE))) / PixelRatio.get();
      expect(line).toBeGreaterThanOrEqual(20);
      expect(inputStyle.minHeight).toBeCloseTo(3 * line + 2 * (10 + 1) + 4);
      expect(inputStyle.includeFontPadding).toBe(false);
      expect(placeholderStyle.includeFontPadding).toBe(false);
      // Lined up with where the typed text starts: inside the border and padding.
      expect(placeholderStyle).toMatchObject({ position: 'absolute', top: 11, left: 13, right: 13 });

      await fireEvent.changeText(input, 'Some text');
      expect(view.queryByTestId(`${id}-placeholder`, { includeHiddenElements: true })).toBeNull();
    },
  );
});

describe('PaymentMethodFormScreen Active switch', () => {
  it('turns off and is disabled when the method is hidden from invoices, and stays off when shown again', async () => {
    const view = await renderForm();
    await fireEvent.press(view.getByTestId('field-isDefault'));
    expect(view.getByTestId('field-isDefault')).toBeChecked();

    await fireEvent.press(view.getByTestId('field-showOnInvoice'));
    expect(view.getByTestId('field-isDefault')).not.toBeChecked();
    expect(view.getByTestId('field-isDefault')).toBeDisabled();

    await fireEvent.press(view.getByTestId('field-showOnInvoice'));
    expect(view.getByTestId('field-isDefault')).toBeEnabled();
    expect(view.getByTestId('field-isDefault')).not.toBeChecked();
  });
});
