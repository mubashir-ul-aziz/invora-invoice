import { Feather } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import React from 'react';
import { Image, View } from 'react-native';
import { PressableScale } from '@/components/shared/PressableScale';
import { Text } from '@/components/shared/ScaledText';
import QRCode from 'react-native-qrcode-svg';

import { buildBusinessCardVCard } from '@/domain/businessCard/qrPayload';
import { shareBusinessCard } from '@/lib/shareBusinessCard';
import type { RootStackParamList } from '@/navigation/types';
import { useBusinessCardStore } from '@/state/businessCardStore';
import { surfaces } from '@/theme/surfaces';
import { makeStyles, useTheme } from '@/theme/theme';

type Props = NativeStackScreenProps<RootStackParamList, 'QRCode'>;

/**
 * Renders the QR code entirely on-device (react-native-qrcode-svg draws it
 * as local SVG — no network call, no server). The encoded value is the
 * card as a vCard (M-24), so any phone camera can save the contact without Metriqo installed. "Share card"
 * sends the same text plus a .vcf file as the Share Card screen (`lib/shareBusinessCard`).
 */
export function QRCodeScreen({}: Props) {
  const { colors } = useTheme();
  const styles = useStyles();
  const { card } = useBusinessCardStore();

  if (!card) {
    return (
      <View style={styles.centered} testID="qr-empty">
        <Text style={styles.emptyText}>Set up your business card first to generate a QR code.</Text>
      </View>
    );
  }

  const onShare = async () => {
    try {
      await shareBusinessCard(card);
    } catch {
      // The user cancelling the share sheet also lands here on some platforms — no-op.
    }
  };

  return (
    <View style={styles.screen} testID="qr-screen">
      <View style={styles.identityRow}>
        {card.logoUri ? (
          <Image source={{ uri: card.logoUri }} style={styles.logo} />
        ) : (
          <View style={styles.logoPlaceholder}>
            <Text style={styles.logoPlaceholderText}>{card.businessName.slice(0, 1).toUpperCase()}</Text>
          </View>
        )}
        <Text style={styles.businessName}>{card.businessName}</Text>
        <Text style={styles.subtitle}>Scan to save the contact</Text>
      </View>

      <View style={styles.qrWrapper} testID="qr-wrapper">
        {/* A vCard, so any phone camera can save the contact (M-24) — the old metriqo:// link opened nothing. */}
        <QRCode value={buildBusinessCardVCard(card)} size={220} backgroundColor={colors.surface} />
      </View>

      <View style={styles.hintRow}>
        <Feather name="crosshair" size={16} color={colors.primary} />
        <Text style={styles.hint}>
          Anyone can scan this code with their phone camera to save your contact details.
        </Text>
      </View>

      <View style={styles.actions}>
        <ActionRow label="Share card" icon="share-2" primary onPress={onShare} testID="qr-action-share" />
      </View>
    </View>
  );
}

function ActionRow({
  label,
  icon,
  onPress,
  testID,
  primary,
}: {
  label: string;
  icon: keyof typeof Feather.glyphMap;
  onPress: () => void;
  testID?: string;
  primary?: boolean;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={label}
      testID={testID}
      onPress={onPress}
      style={({ pressed }) => [
        styles.actionButton,
        primary && styles.actionButtonPrimary,
        pressed && styles.pressed,
      ]}
    >
      <Feather name={icon} size={18} color={primary ? colors.primaryText : colors.text} />
      <Text style={[styles.actionButtonText, primary && styles.actionButtonTextPrimary]}>{label}</Text>
    </PressableScale>
  );
}

const useStyles = makeStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background, alignItems: 'center', padding: 24, gap: 12 },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  emptyText: { color: colors.textMuted, textAlign: 'center' },
  pressed: { opacity: 0.75 },

  identityRow: { alignItems: 'center', gap: 3, marginBottom: 4 },
  logo: { width: 48, height: 48, borderRadius: 12, backgroundColor: colors.surface },
  logoPlaceholder: { width: 48, height: 48, borderRadius: 12, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  logoPlaceholderText: { color: colors.primaryText, fontSize: 18, fontWeight: '700' },
  businessName: { fontSize: 16, fontWeight: '700', color: colors.text, marginTop: 6 },
  subtitle: { fontSize: 12, color: colors.textMuted },

  qrWrapper: {
    ...surfaces.card(colors),
    padding: 20,
  },
  hintRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, maxWidth: 320, marginTop: 4 },
  hint: { fontSize: 12, color: colors.textMuted, flexShrink: 1, textAlign: 'left' },

  actions: { width: '100%', maxWidth: 340, gap: 10, marginTop: 8 },
  actionButton: {
    ...surfaces.flat(colors),
    height: 48,
    borderRadius: 12,
    backgroundColor: colors.surface,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  actionButtonPrimary: { backgroundColor: colors.primary, borderColor: colors.primary },
  actionButtonText: { fontSize: 13, fontWeight: '600', color: colors.text },
  actionButtonTextPrimary: { color: colors.primaryText },
}));
