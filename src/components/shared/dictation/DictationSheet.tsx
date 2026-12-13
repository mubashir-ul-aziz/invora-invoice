import { Feather } from '@expo/vector-icons';
import React, { useContext, useEffect } from 'react';
import { AccessibilityInfo, ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';

import { MAX_FONT_SCALE, Text } from '@/components/shared/ScaledText';
import { VOLUME_BAR_COUNT } from '@/lib/speech/dictationConfig';
import type { DictationState } from '@/lib/speech/useDictation';
import { MIN_TOUCH_TARGET, radius, spacing, typography } from '@/theme/colors';
import { makeStyles, useTheme } from '@/theme/theme';

export const TOO_FAR_MESSAGE = 'Too far — hold the phone within 6 inches of your mouth.';
export const DICTATION_HINT = 'Hold your phone close and speak in English.';

const TRANSCRIPT_LINE_HEIGHT = 22;
const TRANSCRIPT_MAX_LINES = 4;
const BARS_HEIGHT = 40;
const BAR_MIN_HEIGHT = 4;
const ROUND_BUTTON_SIZE = Math.max(MIN_TOUCH_TARGET, 56);

interface Props {
  visible: boolean;
  state: DictationState;
  transcript: string;
  volumeHistory: number[];
  elapsedMs: number;
  tooFar: boolean;
  /** A recognizer error to show in the sheet. */
  errorMessage?: string | null;
  /** Neutral information (e.g. the offline model is downloading). */
  notice?: string | null;
  onCancel: () => void;
  onTogglePause: () => void;
  onConfirm: () => void;
}

/** mm:ss, minutes not capped at 59. */
export function formatElapsed(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

/**
 * The dictation bottom sheet: live transcript, hint / warnings, a level graph
 * with the elapsed time, and Cancel · Pause/Resume · Confirm. Pure UI driven
 * by `useDictation`'s values — it knows nothing about forms. The backdrop and
 * Android back button both cancel.
 */
export function DictationSheet({
  visible,
  state,
  transcript,
  volumeHistory,
  elapsedMs,
  tooFar,
  errorMessage,
  notice,
  onCancel,
  onTogglePause,
  onConfirm,
}: Props) {
  const { colors } = useTheme();
  const styles = useStyles();
  // Reads the context directly so the sheet also renders where no SafeAreaProvider is mounted (e.g. screen tests).
  const bottomInset = useContext(SafeAreaInsetsContext)?.bottom ?? 0;
  const { fontScale } = useWindowDimensions();
  const listening = state === 'listening';
  const paused = state === 'paused';
  const finalizing = state === 'finalizing';
  const transcriptMaxHeight = TRANSCRIPT_LINE_HEIGHT * TRANSCRIPT_MAX_LINES * Math.min(fontScale || 1, MAX_FONT_SCALE);

  // accessibilityLiveRegion is Android-only; announce warnings on iOS too.
  useEffect(() => {
    if (visible && tooFar) {
      AccessibilityInfo.announceForAccessibility(TOO_FAR_MESSAGE);
    }
  }, [visible, tooFar]);
  useEffect(() => {
    if (visible && errorMessage) {
      AccessibilityInfo.announceForAccessibility(errorMessage);
    }
  }, [visible, errorMessage]);

  const placeholder = paused ? 'Paused' : 'Listening…';

  return (
    <Modal visible={visible} transparent animationType="slide" statusBarTranslucent onRequestClose={onCancel}>
      <View style={styles.root}>
        <Pressable
          style={[StyleSheet.absoluteFill, styles.backdrop]}
          onPress={onCancel}
          accessibilityRole="button"
          accessibilityLabel="Cancel dictation"
          testID="dictation-backdrop"
        />
        <View style={[styles.sheet, { paddingBottom: bottomInset + spacing.lg }]} testID="dictation-sheet">
          <View style={styles.handle} />

          <ScrollView style={{ maxHeight: transcriptMaxHeight }} testID="dictation-transcript-scroll">
            <Text
              style={[styles.transcript, !transcript && styles.transcriptPlaceholder]}
              accessibilityLiveRegion="polite"
              testID="dictation-transcript"
            >
              {transcript || placeholder}
            </Text>
          </ScrollView>

          {listening && <Text style={styles.hint}>{DICTATION_HINT}</Text>}
          {paused && <Text style={styles.hint}>Paused. Tap the mic to keep talking, or ✓ to insert.</Text>}
          {!!notice && <Text style={styles.hint} testID="dictation-notice">{notice}</Text>}
          {tooFar && (
            <Text style={styles.error} accessibilityRole="alert" accessibilityLiveRegion="assertive" testID="dictation-too-far">
              {TOO_FAR_MESSAGE}
            </Text>
          )}
          {!!errorMessage && (
            <Text style={styles.error} accessibilityRole="alert" accessibilityLiveRegion="assertive" testID="dictation-error">
              {errorMessage}
            </Text>
          )}

          {/* Row 1: level graph + elapsed time */}
          <View style={styles.levelRow}>
            <VoiceLevelBars levels={volumeHistory} active={listening} />
            <Text
              style={styles.timer}
              accessibilityLabel={`Elapsed ${formatElapsed(elapsedMs)}`}
              testID="dictation-timer"
            >
              {formatElapsed(elapsedMs)}
            </Text>
          </View>

          {/* Row 2: Cancel · Pause/Resume · Confirm */}
          <View style={styles.buttonRow}>
            <Pressable
              onPress={onCancel}
              accessibilityRole="button"
              accessibilityLabel="Cancel dictation"
              testID="dictation-cancel"
              style={({ pressed }) => [styles.roundButton, styles.cancelButton, pressed && styles.pressed]}
            >
              <Feather name="x" size={24} color={colors.primaryText} />
            </Pressable>
            <Pressable
              onPress={onTogglePause}
              disabled={!listening && !paused}
              accessibilityRole="button"
              accessibilityLabel={paused ? 'Resume dictation' : 'Pause dictation'}
              accessibilityState={{ disabled: !listening && !paused }}
              testID="dictation-pause"
              style={({ pressed }) => [
                styles.roundButton,
                styles.neutralButton,
                !listening && !paused && styles.disabled,
                pressed && styles.pressed,
              ]}
            >
              <Feather name={paused ? 'mic' : 'pause'} size={24} color={colors.text} />
            </Pressable>
            <Pressable
              onPress={onConfirm}
              disabled={finalizing}
              accessibilityRole="button"
              accessibilityLabel="Insert dictated text"
              accessibilityState={{ disabled: finalizing, busy: finalizing }}
              testID="dictation-confirm"
              style={({ pressed }) => [styles.roundButton, styles.confirmButton, pressed && styles.pressed]}
            >
              {finalizing ? (
                <ActivityIndicator color={colors.primaryText} testID="dictation-confirm-spinner" />
              ) : (
                <Feather name="check" size={24} color={colors.primaryText} />
              )}
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

/**
 * Loudness over time, newest on the right. These bars show input LEVEL only —
 * expo-speech-recognition exposes a volume value, not frequency (FFT) data,
 * so this is not a spectrum. Flat and dimmed when not listening.
 */
function VoiceLevelBars({ levels, active }: { levels: number[]; active: boolean }) {
  const styles = useStyles();
  const recent = levels.slice(-VOLUME_BAR_COUNT);
  const padded = [...new Array<number>(Math.max(0, VOLUME_BAR_COUNT - recent.length)).fill(0), ...recent];
  return (
    <View
      style={[styles.bars, !active && styles.barsInactive]}
      accessible
      accessibilityLabel={active ? 'Voice level' : 'Voice level, not listening'}
      testID="dictation-bars"
    >
      {padded.map((level, index) => (
        <VoiceBar key={index} level={active ? level : 0} />
      ))}
    </View>
  );
}

function VoiceBar({ level }: { level: number }) {
  const styles = useStyles();
  const value = useSharedValue(level);
  useEffect(() => {
    value.value = withTiming(level, { duration: 120 });
  }, [level, value]);
  const animatedStyle = useAnimatedStyle(() => ({
    height: BAR_MIN_HEIGHT + value.value * (BARS_HEIGHT - BAR_MIN_HEIGHT),
  }));
  return <Animated.View style={[styles.bar, animatedStyle]} />;
}

const useStyles = makeStyles((colors) => ({
  root: { flex: 1, justifyContent: 'flex-end' },
  // Same dim as the app's other modals (HelpSupportModal).
  backdrop: { backgroundColor: 'rgba(15, 23, 42, 0.55)' },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    gap: spacing.md,
  },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: radius.pill,
    backgroundColor: colors.borderStrong,
  },
  transcript: { fontSize: 16, lineHeight: TRANSCRIPT_LINE_HEIGHT, color: colors.text },
  transcriptPlaceholder: { color: colors.placeholderText },
  hint: {
    fontSize: typography.caption.fontSize,
    lineHeight: typography.caption.lineHeight,
    color: colors.textMuted,
  },
  error: {
    fontSize: typography.caption.fontSize,
    lineHeight: typography.caption.lineHeight,
    fontWeight: '600',
    color: colors.danger,
  },
  levelRow: { width: '100%', flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  bars: {
    flex: 1,
    height: BARS_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  barsInactive: { opacity: 0.35 },
  bar: { flex: 1, borderRadius: radius.pill, backgroundColor: colors.primary },
  timer: {
    fontSize: typography.bodyBold.fontSize,
    fontWeight: typography.bodyBold.weight,
    color: colors.text,
    fontVariant: ['tabular-nums'],
  },
  buttonRow: { flexDirection: 'row', justifyContent: 'space-evenly', alignItems: 'center', paddingTop: spacing.xs },
  roundButton: {
    width: ROUND_BUTTON_SIZE,
    height: ROUND_BUTTON_SIZE,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelButton: { backgroundColor: colors.danger },
  neutralButton: { backgroundColor: colors.surfaceAlt, borderWidth: 1, borderColor: colors.border },
  confirmButton: { backgroundColor: colors.primary },
  pressed: { opacity: 0.75 },
  disabled: { opacity: 0.5 },
}));
