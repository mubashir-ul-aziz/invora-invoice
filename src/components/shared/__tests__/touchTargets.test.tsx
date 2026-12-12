import { render } from '@testing-library/react-native';
import React from 'react';
import { StyleSheet } from 'react-native';

import { FormField } from '@/components/businessCard/FormField';
import { CustomerListRow } from '@/components/customer/CustomerListRow';
import { InvoiceLineRow } from '@/components/invoice/InvoiceLineRow';
import { ItemListRow } from '@/components/item/ItemListRow';
import { EMPTY_ITEM_INPUT, type Item } from '@/domain/item/types';
import { ICON_ACTION_SIZE, MIN_TOUCH_TARGET, spacing } from '@/theme/colors';

import { FilterChip } from '../FilterChips';

/** Resolves a Pressable's style (which may be a `({ pressed }) => …` function) to a flat object. */
function styleOf(node: { props: { style?: unknown } }): Record<string, unknown> {
  const style = node.props.style;
  return StyleSheet.flatten(typeof style === 'function' ? style({ pressed: false }) : style) ?? {};
}

function expectAtLeastTarget(node: { props: { style?: unknown; hitSlop?: unknown } }) {
  const style = styleOf(node);
  const width = (style.width ?? style.minWidth) as number | undefined;
  const height = (style.height ?? style.minHeight) as number | undefined;
  expect(height).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET);
  if (width !== undefined) {
    expect(width).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET);
  }
  // Real size, not overlapping hitSlop.
  expect(node.props.hitSlop).toBeUndefined();
}

/**
 * The stacked 20 px edit/delete icon buttons on list cards: visibly `ICON_ACTION_SIZE`, widened by `hitSlop`, and
 * the two tap areas never overlap — the slop they reach toward each other fits inside the gap between them.
 */
function expectStackedIconPair(
  top: { props: { style?: unknown; hitSlop?: { top: number; bottom: number; left: number; right: number } } },
  bottom: { props: { style?: unknown; hitSlop?: { top: number; bottom: number; left: number; right: number } } },
) {
  for (const node of [top, bottom]) {
    const style = styleOf(node);
    expect(style.width).toBe(ICON_ACTION_SIZE);
    expect(style.height).toBe(ICON_ACTION_SIZE);
    expect(node.props.hitSlop).toBeDefined();
  }
  expect(top.props.hitSlop!.bottom + bottom.props.hitSlop!.top).toBeLessThanOrEqual(spacing.sm);
}

/** Small touch targets — QA measured these at 27–32 px. */
describe('touch targets', () => {
  it('invoice line edit and delete are 20 px, stacked, with non-overlapping tap areas', async () => {
    const view = await render(
      <InvoiceLineRow
        itemName="Widget"
        quantity={1}
        unit={null}
        unitPrice={10}
        lineTotal={10}
        onEdit={jest.fn()}
        onDelete={jest.fn()}
        testID="line"
      />,
    );
    expectStackedIconPair(view.getByTestId('line-quantity'), view.getByTestId('line-delete'));
  });

  it('customer row edit and delete are 20 px, stacked, with non-overlapping tap areas', async () => {
    const view = await render(
      <CustomerListRow
        customer={{ id: 'c1', name: 'Acme', phone: null, email: null, website: null, address: null, notes: null, createdAt: '', updatedAt: '' }}
        onPress={jest.fn()}
        onEdit={jest.fn()}
        onDelete={jest.fn()}
        testID="row"
      />,
    );
    expectStackedIconPair(view.getByTestId('row-edit'), view.getByTestId('row-delete'));
  });

  it('item row edit and delete are full size', async () => {
    const item: Item = { ...EMPTY_ITEM_INPUT, id: 'i1', name: 'Pipe', createdAt: '', updatedAt: '' } as Item;
    const view = await render(<ItemListRow item={item} onPress={jest.fn()} onEdit={jest.fn()} onDelete={jest.fn()} testID="item" />);
    expectAtLeastTarget(view.getByTestId('item-edit'));
    expectAtLeastTarget(view.getByTestId('item-delete'));
  });

  it('filter chips are at least the minimum height', async () => {
    const view = await render(<FilterChip label="Overdue" count={2} active={false} onPress={jest.fn()} testID="chip" />);
    const style = styleOf(view.getByTestId('chip'));
    expect(style.minHeight).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET);
  });

  it('text inputs are at least the minimum height', async () => {
    const view = await render(<FormField label="Name" value="" onChangeText={jest.fn()} testID="field" />);
    expect(styleOf(view.getByTestId('field')).minHeight).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET);
  });
});
