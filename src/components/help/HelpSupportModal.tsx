import { Feather } from '@expo/vector-icons';
import React from 'react';
import { Linking, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { getSupportEmail } from '@/domain/feedback/feedback';
import { toast } from '@/state/toastStore';
import { radius, spacing } from '@/theme/colors';
import { makeStyles, useTheme } from '@/theme/theme';

interface Props {
  visible: boolean;
  onClose: () => void;
  /** Test seams — default to `METRIQO_SUPPORT_EMAIL` and `Linking.openURL`. */
  supportEmail?: string;
  openUrl?: (url: string) => Promise<unknown>;
}

/**
 * "Help & Support" popup shown from Settings → Help & Feedback. Email
 * Support opens the device's email app via `mailto:` addressed to
 * `METRIQO_SUPPORT_EMAIL` (if that isn't set yet, the email app still
 * opens, just without a recipient).
 *
 * The older `HelpFeedbackScreen` is intentionally kept (and still
 * registered) but no longer linked from Settings.
 */
export function HelpSupportModal({
  visible,
  onClose,
  supportEmail: supportEmailOverride,
  openUrl = (url) => Linking.openURL(url),
}: Props) {
  const { colors } = useTheme();
  const styles = useStyles();
  const supportEmail = supportEmailOverride ?? getSupportEmail() ?? '';

  const onEmail = async () => {
    const subject = encodeURIComponent('Metriqo: Help & Support');
    try {
      // `openURL` directly (no `canOpenURL` pre-check): Android 11+ reports
      // `mailto:` as unopenable unless the manifest declares a <queries> entry.
      await openUrl(`mailto:${supportEmail}?subject=${subject}`);
    } catch {
      toast.error({
        title: 'Unable to open email',
        message: 'No email app was found. Please set up an email app on this phone, then try again.',
      });
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
      statusBarTranslucent
      testID="help-support-modal"
    >
      <View style={styles.backdrop}>
        <Pressable
          style={StyleSheet.absoluteFill}
          accessibilityRole="button"
          accessibilityLabel="Close Help and Support"
          onPress={onClose}
          testID="help-support-modal-backdrop"
        />
        <View style={styles.card} accessibilityViewIsModal>
          <ScrollView contentContainerStyle={styles.cardContent} bounces={false}>
            <View style={styles.headerRow}>
              <View style={styles.iconCircle}>
                <Feather name="life-buoy" size={24} color={colors.primary} />
              </View>
              <Text style={styles.title} accessibilityRole="header">
                Help & Support
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Close"
                hitSlop={6}
                onPress={onClose}
                testID="help-support-modal-close"
                style={({ pressed }) => [styles.closeButton, pressed && styles.pressed]}
              >
                <Feather name="x" size={20} color={colors.text} />
              </Pressable>
            </View>

            <Text style={styles.message}>
              Need help with Metriqo? Have a question, found a problem, or want to suggest a feature? We&apos;re happy
              to hear from you.
            </Text>

            {supportEmail ? (
              <View style={styles.emailBox} testID="help-support-modal-email">
                <Feather name="mail" size={20} color={colors.textMuted} />
                <Text style={styles.emailText} selectable>
                  {supportEmail}
                </Text>
              </View>
            ) : null}

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Email Support"
              onPress={onEmail}
              testID="help-support-modal-email-button"
              style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed]}
            >
              <Feather name="mail" size={22} color={colors.primaryText} />
              <Text style={styles.primaryButtonText}>Email Support</Text>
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
  cardContent: { padding: spacing.xl, gap: spacing.xl },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  iconCircle: {
    width: 48,
    height: 48,
    borderRadius: radius.pill,
    backgroundColor: colors.primarySurface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { flex: 1, fontSize: 20, lineHeight: 26, fontWeight: '700', color: colors.text },
  closeButton: {
    width: 36,
    height: 36,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceAlt,
  },
  message: { fontSize: 17, lineHeight: 26, color: colors.textMuted },
  emailBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.border,
  },
  emailText: { flex: 1, fontSize: 17, fontWeight: '600', color: colors.text },
  primaryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    minHeight: 56,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.md,
    backgroundColor: colors.primary,
  },
  primaryButtonText: { fontSize: 18, fontWeight: '700', color: colors.primaryText },
  pressed: { opacity: 0.8 },
}));
