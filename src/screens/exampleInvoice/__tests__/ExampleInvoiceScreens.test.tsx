import { fireEvent, render, waitFor } from '@testing-library/react-native';
import React from 'react';

import { INVOICE_TYPE_IDS } from '@/domain/invoiceType/invoiceTypeRegistry';
import { useToastStore } from '@/state/toastStore';

const mockShare = jest.fn();
jest.mock('@/data/pdf/shareExampleInvoice', () => ({ shareExampleInvoice: (...args: unknown[]) => mockShare(...args) }));
let mockUnavailableReason: string | undefined;
jest.mock('@/data/container', () => ({
  ...jest.requireActual('@/data/container'),
  getPdfService: () => ({ unavailableReason: mockUnavailableReason }),
}));

import { ExampleInvoiceScreen } from '../ExampleInvoiceScreen';
import { ExampleInvoicesScreen } from '../ExampleInvoicesScreen';

const navigation = { navigate: jest.fn() };
const renderOne = (typeId: string) =>
  render(<ExampleInvoiceScreen navigation={navigation as never} route={{ params: { typeId } } as never} />);

beforeEach(() => {
  mockShare.mockReset().mockResolvedValue(undefined);
  mockUnavailableReason = undefined;
});

describe('example invoice screens', () => {
  it('lists every invoice type, flagged, and opens the one tapped', async () => {
    const view = await render(<ExampleInvoicesScreen navigation={navigation as never} route={{} as never} />);
    for (const typeId of INVOICE_TYPE_IDS) expect(view.getByTestId(`example-invoice-row-${typeId}`)).toBeTruthy();
    expect(view.getAllByText('Example Invoice')).toHaveLength(INVOICE_TYPE_IDS.length);
    await fireEvent.press(view.getByTestId('example-invoice-row-volume'));
    expect(navigation.navigate).toHaveBeenCalledWith('ExampleInvoice', { typeId: 'volume' });
  });

  it.each(INVOICE_TYPE_IDS)('shows the %s example with Share as its only button', async (typeId) => {
    const view = await renderOne(typeId);
    expect(view.getByText('Trading Co.')).toBeTruthy();
    expect(view.getByTestId('pdf-preview-invoice-flag')).toBeTruthy();
    expect(view.getAllByRole('button')).toHaveLength(1);
    await fireEvent.press(view.getByTestId('example-invoice-share'));
    await waitFor(() => expect(mockShare).toHaveBeenCalledWith(expect.objectContaining({ typeId })));
  });

  it('says so when sharing fails, and lets the user try again', async () => {
    mockShare.mockRejectedValueOnce(new Error('no space'));
    const view = await renderOne('general');
    await fireEvent.press(view.getByTestId('example-invoice-share'));
    await waitFor(() => expect(JSON.stringify(useToastStore.getState())).toContain('The PDF could not be shared.'));
    await fireEvent.press(view.getByTestId('example-invoice-share'));
    await waitFor(() => expect(mockShare).toHaveBeenCalledTimes(2));
  });

  it('shows the reason instead of Share where PDFs cannot be made', async () => {
    mockUnavailableReason = 'PDFs need the phone app.';
    const view = await renderOne('general');
    expect(view.getByText('PDFs need the phone app.')).toBeTruthy();
    expect(view.queryByTestId('example-invoice-share')).toBeNull();
  });
});
