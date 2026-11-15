import React from 'react';

import { MEASUREMENT_MODE_OPTIONS, type MeasurementMode } from '@/domain/invoice/types';

import { SegmentedToggle } from './SegmentedToggle';

interface Props {
  value: MeasurementMode;
  onChange: (mode: MeasurementMode) => void;
  /** Buttons get `${testID}-calculate` / `${testID}-total`. */
  testID: string;
}

/** Calculate / Enter Total measurement switch — the same look as `PriceModeToggle`, and independent of it. */
export function MeasurementModeToggle({ value, onChange, testID }: Props) {
  return <SegmentedToggle options={MEASUREMENT_MODE_OPTIONS} value={value} onChange={onChange} testID={testID} />;
}
