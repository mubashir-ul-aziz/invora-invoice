import { Feather } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import React from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Text } from '@/components/shared/ScaledText';

import { ActionButton } from '@/components/businessCard/ActionButton';
import { CardPreview } from '@/components/businessCard/CardPreview';
import { buildShareMessage } from '@/domain/businessCard/shareText';
import { openEmail, openSms, shareViaWhatsApp } from '@/lib/linking';
import { shareBusinessCard } from '@/lib/shareBusinessCard';
import type { RootStackParamList } from '@/navigation/types';
import { useBusinessCardStore } from '@/state/businessCardStore';
import { makeStyles, useTheme } from '@/theme/theme';

type Props = NativeStackScreenProps<RootStackParamList, 'ShareCard'>;

/**
 * Uses the native share sheet — works with or without internet; no backend involved.
 *
 * Restyled to match the Stitch "Share Card" design's Quick Share grid. The
 * old "Direct Link" (`metriqo://card/{slug}`) is gone: it opened nothing on
 * the receiver's phone (M-24). "Share business card" sends the text plus a
 * .vcf contact file (`lib/shareBusinessCard`). WhatsApp/Email/SMS quick-share icons are real: each opens
 * the OS's own compose UI pre-filled with the same text (`buildShareMessage`), via `shareViaWhatsApp`/
 * `openEmail`/`openSms` in `lib/linking` (the last two new, minimal
 * additions mirroring the existing `openWhatsApp`/`openGoogleMaps`
 * pattern — no new dependency, just more `Linking` URL schemes). Stitch's "Verified"
 * badge is dropped (no verification concept exists for a business card).
 */
export function ShareCardScreen({ navigation }: Props) {
  const styles = useStyles();
  const { card } = useBusinessCardStore();

  const onShare = async () => {
    if (!card) return;
    try {
      // Text plus a .vcf contact file (M-24).
      await shareBusinessCard(card);
    } catch {
      // The user cancelling the share sheet also lands here on some platforms — no-op.
    }
  };

  if (!card) {
    return (
      <View style={styles.centered} testID="share-empty">
        <Text style={styles.emptyText}>Set up your business card first to share it.</Text>
      </View>
    );
  }

  const message = buildShareMessage(card);

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} testID="share-card-screen">
      <CardPreview card={card} />

      <Text style={styles.sectionHeader}>Quick Share</Text>
      <View style={styles.quickShareRow}>
        <QuickShareButton
          icon="message-circle"
          label="WhatsApp"
          onPress={() => shareViaWhatsApp(message)}
          testID="quick-share-whatsapp"
        />
        <QuickShareButton
          icon="mail"
          label="Email"
          onPress={() => openEmail('', { subject: `Digital Business Card — ${card.businessName}`, body: message })}
          testID="quick-share-email"
        />
        <QuickShareButton icon="message-square" label="SMS" onPress={() => openSms(message)} testID="quick-share-sms" />
        <QuickShareButton icon="share-2" label="More" onPress={onShare} testID="quick-share-more" />
      </View>

      <View style={styles.row}>
        <ActionButton label="Share business card" icon="share-2" variant="primary" onPress={onShare} testID="share-button" />
        <ActionButton
          label="QR code"
          icon="grid"
          onPress={() => navigation.navigate('QRCode')}
          testID="share-qr-button"
        />
      </View>
    </ScrollView>
  );
}

function QuickShareButton({
  icon,
  label,
  onPress,
  testID,
}: {
  icon: keyof typeof Feather.glyphMap;
  label: string;
  onPress: () => void;
  testID?: string;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      testID={testID}
      onPress={onPress}
      style={({ pressed }) => [styles.quickShareButton, pressed && styles.pressed]}
    >
      <View style={styles.quickShareIcon}>
        <Feather name={icon} size={20} color={colors.primary} />
      </View>
      <Text style={styles.quickShareLabel}>{label}</Text>
    </Pressable>
  );
}

const useStyles = makeStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: 16, gap: 14, paddingBottom: 40 },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  emptyText: { color: colors.textMuted, textAlign: 'center' },
  pressed: { opacity: 0.75 },

  sectionHeader: { fontSize: 11, fontWeight: '700', color: colors.textMuted, textTransform: 'uppercase' },
  quickShareRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  quickShareButton: { flex: 1, alignItems: 'center', gap: 6, paddingVertical: 8 },
  quickShareIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.04,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  quickShareLabel: { fontSize: 11, fontWeight: '600', color: colors.text },


  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
}));
