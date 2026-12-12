import { Feather } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import React, { useMemo, useState } from 'react';
import { ScrollView, Share, View } from 'react-native';
import { Text } from '@/components/shared/ScaledText';

import { ActionButton } from '@/components/businessCard/ActionButton';
import {
  buildReferralShareMessage,
  getReferralLinks,
  REFERRAL_DISCOUNTED_PRICE_USD,
  REFERRAL_POINTS_FOR_REWARD,
  REFERRAL_POINTS_PER_REFERRAL,
  REFERRAL_UNLIMITED_MONTHLY_PRICE_USD,
  type ReferralLinks,
} from '@/domain/referral/referralConfig';
import { openWebsite } from '@/lib/linking';
import type { RootStackParamList } from '@/navigation/types';
import { toast } from '@/state/toastStore';
import { makeStyles, useTheme } from '@/theme/theme';

type Props = NativeStackScreenProps<RootStackParamList, 'ReferEarn'> & {
  /** Test seam — defaults to the `EXPO_PUBLIC_*` links. */
  links?: ReferralLinks;
};

const STEPS = [
  'Share Metriqo with another business owner.',
  'Submit their details using the referral form.',
  'We verify the new business owner.',
  `Earn ${REFERRAL_POINTS_PER_REFERRAL} points for each approved referral.`,
  `Once you earn ${REFERRAL_POINTS_FOR_REWARD} points, submit a reward claim.`,
];

const RULES = [
  'Only genuine new business owners count.',
  'Submitting a form does not earn points by itself.',
  'Maximum one referral discount per billing month.',
  'Rewards cannot be combined or stacked.',
];

/**
 * Refer & Earn — a manual referral MVP (see `domain/referral/referralConfig`).
 * Deliberately shows no point balance, referral count or history: none of
 * that exists in the app. The referrer identifies themselves on the external
 * forms; there is no in-app referral code, because this install's local id
 * changes on reinstall and would break matching.
 */
export function ReferEarnScreen({ links: linksOverride }: Props) {
  const { colors } = useTheme();
  const styles = useStyles();
  const links = useMemo(() => linksOverride ?? getReferralLinks(), [linksOverride]);
  const [isSharing, setIsSharing] = useState(false);

  const onShare = async () => {
    setIsSharing(true);
    try {
      await Share.share({ message: buildReferralShareMessage(links.playStoreUrl) });
    } catch {
      toast.error({ title: 'Unable to share', message: 'Please try again.' });
    } finally {
      setIsSharing(false);
    }
  };

  const openForm = (url: string | undefined) => {
    if (!url) {
      toast.info({ title: 'Not available yet', message: 'This form is not set up yet. Please check back soon.' });
      return;
    }
    openWebsite(url);
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} testID="refer-earn-screen">
      {/* The "Refer & Earn" title itself is the shared `AppHeader`'s route title. */}
      <Text style={styles.subtitle}>Invite business owners and unlock rewards.</Text>

      <View style={styles.card} testID="refer-earn-reward-card">
        <View style={styles.rewardIcon}>
          <Feather name="gift" size={22} color={colors.primary} />
        </View>
        <Text style={styles.cardHeading}>Invite 2 Businesses, Get 50% OFF!</Text>
        <Text style={styles.body}>
          Earn {REFERRAL_POINTS_PER_REFERRAL} points for every verified referral. Collect {REFERRAL_POINTS_FOR_REWARD}{' '}
          points to unlock 50% off one month of Metriqo Unlimited.
        </Text>
        <View
          style={styles.priceRow}
          accessible
          accessibilityLabel={`Price for one month: was $${REFERRAL_UNLIMITED_MONTHLY_PRICE_USD}, now $${REFERRAL_DISCOUNTED_PRICE_USD}`}
        >
          <Text style={styles.oldPrice}>${REFERRAL_UNLIMITED_MONTHLY_PRICE_USD}</Text>
          <Feather name="arrow-right" size={18} color={colors.textMuted} />
          <Text style={styles.newPrice}>${REFERRAL_DISCOUNTED_PRICE_USD}</Text>
          <Text style={styles.priceCaption}>for one month</Text>
        </View>
        <View style={styles.notice}>
          <Feather name="check-circle" size={16} color={colors.textMuted} />
          <Text style={styles.noticeText}>Every referral and reward is checked and approved by our team.</Text>
        </View>
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionHeading}>How it works</Text>
        {STEPS.map((step, index) => (
          <View key={step} style={styles.step}>
            <View style={styles.stepNumber}>
              <Text style={styles.stepNumberText}>{index + 1}</Text>
            </View>
            <Text style={[styles.body, styles.stepText]}>{step}</Text>
          </View>
        ))}
      </View>

      <View style={styles.actions}>
        <ActionButton
          label={isSharing ? 'Opening…' : 'Share Metriqo'}
          icon="share-2"
          variant="primary"
          size="large"
          onPress={onShare}
          disabled={isSharing}
          testID="refer-earn-share"
        />
        <ActionButton
          label="Submit Referral"
          icon="user-plus"
          size="large"
          onPress={() => openForm(links.referralFormUrl)}
          testID="refer-earn-submit-referral"
        />
        <ActionButton
          label="Claim Reward"
          icon="award"
          size="large"
          onPress={() => openForm(links.rewardClaimFormUrl)}
          testID="refer-earn-claim-reward"
        />
      </View>

      <View style={styles.rules}>
        <Text style={styles.rulesHeading}>Good to know</Text>
        {RULES.map((rule) => (
          <Text key={rule} style={styles.ruleText}>
            • {rule}
          </Text>
        ))}
        <Text style={[styles.ruleText, styles.ruleEmphasis]} testID="refer-earn-verification-note">
          Rewards are subject to verification and approval.
        </Text>
      </View>
    </ScrollView>
  );
}

const useStyles = makeStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: 16, gap: 14, paddingBottom: 40 },

  subtitle: { fontSize: 16, lineHeight: 22, color: colors.textMuted, paddingHorizontal: 2 },

  card: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: 16,
    gap: 12,
    borderWidth: 1,
    borderColor: colors.border,
  },
  rewardIcon: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: colors.primarySurface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardHeading: { fontSize: 20, lineHeight: 26, fontWeight: '700', color: colors.text },
  sectionHeading: { fontSize: 18, lineHeight: 24, fontWeight: '700', color: colors.text },
  body: { fontSize: 16, lineHeight: 23, color: colors.text },

  priceRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  oldPrice: { fontSize: 18, color: colors.textMuted, textDecorationLine: 'line-through' },
  newPrice: { fontSize: 26, fontWeight: '800', color: colors.primary },
  priceCaption: { fontSize: 15, color: colors.textMuted },

  notice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: colors.surfaceAlt,
    borderRadius: 10,
    padding: 10,
  },
  noticeText: { flex: 1, fontSize: 14, lineHeight: 20, color: colors.textMuted },

  step: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  stepNumber: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: colors.primarySurface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepNumberText: { fontSize: 14, fontWeight: '700', color: colors.primary },
  stepText: { flex: 1, paddingTop: 2 },

  actions: { gap: 10 },

  rules: { gap: 6, paddingHorizontal: 2 },
  rulesHeading: { fontSize: 13, fontWeight: '700', color: colors.textMuted, textTransform: 'uppercase', letterSpacing: 0.4 },
  ruleText: { fontSize: 14, lineHeight: 20, color: colors.textMuted },
  ruleEmphasis: { fontWeight: '600', color: colors.text, marginTop: 4 },
}));
