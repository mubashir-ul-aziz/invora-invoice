import React from 'react';
import { View } from 'react-native';
import { Text } from '@/components/shared/ScaledText';

import { makeStyles } from '@/theme/theme';

interface Props {
  label: string;
  testID?: string;
}

/**
 * Centered "Today" / "Yesterday" / date pill, rendered between groups of
 * rows on the Customer List and Invoice List screens — the same visual
 * pattern WhatsApp uses to separate a chat's messages by day. See
 * `domain/shared/dateSections.ts` for how the label and grouping are
 * computed.
 */
export function DateSectionHeader({ label, testID }: Props) {
  const styles = useStyles();
  return (
    <View style={styles.wrapper} testID={testID}>
      <View style={styles.pill}>
        <Text style={styles.label}>{label}</Text>
      </View>
    </View>
  );
}

/**
 * Gap between a section's last row and the next date pill.
 */
export function DateSectionFooter() {
  const styles = useStyles();
  return <View style={styles.footer} />;
}

const useStyles = makeStyles((colors) => ({
  // No background: while stuck, only the (opaque) pill floats over the rows, not a full-width band.
  wrapper: { alignItems: 'center', paddingTop: 4, paddingBottom: 8 },
  footer: { height: 8 },
  pill: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    paddingVertical: 5,
    paddingHorizontal: 14,
  },
  label: { fontSize: 12, fontWeight: '600', color: colors.textMuted },
}));
