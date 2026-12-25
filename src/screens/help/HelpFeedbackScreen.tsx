import { Feather } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import Constants from 'expo-constants';
import React, { useState } from 'react';
import { View } from 'react-native';
import { PressableScale } from '@/components/shared/PressableScale';
import { Text } from '@/components/shared/ScaledText';

import { FormField } from '@/components/businessCard/FormField';
import { BottomActionBar } from '@/components/shared/BottomActionBar';
import { KeyboardAvoidingScreen } from '@/components/shared/KeyboardAvoidingScreen';
import { expoFeedbackEmailClient, type FeedbackEmailClient } from '@/data/feedback/FeedbackEmailClient';
import {
  buildFeedbackEmail,
  FEEDBACK_CATEGORIES,
  FEEDBACK_MAX_LENGTH,
  getSupportEmail,
  validateFeedbackMessage,
  type FeedbackCategory,
} from '@/domain/feedback/feedback';
import type { RootStackParamList } from '@/navigation/types';
import { toast } from '@/state/toastStore';
import { surfaces } from '@/theme/surfaces';
import { makeStyles, useTheme } from '@/theme/theme';

type Props = NativeStackScreenProps<RootStackParamList, 'HelpFeedback'> & {
  /** Test seams — default to `METRIQO_SUPPORT_EMAIL` and the device's email app. */
  supportEmail?: string;
  emailClient?: FeedbackEmailClient;
};

const NO_EMAIL_APP_MESSAGE = 'No email app was found. Please set up an email app on this phone, then try again.';

/**
 * Help & Feedback — pick Report a Problem / Suggest a Feature / Contact
 * Support, type a message, and it opens in the user's email app ready to
 * send. Only the typed message and the app version are included.
 */
export function HelpFeedbackScreen({ supportEmail: supportEmailOverride, emailClient = expoFeedbackEmailClient }: Props) {
  const { colors } = useTheme();
  const styles = useStyles();
  const supportEmail = supportEmailOverride ?? getSupportEmail();
  const [category, setCategory] = useState<FeedbackCategory>('problem');
  const [message, setMessage] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isOpening, setIsOpening] = useState(false);
  const selected = FEEDBACK_CATEGORIES.find((c) => c.value === category)!;

  const onSend = async () => {
    const validationError = validateFeedbackMessage(message);
    setError(validationError);
    if (validationError || !supportEmail) {
      return;
    }
    setIsOpening(true);
    try {
      if (!(await emailClient.isAvailable())) {
        toast.error({ title: 'No email app', message: NO_EMAIL_APP_MESSAGE });
        return;
      }
      const email = buildFeedbackEmail(category, message, Constants.expoConfig?.version);
      await emailClient.compose({ to: supportEmail, ...email });
    } catch {
      toast.error({ title: 'Unable to open email', message: NO_EMAIL_APP_MESSAGE });
    } finally {
      setIsOpening(false);
    }
  };

  return (
    <KeyboardAvoidingScreen
      style={styles.screen}
      contentContainerStyle={styles.content}
      testID="help-feedback-screen"
      footer={
        <BottomActionBar
          primary={{
            label: isOpening ? 'Opening…' : 'Open Email App',
            accessibilityLabel: 'Open Email App',
            icon: 'mail',
            onPress: onSend,
            disabled: isOpening || !supportEmail,
            testID: 'help-feedback-send',
          }}
        />
      }
    >
      <Text style={styles.heading}>What would you like to do?</Text>
      <View style={styles.options} accessibilityRole="radiogroup">
        {FEEDBACK_CATEGORIES.map((option) => {
          const isSelected = option.value === category;
          return (
            <PressableScale
              key={option.value}
              accessibilityRole="radio"
              accessibilityState={{ checked: isSelected }}
              accessibilityLabel={option.label}
              onPress={() => setCategory(option.value)}
              testID={`help-feedback-option-${option.value}`}
              style={({ pressed }) => [styles.option, isSelected && styles.optionSelected, pressed && styles.pressed]}
            >
              <Feather
                name={isSelected ? 'check-circle' : 'circle'}
                size={24}
                color={isSelected ? colors.primary : colors.textMuted}
              />
              <View style={styles.optionText}>
                <Text style={styles.optionLabel}>{option.label}</Text>
                <Text style={styles.optionDescription}>{option.description}</Text>
              </View>
            </PressableScale>
          );
        })}
      </View>

      <FormField
        label="Your message"
        value={message}
        onChangeText={(text) => {
          setMessage(text);
          if (error) setError(null);
        }}
        placeholder={selected.placeholder}
        multiline
        numberOfLines={6}
        maxLength={FEEDBACK_MAX_LENGTH}
        error={error ?? undefined}
        style={styles.input}
        testID="help-feedback-message"
      />

      <View style={styles.notice} testID="help-feedback-notice">
        <Feather name="info" size={20} color={colors.textMuted} />
        <Text style={styles.noticeText}>
          This opens your email app with your message ready. Check it, then tap Send in your email app. Metriqo does
          not send or save your message, and does not add your customers, invoices or business details.
        </Text>
      </View>

      {!supportEmail && (
        <View style={[styles.notice, styles.warning]} testID="help-feedback-not-configured">
          <Feather name="alert-circle" size={20} color={colors.warning} />
          <Text style={[styles.noticeText, styles.warningText]}>
            Support email is not set up yet. Please check back after the next update.
          </Text>
        </View>
      )}
    </KeyboardAvoidingScreen>
  );
}

const useStyles = makeStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: 16, gap: 16, paddingBottom: 24 },
  heading: { fontSize: 20, lineHeight: 28, fontWeight: '700', color: colors.text },
  options: { gap: 10 },
  option: {
    ...surfaces.row(colors),
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    minHeight: 64,
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  optionSelected: { borderColor: colors.primary, borderWidth: 2, backgroundColor: colors.primarySurface },
  pressed: { opacity: 0.75 },
  optionText: { flex: 1, gap: 2 },
  optionLabel: { fontSize: 18, fontWeight: '700', color: colors.text },
  optionDescription: { fontSize: 15, color: colors.textMuted },
  input: { fontSize: 17, lineHeight: 24 },
  notice: {
    flexDirection: 'row',
    gap: 10,
    padding: 14,
    borderRadius: 12,
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.border,
  },
  noticeText: { flex: 1, fontSize: 15, lineHeight: 22, color: colors.textMuted },
  warning: { backgroundColor: colors.warningBg, borderColor: colors.warningBg },
  warningText: { color: colors.warning },
}));
