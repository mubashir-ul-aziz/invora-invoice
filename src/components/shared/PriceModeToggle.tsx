import React from 'react';

import { PRICE_MODE_OPTIONS, type PriceMode } from '@/domain/invoice/types';

import { SegmentedToggle } from './SegmentedToggle';

interface Props {
  value: PriceMode;
  onChange: (mode: PriceMode) => void;
  /** Buttons get `${testID}-unit` / `${testID}-total`. */
  testID: string;
}

/** Unit Price / Total Item Price switch, shared by the Item form and the invoice line editor so the two can never look or behave differently. */
export function PriceModeToggle({ value, onChange, testID }: Props) {
  return <SegmentedToggle options={PRICE_MODE_OPTIONS} value={value} onChange={onChange} testID={testID} />;
}
