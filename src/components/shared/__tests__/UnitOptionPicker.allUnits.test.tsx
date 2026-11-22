import { fireEvent, render, waitFor } from '@testing-library/react-native';
import React from 'react';

import { InMemoryBusinessRepository } from '@/data/business/InMemoryBusinessRepository';
import { createCustomUnitsStore } from '@/state/customUnitsStore';

let mockRepository: InMemoryBusinessRepository;
let mockCustomUnitsStore: ReturnType<typeof createCustomUnitsStore>;

jest.mock('@/state/customUnitsStore', () => {
  const actual = jest.requireActual('@/state/customUnitsStore');
  return {
    ...actual,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    useCustomUnitsStore: (...args: unknown[]) => (mockCustomUnitsStore as any)(...args),
  };
});

import { UnitOptionPicker } from '../UnitOptionPicker';

const ADD = '__add_custom_unit__';

async function renderPicker(props: Partial<React.ComponentProps<typeof UnitOptionPicker>> = {}) {
  const onChange = jest.fn();
  const view = await render(
    <UnitOptionPicker label="Weight unit" kind="weight" value="kg" onChange={onChange} testID="field-weightUnit" showAllUnits {...props} />,
  );
  return { view, onChange };
}

/** Test IDs of every option row currently rendered, in on-screen order. */
function optionOrder(view: Awaited<ReturnType<typeof render>>, testID: string) {
  return view
    .queryAllByTestId(new RegExp(`^${testID}-option-`))
    .map((node) => String(node.props.testID).slice(`${testID}-option-`.length));
}

describe('UnitOptionPicker with All Units', () => {
  beforeEach(() => {
    mockRepository = new InMemoryBusinessRepository();
    mockCustomUnitsStore = createCustomUnitsStore(mockRepository);
  });

  it("shows the pricing method's own units first, All Units collapsed, and Add custom unit last", async () => {
    const { view } = await renderPicker();
    await fireEvent.press(view.getByTestId('field-weightUnit-trigger'));

    await waitFor(() => expect(view.getByTestId('field-weightUnit-all-units')).toBeTruthy());
    expect(optionOrder(view, 'field-weightUnit')).toEqual(['kg', 'g', 'lb', 'oz', ADD]);
    expect(view.queryByTestId('field-weightUnit-group-length')).toBeNull();
  });

  it('All Units expands to every other unit, grouped by pricing method, still ending with Add custom unit', async () => {
    const { view } = await renderPicker();
    await fireEvent.press(view.getByTestId('field-weightUnit-trigger'));
    await fireEvent.press(view.getByTestId('field-weightUnit-all-units'));

    await waitFor(() => expect(view.getByTestId('field-weightUnit-group-length')).toBeTruthy());
    expect(view.getByTestId('field-weightUnit-group-time')).toBeTruthy();
    expect(view.getByTestId('field-weightUnit-group-generic')).toBeTruthy();
    const order = optionOrder(view, 'field-weightUnit');
    expect(order.slice(0, 4)).toEqual(['kg', 'g', 'lb', 'oz']);
    expect(order).toEqual(expect.arrayContaining(['cm', 'ft', 'minute', 'pcs', 'box']));
    expect(order[order.length - 1]).toBe(ADD);
    expect(new Set(order).size).toBe(order.length);
  });

  it.each(['cm', 'minute', 'pcs'])('a weight line can pick "%s" from All Units, like any custom unit', async (unit) => {
    const { view, onChange } = await renderPicker();
    await fireEvent.press(view.getByTestId('field-weightUnit-trigger'));
    await fireEvent.press(view.getByTestId('field-weightUnit-all-units'));

    await waitFor(() => expect(view.getByTestId(`field-weightUnit-option-${unit}`)).toBeTruthy());
    expect(view.getByTestId(`field-weightUnit-option-${unit}`).props.accessibilityState).not.toEqual(
      expect.objectContaining({ disabled: true }),
    );
    await fireEvent.press(view.getByTestId(`field-weightUnit-option-${unit}`));
    expect(onChange).toHaveBeenCalledWith(unit);

    await view.rerender(
      <UnitOptionPicker label="Weight unit" kind="weight" value={unit} onChange={onChange} testID="field-weightUnit" showAllUnits />,
    );
    expect(view.getByTestId('field-weightUnit-trigger').props.accessibilityLabel).toBe(`Weight unit, ${unit}`);
  });

  it("selects one of the field's own units as before", async () => {
    const { view, onChange } = await renderPicker();
    await fireEvent.press(view.getByTestId('field-weightUnit-trigger'));
    await waitFor(() => expect(view.getByTestId('field-weightUnit-option-lb')).toBeTruthy());
    await fireEvent.press(view.getByTestId('field-weightUnit-option-lb'));
    expect(onChange).toHaveBeenCalledWith('lb');
  });

  it('the generic Unit field can pick any unit from All Units, and the trigger then shows it', async () => {
    const { view, onChange } = await renderPicker({ label: 'Unit', kind: 'generic', value: 'pcs', testID: 'field-unit' });
    await fireEvent.press(view.getByTestId('field-unit-trigger'));
    await fireEvent.press(view.getByTestId('field-unit-all-units'));
    await waitFor(() => expect(view.getByTestId('field-unit-option-oz')).toBeTruthy());
    await fireEvent.press(view.getByTestId('field-unit-option-oz'));
    expect(onChange).toHaveBeenCalledWith('oz');

    await view.rerender(<UnitOptionPicker label="Unit" kind="generic" value="oz" onChange={onChange} testID="field-unit" showAllUnits />);
    expect(view.getByTestId('field-unit-trigger').props.accessibilityLabel).toBe('Unit, oz');
  });

  it('opens All Units already expanded when the current value comes from it', async () => {
    const { view } = await renderPicker({ label: 'Unit', kind: 'generic', value: 'cm', testID: 'field-unit' });
    await fireEvent.press(view.getByTestId('field-unit-trigger'));
    await waitFor(() => expect(view.getByTestId('field-unit-option-cm')).toBeTruthy());
    expect(view.getByTestId('field-unit-option-cm').props.accessibilityState).toEqual(
      expect.objectContaining({ selected: true }),
    );
  });

  it('+ Add custom unit still saves the unit for this field kind and selects it', async () => {
    const { view, onChange } = await renderPicker();
    await fireEvent.press(view.getByTestId('field-weightUnit-trigger'));
    await waitFor(() => expect(view.getByTestId(`field-weightUnit-option-${ADD}`)).toBeTruthy());
    await fireEvent.press(view.getByTestId(`field-weightUnit-option-${ADD}`));

    await waitFor(() => expect(view.getByTestId('field-weightUnit-custom-input')).toBeTruthy());
    await fireEvent.changeText(view.getByTestId('field-weightUnit-custom-input'), 'stone');
    await fireEvent.press(view.getByTestId('field-weightUnit-custom-save'));

    await waitFor(() => expect(onChange).toHaveBeenCalledWith('stone'));
    expect((await mockRepository.getCustomUnits()).weight).toEqual(['stone']);
  });

  it('Area/Volume total (labelSuffix): own units are powered, and Add custom unit stays hidden as before', async () => {
    const { view } = await renderPicker({ label: 'Unit', kind: 'length', value: 'm', testID: 'field-lengthUnit', labelSuffix: '²' });
    expect(view.getByTestId('field-lengthUnit-trigger').props.accessibilityLabel).toBe('Unit, m²');
    await fireEvent.press(view.getByTestId('field-lengthUnit-trigger'));
    await waitFor(() => expect(view.getByText('ft²')).toBeTruthy());
    expect(view.queryByTestId(`field-lengthUnit-option-${ADD}`)).toBeNull();
  });
});
