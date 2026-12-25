import { Feather } from '@expo/vector-icons';
import React from 'react';
import { View } from 'react-native';
import { Text } from '@/components/shared/ScaledText';

import { ActionButton } from '@/components/businessCard/ActionButton';
import { SteadyHeightView } from '@/components/shared/SteadyHeightView';
import { surfaces } from '@/theme/surfaces';
import { makeStyles, useTheme } from '@/theme/theme';

interface Props {
  icon: keyof typeof Feather.glyphMap;
  title: string;
  message: string;
  /** Omit to render the card without a button (e.g. picker modes). */
  actionLabel?: string;
  actionIcon?: keyof typeof Feather.glyphMap;
  onAction?: () => void;
  /** `primary` for the screen's one create action; `secondary` for recovery actions like "Clear search". */
  actionVariant?: 'primary' | 'secondary';
  /** A quieter second choice under the main button. */
  secondaryActionLabel?: string;
  onSecondaryAction?: () => void;
  testID?: string;
  actionTestID?: string;
  secondaryActionTestID?: string;
}

/**
 * The shared list empty state: a centered white card with an icon, a short
 * message, at most one main button and an optional outlined button under it. Used for both "no records yet" and "no
 * search/filter matches", so every list screen's empty state looks the same.
 */
export function EmptyStateCard({
  icon,
  title,
  message,
  actionLabel,
  actionIcon,
  onAction,
  actionVariant = 'primary',
  secondaryActionLabel,
  onSecondaryAction,
  testID,
  actionTestID,
  secondaryActionTestID,
}: Props) {
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <SteadyHeightView style={styles.centered} testID={testID}>
      <View style={styles.card}>
        <View style={styles.iconCircle}>
          <Feather name={icon} size={24} color={colors.primary} />
        </View>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.message}>{message}</Text>
        {!!actionLabel && !!onAction && (
          <View style={styles.action}>
            <ActionButton
              label={actionLabel}
              icon={actionIcon}
              variant={actionVariant}
              onPress={onAction}
              testID={actionTestID}
            />
          </View>
        )}
        {!!secondaryActionLabel && !!onSecondaryAction && (
          <View style={styles.action}>
            <ActionButton label={secondaryActionLabel} variant="outline" onPress={onSecondaryAction} testID={secondaryActionTestID} />
          </View>
        )}
      </View>
    </SteadyHeightView>
  );
}

const useStyles = makeStyles((colors) => ({
  centered: { alignItems: 'center', justifyContent: 'center', padding: 16 },
  card: {
    ...surfaces.card(colors),
    width: '100%',
    padding: 20,
    alignItems: 'center',
    gap: 6,
  },
  iconCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  title: { fontSize: 16, fontWeight: '700', color: colors.text, textAlign: 'center' },
  message: { fontSize: 13, color: colors.textMuted, textAlign: 'center', maxWidth: 270 },
  action: { alignSelf: 'stretch', marginTop: 10 },
}));
