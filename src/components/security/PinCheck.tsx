import React, { useEffect, useState } from 'react';
import { View } from 'react-native';

import { ActionButton } from '@/components/businessCard/ActionButton';
import { useSecurityStore } from '@/state/securityStore';
import { makeStyles } from '@/theme/theme';

import { PinPad } from './PinPad';

interface Props {
  title: string;
  onSuccess: () => void | Promise<void>;
  /** The user proved who they are with the phone's own security instead. "Forgot PIN?" only shows when the phone has a screen lock. */
  onForgotVerified: () => void | Promise<void>;
  onCancel?: () => void;
}

function formatWait(ms: number): string {
  const seconds = Math.ceil(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

/** Asks for the current Metriqo PIN, with the wait after too many wrong tries and the "Forgot PIN?" way out. */
export function PinCheck({ title, onSuccess, onForgotVerified, onCancel }: Props) {
  const styles = useStyles();
  const { deviceSecurityAvailable, verifyPin, getPinWaitMs, authenticateWithDevice } = useSecurityStore();
  const [error, setError] = useState<string | null>(null);
  const [waitMs, setWaitMs] = useState(0);
  const waiting = waitMs > 0;

  // A wait survives closing and reopening the app.
  useEffect(() => {
    getPinWaitMs().then(setWaitMs, () => undefined);
  }, [getPinWaitMs]);

  // Re-read from the saved end time, so the countdown is right after the app was in the background.
  useEffect(() => {
    if (!waiting) {
      return;
    }
    const timer = setInterval(() => {
      getPinWaitMs().then(setWaitMs, () => undefined);
    }, 1000);
    return () => clearInterval(timer);
  }, [waiting, getPinWaitMs]);

  const onComplete = async (pin: string) => {
    try {
      const result = await verifyPin(pin);
      if (result.status === 'ok') {
        setError(null);
        await onSuccess();
        return;
      }
      setWaitMs(result.waitMs);
      setError('Wrong PIN. Try again.');
    } catch {
      setError('Something went wrong. Please try again.');
    }
  };

  const onForgot = async () => {
    if (await authenticateWithDevice('Reset your Metriqo PIN')) {
      try {
        await onForgotVerified();
      } catch {
        setError('Something went wrong. Please try again.');
      }
    }
  };

  return (
    <View style={styles.container} testID="pin-check">
      <PinPad
        title={title}
        error={waiting ? `Too many wrong PINs. Try again in ${formatWait(waitMs)}.` : error}
        disabled={waiting}
        onComplete={onComplete}
      />
      {deviceSecurityAvailable && (
        <ActionButton label="Forgot PIN?" variant="text" onPress={onForgot} testID="pin-forgot" />
      )}
      {!!onCancel && <ActionButton label="Cancel" variant="text" onPress={onCancel} testID="pin-check-cancel" />}
    </View>
  );
}

const useStyles = makeStyles(() => ({
  container: { alignItems: 'center', gap: 12 },
}));
