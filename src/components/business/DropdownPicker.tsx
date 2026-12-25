import { Feather } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import { FlatList, Modal, Pressable, View } from 'react-native';
import { Text, TextInput } from '@/components/shared/ScaledText';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';

import { accessibleFieldName, hiddenFromScreenReader } from '@/components/businessCard/FormField';
import { surfaces } from '@/theme/surfaces';
import { makeStyles, useTheme } from '@/theme/theme';

interface Option<T> {
  value: T;
  label: string;
}

interface Props<T> {
  label: string;
  options: Option<T>[];
  value: T;
  onChange: (value: T) => void;
  testID?: string;
  /** When set, the list gets a search box (with this placeholder) that filters options by label — for long lists such as currencies. */
  searchPlaceholder?: string;
  /** Validation message shown under the field. */
  error?: string;
}

/**
 * A single-select dropdown: a tappable field showing the current value, which
 * opens a modal list of options to pick from — as opposed to `OptionPicker`'s
 * row of always-visible chip buttons. Used where a field reads as a form
 * select rather than a set of quick toggles (e.g. Pricing Method).
 */
export function DropdownPicker<T extends string | number | null>({
  label,
  options,
  value,
  onChange,
  testID,
  searchPlaceholder,
  error,
}: Props<T>) {
  const { colors } = useTheme();
  const styles = useStyles();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const selectedOption = options.find((option) => option.value === value);
  const visibleOptions = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return needle ? options.filter((option) => option.label.toLowerCase().includes(needle)) : options;
  }, [options, query]);

  const close = () => {
    setOpen(false);
    setQuery('');
  };

  const handleSelect = (option: Option<T>) => {
    onChange(option.value);
    close();
  };

  return (
    <View style={styles.container} testID={testID}>
      <Text style={styles.label} {...hiddenFromScreenReader}>
        {label}
      </Text>
      <Pressable
        accessibilityRole="button"
        // The label overrides the children for screen readers, so the selected option has to be part of it (BUG-09).
        accessibilityLabel={`${accessibleFieldName(label)}, ${selectedOption?.label ?? 'none selected'}`}
        accessibilityHint={error}
        testID={testID ? `${testID}-trigger` : undefined}
        onPress={() => setOpen(true)}
        style={({ pressed }) => [styles.trigger, !!error && styles.triggerError, pressed && styles.triggerPressed]}
      >
        <Text style={styles.triggerLabel}>{selectedOption?.label ?? ''}</Text>
        <Feather name="chevron-down" size={18} color={colors.textMuted} />
      </Pressable>
      {!!error && (
        <Text style={styles.error} testID={testID ? `${testID}-error` : undefined} accessibilityLiveRegion="polite">
          {error}
        </Text>
      )}

      <Modal transparent animationType="fade" visible={open} onRequestClose={close}>
        {/* Shrinks above the keyboard so the centered sheet (and its search input) stays in view. */}
        <KeyboardAvoidingView behavior="padding" style={styles.keyboardArea}>
          <Pressable
            style={styles.backdrop}
            onPress={close}
            testID={testID ? `${testID}-backdrop` : undefined}
          >
            {/* Swallow taps inside the sheet so they don't fall through to the backdrop's dismiss handler. */}
            <Pressable style={styles.sheet} onPress={() => undefined}>
              <Text style={styles.sheetTitle}>{label}</Text>
              {searchPlaceholder !== undefined && (
                <TextInput
                  value={query}
                  onChangeText={setQuery}
                  placeholder={searchPlaceholder}
                  placeholderTextColor={colors.placeholderText}
                  autoCorrect={false}
                  accessibilityLabel={searchPlaceholder}
                  style={styles.search}
                  testID={testID ? `${testID}-search` : undefined}
                />
              )}
              <FlatList
                data={visibleOptions}
                keyboardShouldPersistTaps="handled"
                ListEmptyComponent={<Text style={styles.empty}>No matches</Text>}
                keyExtractor={(option) => String(option.value)}
                renderItem={({ item: option }) => {
                  const selected = option.value === value;
                  return (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={option.label}
                      accessibilityState={{ selected }}
                      testID={testID ? `${testID}-option-${String(option.value)}` : undefined}
                      onPress={() => handleSelect(option)}
                      style={({ pressed }) => [
                        styles.option,
                        selected && styles.optionSelected,
                        pressed && !selected && styles.optionPressed,
                      ]}
                    >
                      <Text style={[styles.optionLabel, selected && styles.optionLabelSelected]}>
                        {option.label}
                      </Text>
                      {selected && <Feather name="check" size={18} color={colors.primary} />}
                    </Pressable>
                  );
                }}
              />
            </Pressable>
          </Pressable>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  container: { gap: 8 },
  label: { fontSize: 13, fontWeight: '600', color: colors.text },
  trigger: {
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
  triggerPressed: { opacity: 0.75 },
  triggerError: { borderColor: colors.danger },
  error: { fontSize: 12, color: colors.danger },
  search: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    color: colors.text,
    marginBottom: 8,
  },
  empty: { fontSize: 14, color: colors.textMuted, padding: 10 },
  triggerLabel: { fontSize: 15, color: colors.text },

  keyboardArea: { flex: 1 },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.4)',
    justifyContent: 'center',
    padding: 24,
  },
  sheet: {
    ...surfaces.modal(colors),
    padding: 16,
    gap: 4,
    maxHeight: '70%',
  },
  sheetTitle: { fontSize: 15, fontWeight: '700', color: colors.text, marginBottom: 8 },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    paddingHorizontal: 10,
    borderRadius: 10,
  },
  optionPressed: { backgroundColor: colors.background },
  optionSelected: { backgroundColor: colors.background },
  optionLabel: { fontSize: 15, color: colors.text },
  optionLabelSelected: { fontWeight: '700', color: colors.primary },
}));
