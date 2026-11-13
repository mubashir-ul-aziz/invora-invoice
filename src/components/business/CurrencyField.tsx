import React, { useMemo } from 'react';

import { currencyOptionLabel, isSupportedCurrencyCode, SUPPORTED_CURRENCIES } from '@/domain/business/currencies';

import { DropdownPicker } from './DropdownPicker';

interface Props {
  label: string;
  value: string;
  onChange: (code: string) => void;
  error?: string;
  testID?: string;
}

/**
 * Searchable currency picker over `SUPPORTED_CURRENCIES` — replaces the old
 * free-text, 3-character field that truncated "POUNDS" to "POU" (BUG-08).
 * A stored value that isn't a recognised code is still shown (flagged)
 * rather than silently replaced, and validation asks the user to pick a
 * valid one before saving; invoices keep their own frozen currency.
 */
export function CurrencyField({ label, value, onChange, error, testID }: Props) {
  const options = useMemo(() => {
    const supported = SUPPORTED_CURRENCIES.map((currency) => ({
      value: currency.code,
      label: currencyOptionLabel(currency.code),
    }));
    return value && !isSupportedCurrencyCode(value) ? [{ value, label: currencyOptionLabel(value) }, ...supported] : supported;
  }, [value]);

  return (
    <DropdownPicker
      label={label}
      options={options}
      value={value}
      onChange={onChange}
      error={error}
      searchPlaceholder="Search currency or code"
      testID={testID}
    />
  );
}
