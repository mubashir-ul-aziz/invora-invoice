import { Feather } from '@expo/vector-icons';
import React, { useRef, useState } from 'react';
import { ActivityIndicator, Alert, Linking } from 'react-native';

import { PressableScale } from '@/components/shared/PressableScale';
import { isDictationSupported, useDictation } from '@/lib/speech/useDictation';
import { toast } from '@/state/toastStore';
import { MIN_TOUCH_TARGET, radius } from '@/theme/colors';
import { makeStyles, useTheme } from '@/theme/theme';

import { DictationSheet } from './DictationSheet';

export const EMPTY_DICTATION_MESSAGE = 'Didn’t catch that — please speak in English.';

interface Props {
  value: string;
  onChange: (text: string) => void;
  disabled?: boolean;
  maxLength?: number;
  testID?: string;
  accessibilityLabel?: string;
}

/**
 * Appends dictated text to `value`, adding one space when `value` is not
 * empty and doesn't already end in whitespace. Cut to `maxLength` if given.
 */
export function appendDictation(value: string, dictated: string, maxLength?: number): { text: string; truncated: boolean } {
  const separator = value.length > 0 && !/\s$/.test(value) ? ' ' : '';
  const combined = `${value}${separator}${dictated}`;
  if (maxLength !== undefined && combined.length > maxLength) {
    return { text: combined.slice(0, Math.max(maxLength, value.length)), truncated: true };
  }
  return { text: combined, truncated: false };
}

/**
 * Mic button that dictates into a text field: drop
 * `<DictationButton value={value} onChange={onChange} />` next to any input.
 * It owns the recognizer (`useDictation`) and the bottom sheet; on ✓ it
 * appends the transcript through `onChange`, on ✕ it changes nothing.
 * Renders nothing on web or when the device has no speech recognizer.
 */
export function DictationButton(props: Props) {
  // Checked once: support doesn't change while the screen is open.
  const [supported] = useState(isDictationSupported);
  if (!supported) {
    return null;
  }
  return <DictationButtonInner {...props} />;
}

function DictationButtonInner({
  value,
  onChange,
  disabled,
  maxLength,
  testID = 'dictation-button',
  accessibilityLabel = 'Dictate with your voice',
}: Props) {
  const { colors } = useTheme();
  const styles = useStyles();
  const dictation = useDictation();
  const [open, setOpen] = useState(false);
  // `confirm` is async — read the field's value at insert time, not at tap time.
  const valueRef = useRef(value);
  valueRef.current = value;

  const requesting = dictation.state === 'requesting';

  const handlePress = async () => {
    if (open || requesting) {
      return;
    }
    const result = await dictation.start();
    if (result === 'started') {
      setOpen(true);
      return;
    }
    if (result === 'permission-denied') {
      Alert.alert(
        'Microphone access needed',
        'To dictate, allow Metriqo to use the microphone and speech recognition in Settings.',
        [
          { text: 'Not now', style: 'cancel' },
          { text: 'Open Settings', onPress: () => void Linking.openSettings() },
        ],
      );
      return;
    }
    toast.error('Dictation couldn’t start. Please try again.');
  };

  const handleCancel = () => {
    dictation.cancel();
    setOpen(false);
  };

  const handleTogglePause = () => {
    if (dictation.state === 'paused') {
      void dictation.resume();
    } else {
      dictation.pause();
    }
  };

  const confirmingRef = useRef(false);
  const handleConfirm = async () => {
    if (confirmingRef.current) {
      return;
    }
    confirmingRef.current = true;
    const dictated = await dictation.confirm().finally(() => {
      confirmingRef.current = false;
    });
    setOpen(false);
    if (!dictated) {
      toast.info(EMPTY_DICTATION_MESSAGE);
      return;
    }
    const current = valueRef.current ?? '';
    const { text, truncated } = appendDictation(current, dictated, maxLength);
    if (text !== current) {
      onChange(text);
    }
    if (truncated) {
      toast.info(`Only part of what you said fit — this field holds up to ${maxLength} characters.`);
    }
  };

  return (
    <>
      <PressableScale
        onPress={handlePress}
        disabled={disabled || requesting}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        accessibilityState={{ disabled: !!disabled || requesting, busy: requesting }}
        testID={testID}
        style={({ pressed }) => [styles.button, (disabled || requesting) && styles.disabled, pressed && styles.pressed]}
      >
        {requesting ? (
          <ActivityIndicator size="small" color={colors.primary} />
        ) : (
          <Feather name="mic" size={20} color={colors.primary} />
        )}
      </PressableScale>
      <DictationSheet
        visible={open}
        state={dictation.state}
        transcript={dictation.transcript}
        volumeHistory={dictation.volumeHistory}
        elapsedMs={dictation.elapsedMs}
        tooFar={dictation.tooFar}
        errorMessage={dictation.error?.message}
        notice={dictation.notice}
        onCancel={handleCancel}
        onTogglePause={handleTogglePause}
        onConfirm={() => void handleConfirm()}
      />
    </>
  );
}

const useStyles = makeStyles((colors) => ({
  button: {
    width: MIN_TOUCH_TARGET,
    height: MIN_TOUCH_TARGET,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primarySurface,
  },
  pressed: { opacity: 0.75 },
  disabled: { opacity: 0.5 },
}));
