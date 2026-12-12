import { Feather } from '@expo/vector-icons';
import React from 'react';
import { Pressable, View } from 'react-native';
import { Text } from '@/components/shared/ScaledText';

import { THEME_PREFERENCE_OPTIONS, type ThemePreference } from '@/domain/theme/types';
import { useThemeStore } from '@/state/themeStore';
import { toast } from '@/state/toastStore';
import { makeStyles, useTheme } from '@/theme/theme';

const ICONS: Record<ThemePreference, keyof typeof Feather.glyphMap> = {
  system: 'smartphone',
  light: 'sun',
  dark: 'moon',
};

/** Settings → Appearance: Light / Dark / System default, applied instantly and saved on this device. */
export function ThemePreferencePicker() {
  const { colors } = useTheme();
  const styles = useStyles();
  const preference = useThemeStore((state) => state.preference);
  const setPreference = useThemeStore((state) => state.setPreference);

  const choose = (value: ThemePreference) => {
    setPreference(value).catch(() => {
      toast.error({ title: 'Could not save', message: 'Your theme choice could not be saved. Please try again.' });
    });
  };

  return (
    <View style={styles.card} accessibilityRole="radiogroup" testID="theme-preference-picker">
      {THEME_PREFERENCE_OPTIONS.map((option, index) => {
        const selected = option.value === preference;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="radio"
            accessibilityState={{ checked: selected }}
            accessibilityLabel={option.label}
            onPress={() => choose(option.value)}
            testID={`theme-option-${option.value}`}
            style={({ pressed }) => [styles.row, index > 0 && styles.divider, pressed && styles.pressed]}
          >
            <View style={styles.icon}>
              <Feather name={ICONS[option.value]} size={19} color={colors.primary} />
            </View>
            <View style={styles.text}>
              <Text style={styles.label}>{option.label}</Text>
              <Text style={styles.description}>{option.description}</Text>
            </View>
            <Feather
              name={selected ? 'check-circle' : 'circle'}
              size={22}
              color={selected ? colors.primary : colors.textFaint}
            />
          </Pressable>
        );
      })}
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  card: {
    backgroundColor: colors.surface,
    borderRadius: 12,
    shadowColor: '#000',
    shadowOpacity: 0.04,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14, paddingHorizontal: 16, minHeight: 60 },
  divider: { borderTopWidth: 1, borderTopColor: colors.border },
  pressed: { opacity: 0.7 },
  icon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: { flex: 1, gap: 2, minWidth: 0 },
  label: { fontSize: 15, fontWeight: '600', color: colors.text },
  description: { fontSize: 12, color: colors.textMuted },
}));
