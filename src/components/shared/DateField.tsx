import { Feather } from '@expo/vector-icons';
import DateTimePicker from '@react-native-community/datetimepicker';
import React, { useState } from 'react';
import { Modal, Platform, Pressable, View } from 'react-native';
import { Text } from '@/components/shared/ScaledText';

import { accessibleFieldName, hiddenFromScreenReader } from '@/components/businessCard/FormField';
import { makeStyles, useTheme } from '@/theme/theme';
import { formatDisplayDate } from '@/domain/shared/dateDisplay';
import { parseLocalIsoDate, toLocalIsoDate } from '@/domain/shared/localDate';

interface Props {
  label: string;
  /** `YYYY-MM-DD`, or `''` when nothing is selected yet. */
  value: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  error?: string;
  placeholder?: string;
  testID?: string;
  /**
   * Latest selectable day, inclusive. Defaults to today, so the calendar
   * can't select an upcoming date — pass `null` to lift that (e.g. an
   * invoice due date, which is allowed to be in the future).
   */
  maximumDate?: Date | null;
  /**
   * Earliest selectable day, inclusive. Defaults to `null` (no lower bound)
   * — e.g. an invoice due date passes its invoice date (M-17).
   */
  minimumDate?: Date | null;
  /** Shows a "Clear" control while a date is set, which sets the value back to `''` (e.g. an optional due date — M-17). */
  clearable?: boolean;
}

/** Exported so callers can turn a stored ISO date into a `minimumDate`/`maximumDate` prop. */
export const parseIsoDateLocal = parseLocalIsoDate;

/** The shared unambiguous date display — empty for a value that isn't a calendar date. */
function formatFieldDate(value: string): string {
  return parseIsoDateLocal(value) ? formatDisplayDate(value) : '';
}

/**
 * Tap-to-open native calendar date field. Used for Payment date (see
 * `PaymentFormFields`) in place of a free-typed `YYYY-MM-DD` text field —
 * tapping it opens the device's real calendar UI, and `maximumDate`
 * (today, by default) grays out/blocks any day after it so an upcoming date
 * can't be picked.
 */
export function DateField({
  label,
  value,
  onChange,
  onBlur,
  error,
  placeholder = 'Select a date',
  testID,
  maximumDate = new Date(),
  minimumDate = null,
  clearable = false,
}: Props) {
  const { colors } = useTheme();
  const styles = useStyles();
  const [open, setOpen] = useState(false);

  const close = () => {
    setOpen(false);
    onBlur?.();
  };

  const selectedDate = parseIsoDateLocal(value) ?? new Date();

  return (
    <View style={styles.container}>
      <Text style={styles.label} {...hiddenFromScreenReader}>
        {label}
      </Text>
      {Platform.OS === 'web' ? (
        // The native picker doesn't run on web (M-18): the browser's own date input gives a real calendar, with the
        // same min/max bounds. Its value is already `YYYY-MM-DD`, or '' when cleared.
        React.createElement('input', {
          type: 'date',
          value,
          min: minimumDate ? toLocalIsoDate(minimumDate) : undefined,
          max: maximumDate ? toLocalIsoDate(maximumDate) : undefined,
          onChange: (event: { target: { value: string } }) => onChange(event.target.value),
          onBlur: () => onBlur?.(),
          'aria-label': accessibleFieldName(label),
          'aria-invalid': error ? true : undefined,
          'data-testid': testID,
          style: {
            fontSize: 15,
            padding: '10px 12px',
            borderRadius: 12,
            border: `1px solid ${error ? colors.danger : colors.border}`,
            backgroundColor: colors.surface,
            color: colors.text,
            fontFamily: 'inherit',
          },
        })
      ) : (
        <Pressable
          accessibilityRole="button"
          // The label overrides the children for screen readers, so the chosen date has to be part of it (BUG-09).
          accessibilityLabel={`${accessibleFieldName(label)}, ${value ? formatFieldDate(value) : 'not set'}`}
          accessibilityHint={error}
          testID={testID}
          onPress={() => setOpen(true)}
          style={[styles.input, !!error && styles.inputError]}
        >
          <Text style={[styles.value, !value && styles.placeholder]}>
            {value ? formatFieldDate(value) : placeholder}
          </Text>
          <Feather name="calendar" size={18} color={colors.textMuted} />
        </Pressable>
      )}
      {clearable && !!value && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Clear ${accessibleFieldName(label).replace(/, required$/, '')}`}
          testID={testID ? `${testID}-clear` : undefined}
          onPress={() => {
            onChange('');
            onBlur?.();
          }}
          hitSlop={8}
          style={styles.clearButton}
        >
          <Text style={styles.clearText}>Clear</Text>
        </Pressable>
      )}
      {!!error && (
        <Text style={styles.error} testID={testID ? `${testID}-error` : undefined} accessibilityLiveRegion="polite">
          {error}
        </Text>
      )}

      {open && Platform.OS === 'android' && (
        <DateTimePicker
          value={selectedDate}
          mode="date"
          maximumDate={maximumDate ?? undefined}
          minimumDate={minimumDate ?? undefined}
          onValueChange={(_event, date) => {
            setOpen(false);
            onBlur?.();
            if (date) {
              onChange(toLocalIsoDate(date));
            }
          }}
          onDismiss={close}
        />
      )}

      {open && Platform.OS !== 'android' && Platform.OS !== 'web' && (
        <Modal transparent animationType="fade" visible={open} onRequestClose={close}>
          <Pressable style={styles.backdrop} onPress={close} testID={testID ? `${testID}-backdrop` : undefined}>
            {/* Swallow taps inside the sheet so they don't fall through to the backdrop's dismiss handler. */}
            <Pressable style={styles.sheet} onPress={() => undefined}>
              <DateTimePicker
                value={selectedDate}
                mode="date"
                display="inline"
                maximumDate={maximumDate ?? undefined}
                minimumDate={minimumDate ?? undefined}
                onValueChange={(_event, date) => onChange(toLocalIsoDate(date))}
              />
              <Pressable
                accessibilityRole="button"
                style={styles.doneButton}
                onPress={close}
                testID={testID ? `${testID}-done` : undefined}
              >
                <Text style={styles.doneButtonText}>Done</Text>
              </Pressable>
            </Pressable>
          </Pressable>
        </Modal>
      )}
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  container: { gap: 6 },
  label: { fontSize: 13, fontWeight: '600', color: colors.text },
  input: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: colors.surface,
  },
  inputError: { borderColor: colors.danger },
  value: { fontSize: 15, color: colors.text },
  placeholder: { color: colors.placeholderText },
  error: { fontSize: 12, color: colors.danger },
  clearButton: { alignSelf: 'flex-start', paddingVertical: 2 },
  clearText: { fontSize: 13, fontWeight: '600', color: colors.primary },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.4)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingBottom: 8,
  },
  doneButton: { alignItems: 'center', paddingVertical: 14 },
  doneButtonText: { fontSize: 15, fontWeight: '700', color: colors.primary },
}));
