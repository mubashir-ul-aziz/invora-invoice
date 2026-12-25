import { Feather } from '@expo/vector-icons';
import React from 'react';
import { View } from 'react-native';
import { PressableScale } from '@/components/shared/PressableScale';
import { Text } from '@/components/shared/ScaledText';

import { Glyph, type GlyphName } from '@/components/shared/CurrencyIcon';
import { surfaces } from '@/theme/surfaces';
import { makeStyles, useTheme } from '@/theme/theme';

interface ActionSpec {
  label: string;
  sublabel: string;
  /** Feather glyph, or `'currency'` for the current currency's symbol (see `CurrencyIcon`). */
  icon: GlyphName;
  onPress: () => void;
  testID: string;
  primary?: boolean;
}

interface Props {
  onCreateInvoice: () => void;
  onAddCustomer: () => void;
  onRecordPayment: () => void;
}

/** The Stitch design's 3-tile quick-actions row (New Invoice / Add Client / Log Pay). All three navigate using existing routes — same handlers `DashboardScreen` already wired up. */
export function DashboardQuickActions({ onCreateInvoice, onAddCustomer, onRecordPayment }: Props) {
  const { colors } = useTheme();
  const styles = useStyles();
  const actions: ActionSpec[] = [
    {
      label: 'New Invoice',
      sublabel: 'Fast draft',
      icon: 'plus',
      onPress: onCreateInvoice,
      testID: 'action-create-invoice',
      primary: true,
    },
    {
      label: 'Add Client',
      sublabel: 'Directory',
      icon: 'user-plus',
      onPress: onAddCustomer,
      testID: 'action-add-customer',
    },
    {
      label: 'Log Pay',
      sublabel: 'Record payment',
      icon: 'currency',
      onPress: onRecordPayment,
      testID: 'action-record-payment',
    },
  ];

  return (
    <View style={styles.row}>
      {actions.map((action) => (
        <PressableScale
          key={action.testID}
          accessibilityRole="button"
          accessibilityLabel={action.label}
          testID={action.testID}
          onPress={action.onPress}
          style={({ pressed }) => [styles.tile, action.primary && styles.tilePrimary, pressed && styles.pressed]}
        >
          <View style={[styles.iconBox, action.primary && styles.iconBoxPrimary]}>
            <Glyph name={action.icon} size={18} color={action.primary ? colors.primaryText : colors.primary} />
          </View>
          <Text style={[styles.label, action.primary && styles.labelPrimary]} numberOfLines={1}>
            {action.label}
          </Text>
          <Text style={[styles.sublabel, action.primary && styles.sublabelPrimary]} numberOfLines={1}>
            {action.sublabel}
          </Text>
        </PressableScale>
      ))}
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  row: { flexDirection: 'row', gap: 10 },
  tile: {
    ...surfaces.card(colors),
    flex: 1,
    paddingVertical: 12,
    paddingHorizontal: 6,
    alignItems: 'center',
  },
  tilePrimary: { backgroundColor: colors.primary, borderColor: colors.primary },
  pressed: { opacity: 0.85 },
  iconBox: {
    width: 34,
    height: 34,
    borderRadius: 9,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  iconBoxPrimary: { backgroundColor: 'rgba(255,255,255,0.18)' },
  label: { fontSize: 12, fontWeight: '700', color: colors.text },
  labelPrimary: { color: colors.primaryText },
  sublabel: { fontSize: 10, color: colors.textMuted, marginTop: 1 },
  sublabelPrimary: { color: 'rgba(255,255,255,0.8)' },
}));
