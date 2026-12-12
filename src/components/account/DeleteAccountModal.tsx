import { Feather } from '@expo/vector-icons';
import Constants from 'expo-constants';
import React, { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '@/components/shared/ScaledText';

import { NO_EMAIL_APP_MESSAGE, openSupportEmail } from '@/components/help/supportEmail';
import { ACCOUNT_DELETION_SUBJECT, buildAccountDeletionEmail } from '@/domain/account/accountDeletion';
import { getSupportEmail } from '@/domain/feedback/feedback';
import { toast } from '@/state/toastStore';
import { radius, spacing } from '@/theme/colors';
import { makeStyles, useTheme } from '@/theme/theme';

interface Props {
  visible: boolean;
  onClose: () => void;
  /** The signed-in Google account's email, quoted in the request. */
  accountEmail: string | null;
  /** The plan the app shows now, quoted in the request (informational only). */
  planLabel: string | null;
  /** Resolves the account's support reference (RevenueCat App User ID); null for a guest. */
  getAccountReference: () => Promise<string | null>;
  /** Test seams. They default to `METRIQO_SUPPORT_EMAIL` and `Linking.openURL`, the same as Help & Support. */
  supportEmail?: string;
  openUrl?: (url: string) => Promise<unknown>;
}

const POINTS: { icon: React.ComponentProps<typeof Feather>['name']; text: string }[] = [
  { icon: 'mail', text: 'Account deletion is handled by the Metriqo support team. You request it by email.' },
  {
    icon: 'credit-card',
    text: 'If you have an active subscription, we review it and cancel the renewal if needed before deleting your account.',
  },
  { icon: 'smartphone', text: 'Invoices and business data stored on this phone are not deleted by this request.' },
  { icon: 'cloud', text: 'Google Drive backups are not deleted. You can delete them yourself in Backup & Restore or Google Drive.' },
  { icon: 'clock', text: 'Your account is not deleted until support confirms it.' },
];

/**
 * Settings → Account → Delete Account. Explains the manual deletion process,
 * then opens the user's email app with a prefilled request to the Help &
 * Support address (`openSupportEmail`, the same `mailto:` flow).
 *
 * Opening the email app deletes nothing and changes nothing: no account,
 * subscription, RevenueCat state, business data or backup is touched here.
 * Support processes the request by hand (see `domain/account/accountDeletion.ts`).
 */
export function DeleteAccountModal({
  visible,
  onClose,
  accountEmail,
  planLabel,
  getAccountReference,
  supportEmail: supportEmailOverride,
  openUrl,
}: Props) {
  const { colors } = useTheme();
  const styles = useStyles();
  const [sending, setSending] = useState(false);
  const supportEmail = supportEmailOverride ?? getSupportEmail() ?? '';

  const onRequest = async () => {
    if (sending) {
      return;
    }
    if (!supportEmail) {
      // A deletion request without a recipient would go nowhere.
      toast.error({
        title: 'Support email unavailable',
        message:
          "Account deletion requests can't be sent from this version of the app. Please contact Metriqo using the developer email on our Google Play listing.",
      });
      return;
    }
    setSending(true);
    try {
      const email = buildAccountDeletionEmail({
        accountEmail,
        planLabel,
        accountReference: await getAccountReference().catch(() => null),
        appVersion: Constants.expoConfig?.version,
      });
      const result = await openSupportEmail({ supportEmail, ...email }, openUrl);
      if (result === 'opened') {
        onClose();
        toast.info({
          title: 'Send the email to finish',
          message: 'Your request is sent only when you send the email. Your account is not deleted until Metriqo support confirms it.',
        });
      } else {
        toast.error({
          title: NO_EMAIL_APP_MESSAGE.title,
          message: `No email app was found. To request deletion, email ${supportEmail} with the subject "${ACCOUNT_DELETION_SUBJECT}".`,
        });
      }
    } finally {
      setSending(false);
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
      statusBarTranslucent
      testID="delete-account-modal"
    >
      <View style={styles.backdrop}>
        <Pressable
          style={StyleSheet.absoluteFill}
          accessibilityRole="button"
          accessibilityLabel="Close Delete Account"
          onPress={onClose}
          testID="delete-account-modal-backdrop"
        />
        <View style={styles.card} accessibilityViewIsModal>
          <ScrollView contentContainerStyle={styles.cardContent} bounces={false}>
            <View style={styles.headerRow}>
              <View style={styles.iconCircle}>
                <Feather name="user-x" size={22} color={colors.danger} />
              </View>
              <Text style={styles.title} accessibilityRole="header">
                Delete your account
              </Text>
            </View>

            <View style={styles.points}>
              {POINTS.map((point) => (
                <View key={point.icon} style={styles.pointRow}>
                  <Feather name={point.icon} size={16} color={colors.textMuted} style={styles.pointIcon} />
                  <Text style={styles.pointText}>{point.text}</Text>
                </View>
              ))}
            </View>

            {supportEmail ? (
              <Text style={styles.caption} selectable testID="delete-account-support-email">
                Requests go to {supportEmail}
              </Text>
            ) : null}

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Request Account Deletion"
              accessibilityState={{ disabled: sending }}
              disabled={sending}
              onPress={onRequest}
              testID="delete-account-request"
              style={({ pressed }) => [styles.dangerButton, pressed && styles.pressed]}
            >
              <Feather name="mail" size={18} color={colors.primaryText} />
              <Text style={styles.dangerButtonText}>Request Account Deletion</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Cancel"
              onPress={onClose}
              testID="delete-account-cancel"
              style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}
            >
              <Text style={styles.secondaryButtonText}>Cancel</Text>
            </Pressable>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const useStyles = makeStyles((colors) => ({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.lg,
  },
  card: {
    width: '100%',
    maxWidth: 440,
    maxHeight: '90%',
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },
  cardContent: { padding: spacing.xl, gap: spacing.lg },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  iconCircle: {
    width: 44,
    height: 44,
    borderRadius: radius.pill,
    backgroundColor: colors.dangerBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { flex: 1, fontSize: 20, lineHeight: 26, fontWeight: '700', color: colors.text },
  points: { gap: spacing.md },
  pointRow: { flexDirection: 'row', gap: spacing.md },
  pointIcon: { marginTop: 2 },
  pointText: { flex: 1, fontSize: 14, lineHeight: 20, color: colors.text },
  caption: { fontSize: 12, color: colors.textMuted },
  dangerButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    minHeight: 50,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.md,
    backgroundColor: colors.danger,
  },
  dangerButtonText: { fontSize: 16, fontWeight: '700', color: colors.primaryText },
  secondaryButton: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 46,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.border,
  },
  secondaryButtonText: { fontSize: 15, fontWeight: '600', color: colors.text },
  pressed: { opacity: 0.8 },
}));
