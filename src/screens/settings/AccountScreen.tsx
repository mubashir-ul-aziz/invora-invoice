import { Feather } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import React, { useEffect, useState } from 'react';
import { Image, Pressable, ScrollView, View } from 'react-native';
import { Text } from '@/components/shared/ScaledText';

import { DeleteAccountModal } from '@/components/account/DeleteAccountModal';
import { LEGAL_LINK_FAILED_MESSAGE, LEGAL_LINK_UNAVAILABLE_MESSAGE, openLegalPage } from '@/components/account/legalLink';
import { useAccountActions } from '@/components/account/useAccountActions';
import { ActionButton } from '@/components/businessCard/ActionButton';
import { confirmRestore } from '@/components/subscription/confirmRestore';
import { getCloudStoragePlan } from '@/domain/cloudBackup/types';
import type { RootStackParamList } from '@/navigation/types';
import { useAccountStore } from '@/state/accountStore';
import { useBusinessProfileStore } from '@/state/businessProfileStore';
import { useCloudBackupStore } from '@/state/cloudBackupStore';
import { useSubscription } from '@/state/useSubscription';
import { formatBackupTimestamp } from '@/domain/backup/formatting';
import { restoreOutcomeMessage, verifyOutcomeMessage } from '@/screens/subscription/outcomeMessages';
import { toast } from '@/state/toastStore';
import { makeStyles, useTheme } from '@/theme/theme';
import { SHOW_CLOUD_BACKUP_AND_STORAGE_UPGRADES } from '@/config/releaseFlags';

type Props = NativeStackScreenProps<RootStackParamList, 'Account'>;

/**
 * Account / Subscription. The Account card shows the signed-in Google
 * account (name, email) with Sign Out, or Sign In with Google for a guest —
 * the same actions as the header's profile menu (`useAccountActions`).
 * Business data stays on the device either way (`MVP_BUILD_PLAN.md` §4);
 * signing out only makes it read-only (see `businessWriteGuard.ts`).
 *
 * The Subscription card now shows the user's real Metriqo plan (RevenueCat +
 * Google Play, via `useSubscription()`) with a link to the Pricing screen,
 * and "Restore Purchases" runs a real restore. The separate Cloud Backup
 * storage plan (`cloudBackupStore`, `UpgradeStorage`) is an unrelated,
 * still-placeholder add-on and keeps its own promo card. The identity header
 * uses the real business profile rather than Stitch's invented personal
 * user.
 */
export function AccountScreen({ navigation }: Props) {
  const { colors } = useTheme();
  const styles = useStyles();
  const { profile, load: loadProfile } = useBusinessProfileStore();
  const { settings: cloudSettings, load: loadCloudBackup } = useCloudBackupStore();
  const subscription = useSubscription();
  const account = useAccountStore();
  const { signIn, signOut } = useAccountActions();
  const [isDeleteAccountOpen, setDeleteAccountOpen] = useState(false);

  useEffect(() => {
    loadProfile();
    loadCloudBackup();
  }, [loadProfile, loadCloudBackup]);

  const currentPlan = getCloudStoragePlan(cloudSettings.planId ?? 'free');
  const plusPlan = getCloudStoragePlan('plus');
  const handleRestore = () =>
    confirmRestore(subscription.restoreMayMoveSubscription, async () => {
      const message = restoreOutcomeMessage(await subscription.restore());
      toast.show(message.type, message);
    });
  // H-05: one public page holds the privacy policy, terms, account deletion, developer guide and contact email.
  const handleOpenLegal = async () => {
    const result = await openLegalPage();
    if (result === 'unavailable') {
      toast.info(LEGAL_LINK_UNAVAILABLE_MESSAGE);
    } else if (result === 'failed') {
      toast.error(LEGAL_LINK_FAILED_MESSAGE);
    }
  };
  const handleRefreshPlan = async () => {
    const message = verifyOutcomeMessage(await subscription.verifyPlan());
    toast.show(message.type, message);
  };
  const lastVerifiedAt = subscription.verification.lastVerifiedAt;

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} testID="account-screen">
      {/* Real business identity header — replaces Stitch's fake personal user identity */}
      <View style={styles.identityCard}>
        {profile?.logoUri ? (
          <Image source={{ uri: profile.logoUri }} style={styles.identityLogo} />
        ) : (
          <View style={styles.identityLogoPlaceholder}>
            <Text style={styles.identityLogoPlaceholderText}>
              {(profile?.businessName?.trim() || 'Y').slice(0, 1).toUpperCase()}
            </Text>
          </View>
        )}
        <View style={styles.flexShrink}>
          <Text style={styles.identityName} numberOfLines={1}>
            {profile?.businessName?.trim() || 'Your business'}
          </Text>
          <Text style={styles.identityCaption}>All data stored locally on this device</Text>
        </View>
      </View>

      <View style={styles.card} testID="account-google-card">
        <View style={styles.cardTitleRow}>
          <Feather name="user" size={16} color={colors.primary} />
          <Text style={styles.title}>Account</Text>
        </View>
        {account.signedIn ? (
          <>
            {!!account.profile?.name && (
              <Text style={styles.accountName} testID="account-name">
                {account.profile.name}
              </Text>
            )}
            {!!account.profile?.email && (
              <Text style={styles.body} testID="account-email">
                {account.profile.email}
              </Text>
            )}
            <Text style={styles.body}>
              Signed in with Google. Your subscription is linked to this Google account, so it comes back after a
              reinstall or on a new phone. Your invoices and customers are stored on this device.
            </Text>
          </>
        ) : (
          <>
            <Text style={styles.body} testID="account-signed-out-text">
              {account.readOnly
                ? `You are signed out. Your data is safe on this device and can be viewed, but it is read-only until you sign in again${
                    account.ownerEmailHint ? ` with ${account.ownerEmailHint}` : ''
                  }. Only the Google account that owns this data can sign in on this phone.`
                :'Metriqo works without an account, with your data stored on this device. Sign in with Google to subscribe to a paid plan and keep your subscription across reinstalls and devices.'}
            </Text>
            <ActionButton
              label={account.busy === 'signing_in' ? 'Signing in…' : 'Sign In with Google'}
              icon="log-in"
              variant="primary"
              onPress={signIn}
              disabled={!!account.busy}
              testID="action-sign-in"
            />
          </>
        )}
      </View>

      <View style={styles.card}>
        <View style={styles.cardTitleRow}>
          <Feather name="star" size={16} color={colors.primary} />
          <Text style={styles.title}>Subscription</Text>
          <View style={styles.planPill} testID="account-plan-pill">
            <Text style={styles.planPillText}>{subscription.currentPlan.badge}</Text>
          </View>
        </View>
        <Text style={styles.body}>
          Your plan sets how many invoices you can create each month. Your invoices, payments and customer history are
          always available on this device. Cloud backup storage is a separate, optional add-on.
        </Text>
        <ActionButton
          label="Plans & subscription"
          icon="star"
          variant="primary"
          onPress={() => navigation.navigate('Pricing')}
          testID="account-view-plans"
        />
      </View>

      {/* Real promo — navigates to the actual UpgradeStorage screen, using the real Plus plan (no invented price) */}
      {/* Not released yet (M-20) — hidden behind a release flag. */}
      {SHOW_CLOUD_BACKUP_AND_STORAGE_UPGRADES && currentPlan.id !== plusPlan.id && (
        <View style={styles.promoCard}>
          <View style={styles.promoBadge}>
            <Feather name="zap" size={12} color={colors.primaryText} />
            <Text style={styles.promoBadgeText}>MORE CLOUD STORAGE</Text>
          </View>
          <Text style={styles.promoTitle}>Metriqo {plusPlan.label}</Text>
          <Text style={styles.promoPrice}>{plusPlan.priceLabel}</Text>
          <Text style={styles.promoBody}>Upgrade your cloud backup plan for more storage room.</Text>
          <ActionButton
            label={`Upgrade to ${plusPlan.label}`}
            icon="arrow-up-circle"
            variant="primary"
            onPress={() => navigation.navigate('UpgradeStorage')}
            testID="account-upgrade"
          />
        </View>
      )}

      <View style={styles.card}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Refresh plan"
          accessibilityState={{ disabled: subscription.verifying }}
          disabled={subscription.verifying}
          testID="action-refresh-plan"
          onPress={handleRefreshPlan}
          style={({ pressed }) => [styles.restoreRow, pressed && styles.pressed]}
        >
          <View style={styles.restoreIcon}>
            <Feather name="refresh-cw" size={17} color={colors.primary} />
          </View>
          <View style={styles.flexShrink}>
            <Text style={styles.restoreLabel}>{subscription.verifying ? 'Refreshing plan…' : 'Refresh Plan'}</Text>
            <Text style={styles.restoreCaption} testID="account-last-verified">
              {lastVerifiedAt
                ? `Last verified ${formatBackupTimestamp(new Date(lastVerifiedAt).toISOString())}`
                : 'Not verified on this device yet'}
            </Text>
          </View>
          <Feather name="chevron-right" size={16} color={colors.textMuted} />
        </Pressable>
      </View>

      <View style={styles.card}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Restore purchases"
          testID="action-restore-purchases"
          onPress={handleRestore}
          style={({ pressed }) => [styles.restoreRow, pressed && styles.pressed]}
        >
          <View style={styles.restoreIcon}>
            <Feather name="rotate-ccw" size={17} color={colors.primary} />
          </View>
          <View style={styles.flexShrink}>
            <Text style={styles.restoreLabel}>Restore Purchases</Text>
            <Text style={styles.restoreCaption}>Recover a Metriqo subscription bought with your Google Play account — e.g. on a new install</Text>
          </View>
          <Feather name="chevron-right" size={16} color={colors.textMuted} />
        </Pressable>
      </View>

      {account.signedIn && (
        <ActionButton
          label={account.busy === 'signing_out' ? 'Signing out…' : 'Sign Out'}
          icon="log-out"
          onPress={signOut}
          disabled={!!account.busy}
          testID="action-logout"
        />
      )}

      <View style={styles.card}>
        <Pressable
          accessibilityRole="link"
          accessibilityLabel="Privacy & Legal"
          accessibilityHint="Opens the privacy policy, terms, account deletion and contact page in your browser"
          testID="action-privacy-legal"
          onPress={handleOpenLegal}
          style={({ pressed }) => [styles.restoreRow, pressed && styles.pressed]}
        >
          <View style={styles.restoreIcon}>
            <Feather name="shield" size={17} color={colors.primary} />
          </View>
          <View style={styles.flexShrink}>
            <Text style={styles.restoreLabel}>Privacy &amp; Legal</Text>
            <Text style={styles.restoreCaption}>Privacy policy, terms, account deletion and contact</Text>
          </View>
          <Feather name="external-link" size={16} color={colors.textMuted} />
        </Pressable>
      </View>

      <View style={styles.card}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Delete Account"
          testID="action-delete-account"
          onPress={() => setDeleteAccountOpen(true)}
          style={({ pressed }) => [styles.restoreRow, pressed && styles.pressed]}
        >
          <View style={[styles.restoreIcon, styles.dangerIcon]}>
            <Feather name="user-x" size={17} color={colors.danger} />
          </View>
          <View style={styles.flexShrink}>
            <Text style={[styles.restoreLabel, styles.dangerLabel]}>Delete Account</Text>
            <Text style={styles.restoreCaption}>Ask Metriqo support to delete your account</Text>
          </View>
          <Feather name="chevron-right" size={16} color={colors.textMuted} />
        </Pressable>
      </View>

      <DeleteAccountModal
        visible={isDeleteAccountOpen}
        onClose={() => setDeleteAccountOpen(false)}
        accountEmail={account.signedIn ? account.profile?.email ?? null : null}
        planLabel={subscription.currentPlan.badge}
        getAccountReference={account.getSupportAccountReference}
      />
    </ScrollView>
  );
}

const useStyles = makeStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: 16, gap: 14, paddingBottom: 40 },
  pressed: { opacity: 0.75 },
  flexShrink: { flexShrink: 1, minWidth: 0 },

  identityCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: 14,
    shadowColor: '#000',
    shadowOpacity: 0.04,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  identityLogo: { width: 44, height: 44, borderRadius: 11, backgroundColor: colors.background },
  identityLogoPlaceholder: {
    width: 44,
    height: 44,
    borderRadius: 11,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  identityLogoPlaceholderText: { color: colors.primaryText, fontSize: 17, fontWeight: '700' },
  identityName: { fontSize: 15, fontWeight: '700', color: colors.text },
  identityCaption: { fontSize: 12, color: colors.textMuted, marginTop: 1 },

  card: {
    backgroundColor: colors.surface,
    borderRadius: 14,
    padding: 16,
    gap: 8,
    shadowColor: '#000',
    shadowOpacity: 0.04,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  cardTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { fontSize: 15, fontWeight: '700', color: colors.text, flex: 1 },
  accountName: { fontSize: 14, fontWeight: '600', color: colors.text },
  body: { fontSize: 13, color: colors.textMuted },

  planPill: { backgroundColor: colors.background, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  planPillText: { fontSize: 11, fontWeight: '700', color: colors.text },

  promoCard: {
    backgroundColor: colors.text,
    borderRadius: 16,
    padding: 18,
    gap: 6,
  },
  promoBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    alignSelf: 'flex-start',
    backgroundColor: colors.primary,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    marginBottom: 6,
  },
  promoBadgeText: { fontSize: 10, fontWeight: '700', color: colors.primaryText, letterSpacing: 0.4 },
  promoTitle: { fontSize: 19, fontWeight: '700', color: colors.surface },
  promoPrice: { fontSize: 13, fontWeight: '600', color: colors.placeholder },
  promoBody: { fontSize: 12, color: colors.placeholder, marginBottom: 8 },

  restoreRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  restoreIcon: { width: 32, height: 32, borderRadius: 9, backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center' },
  restoreLabel: { fontSize: 13, fontWeight: '600', color: colors.text },
  restoreCaption: { fontSize: 11, color: colors.textMuted, marginTop: 1 },
  dangerIcon: { backgroundColor: colors.dangerBg },
  dangerLabel: { color: colors.danger },
}));
