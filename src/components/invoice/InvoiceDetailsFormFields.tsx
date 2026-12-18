import React from 'react';
import { Controller, useWatch, type Control } from 'react-hook-form';

import { FormField } from '@/components/businessCard/FormField';
import { DateField, parseIsoDateLocal } from '@/components/shared/DateField';
import { DictatableFormField } from '@/components/shared/dictation/DictatableFormField';
import type { InvoiceDetailsFormOutput, InvoiceDetailsFormValues } from '@/domain/invoice/validation';

type InvoiceDetailsFormControl = Control<InvoiceDetailsFormValues, unknown, InvoiceDetailsFormOutput>;

interface Props {
  control: InvoiceDetailsFormControl;
  errors: Record<string, { message?: string } | undefined>;
  /**
   * Which subset to render — `'all'` (default) for screens that show every
   * field together; `'dates'`/`'notes'` let a caller (Invoice Review's
   * restyle) split issue/due date into one card and notes/terms into a
   * separate collapsible section without duplicating any `Controller`.
   */
  section?: 'all' | 'dates' | 'notes';
}

/** Issue date / due date / notes / terms — the Invoice Review step's own fields, shared by create/edit/duplicate. */
export function InvoiceDetailsFormFields({ control, errors, section = 'all' }: Props) {
  const showDates = section === 'all' || section === 'dates';
  const showNotes = section === 'all' || section === 'notes';
  // The due date can't be before the invoice date (M-17) — not "today", so a back-dated invoice can still get its
  // real due date. The schema enforces the same rule.
  const issueDate = useWatch({ control, name: 'issueDate' });
  const dueDateMinimum = typeof issueDate === 'string' ? parseIsoDateLocal(issueDate) : null;
  return (
    <>
      {showDates && (
        <>
          <Controller
            control={control}
            name="issueDate"
            render={({ field: { value, onChange, onBlur } }) => (
              <DateField
                label="Invoice date *"
                value={typeof value === 'string' ? value : ''}
                onChange={onChange}
                onBlur={onBlur}
                error={errors.issueDate?.message}
                maximumDate={null}
                testID="field-issueDate"
              />
            )}
          />
          <Controller
            control={control}
            name="dueDate"
            render={({ field: { value, onChange, onBlur } }) => (
              <DateField
                label="Due date"
                value={typeof value === 'string' ? value : ''}
                onChange={onChange}
                onBlur={onBlur}
                error={errors.dueDate?.message}
                maximumDate={null}
                minimumDate={dueDateMinimum}
                clearable
                testID="field-dueDate"
              />
            )}
          />
        </>
      )}
      {showNotes && (
        <>
          <Field name="notes" label="Notes" control={control} errors={errors} multiline dictation />
          <Field name="terms" label="Terms" control={control} errors={errors} multiline dictation />
        </>
      )}
    </>
  );
}

function Field({
  name,
  label,
  control,
  errors,
  dictation = false,
  ...inputProps
}: {
  name: keyof InvoiceDetailsFormValues;
  label: string;
  control: InvoiceDetailsFormControl;
  errors: Record<string, { message?: string } | undefined>;
  /** Show a mic beside the label that appends dictated text through the same `onChange`. */
  dictation?: boolean;
} & React.ComponentProps<typeof FormField>) {
  return (
    <Controller
      control={control}
      name={name}
      render={({ field: { value, onChange, onBlur } }) => {
        const fieldProps = {
          ...inputProps,
          label,
          value: value ?? '',
          onChangeText: onChange,
          onBlur,
          error: errors[name]?.message,
          testID: `field-${name}`,
        };
        return dictation ? <DictatableFormField {...fieldProps} /> : <FormField {...fieldProps} />;
      }}
    />
  );
}
