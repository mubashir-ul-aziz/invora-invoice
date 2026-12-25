import { fireEvent, render, waitFor } from '@testing-library/react-native';
import React from 'react';

import { InMemoryBusinessRepository } from '@/data/business/InMemoryBusinessRepository';
import { createCustomUnitsStore } from '@/state/customUnitsStore';
import { toast } from '@/state/toastStore';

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

async function addCustomUnit(view: Awaited<ReturnType<typeof render>>, testID: string, name: string) {
  await fireEvent.press(view.getByTestId(`${testID}-trigger`));
  await waitFor(() => expect(view.getByTestId(`${testID}-option-${ADD}`)).toBeTruthy());
  await fireEvent.press(view.getByTestId(`${testID}-option-${ADD}`));
  // Opens once the unit list has finished closing.
  await fireEvent.changeText(await view.findByTestId(`${testID}-custom-input`), name);
  await fireEvent.press(view.getByTestId(`${testID}-custom-save`));
}

/** QA BUG-08 (U-04 / U-05): a custom unit that already exists selects the existing one, with feedback. */
describe('UnitOptionPicker duplicate custom unit', () => {
  beforeEach(() => {
    mockRepository = new InMemoryBusinessRepository();
    mockCustomUnitsStore = createCustomUnitsStore(mockRepository);
  });

  it('"KG" on a weight line selects the built-in "kg" and says it already exists (U-05)', async () => {
    const toastSpy = jest.spyOn(toast, 'show');
    const onChange = jest.fn();
    const view = await render(
      <UnitOptionPicker label="Weight unit" kind="weight" value="" onChange={onChange} testID="field-weightUnit" showAllUnits />,
    );

    await addCustomUnit(view, 'field-weightUnit', 'KG');

    await waitFor(() => expect(onChange).toHaveBeenCalledWith('kg'));
    expect(onChange).not.toHaveBeenCalledWith('KG');
    expect(toastSpy).toHaveBeenCalledWith('info', expect.objectContaining({ title: 'Unit already exists' }));
    expect((await mockRepository.getCustomUnits()).weight).toEqual([]);
    toastSpy.mockRestore();
  });

  it('"ROLL" after "roll" was added selects "roll" and stores nothing new (U-04)', async () => {
    await mockRepository.addCustomUnit('generic', 'roll');
    const onChange = jest.fn();
    const view = await render(
      <UnitOptionPicker label="Unit" kind="generic" value="" onChange={onChange} testID="field-unit" showAllUnits />,
    );

    await addCustomUnit(view, 'field-unit', 'ROLL');

    await waitFor(() => expect(onChange).toHaveBeenCalledWith('roll'));
    expect((await mockRepository.getCustomUnits()).generic).toEqual(['roll']);
  });

  it('a genuinely new unit is still added and selected as typed', async () => {
    const onChange = jest.fn();
    const view = await render(
      <UnitOptionPicker label="Unit" kind="generic" value="" onChange={onChange} testID="field-unit" showAllUnits />,
    );

    await addCustomUnit(view, 'field-unit', 'Pallet');

    await waitFor(() => expect(onChange).toHaveBeenCalledWith('Pallet'));
    expect((await mockRepository.getCustomUnits()).generic).toEqual(['Pallet']);
  });
});
