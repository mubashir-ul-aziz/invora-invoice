import React from 'react';
import { View } from 'react-native';

import { accessibleFieldName, FormField, hiddenFromScreenReader } from '@/components/businessCard/FormField';
import { Text } from '@/components/shared/ScaledText';
import { makeStyles } from '@/theme/theme';

import { DictationButton } from './DictationButton';

type FormFieldProps = React.ComponentProps<typeof FormField>;

interface Props extends Omit<FormFieldProps, 'value' | 'onChangeText'> {
  value: string;
  onChangeText: (text: string) => void;
  /** Optional content shown before the mic in the label row (e.g. a character counter). */
  labelAccessory?: React.ReactNode;
}

/**
 * A `FormField` with a mic button beside its label. Dictated text is appended
 * through the same `onChangeText` the keyboard uses, so validation and form
 * mapping see no difference. The visible label is drawn here, so the input
 * gets its spoken name through `accessibilityLabel`. `maxLength` caps both
 * typing and dictation. Use it inside a react-hook-form `Controller` render,
 * or with plain state.
 */
export function DictatableFormField({ label, labelAccessory, accessibilityLabel, value, onChangeText, maxLength, editable, testID, ...inputProps }: Props) {
  const styles = useStyles();
  const spokenName = accessibilityLabel ?? accessibleFieldName(label);
  return (
    <View style={styles.fieldGroup}>
      <View style={styles.labelRow}>
        <Text style={styles.label} {...hiddenFromScreenReader}>
          {label}
        </Text>
        <View style={styles.labelRight}>
          {labelAccessory}
          <DictationButton
            value={value}
            onChange={onChangeText}
            maxLength={maxLength}
            disabled={editable === false}
            testID={testID ? `${testID}-dictate` : undefined}
            accessibilityLabel={`Dictate ${spokenName}`}
          />
        </View>
      </View>
      <FormField
        {...inputProps}
        label=""
        accessibilityLabel={spokenName}
        value={value}
        onChangeText={onChangeText}
        maxLength={maxLength}
        editable={editable}
        testID={testID}
      />
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  fieldGroup: { gap: 6 },
  labelRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  labelRight: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  label: { flexShrink: 1, fontSize: 13, fontWeight: '600', color: colors.text },
}));
