import React, { useState } from 'react';
import { View } from 'react-native';

import { ActionButton } from '@/components/businessCard/ActionButton';
import { makeStyles } from '@/theme/theme';

import { PinPad } from './PinPad';

interface Props {
  /** Whether a forgotten PIN can be reset with the phone's own security; decides which warning is shown. */
  canReset: boolean;
  /** Saves the PIN. Only called once both entries match. */
  onSave: (pin: string) => Promise<void>;
  onCancel: () => void;
}

/** Choose a new 4-digit PIN: enter it, then enter it again. Nothing is saved unless the two match. */
export function PinSetup({ canReset, onSave, onCancel }: Props) {
  const styles = useStyles();
  const [first, setFirst] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const onComplete = async (pin: string) => {
    if (first === null) {
      setFirst(pin);
      setError(null);
      return;
    }
    if (pin !== first) {
      setFirst(null);
      setError("The PINs didn't match. Start again.");
      return;
    }
    try {
      await onSave(pin);
    } catch {
      setFirst(null);
      setError("Your PIN couldn't be saved. Please try again.");
    }
  };

  return (
    <View style={styles.container} testID="pin-setup">
      <PinPad
        title={first === null ? 'Choose a 4-digit PIN' : 'Enter the PIN again'}
        subtitle={
          canReset
            ? "If you forget this PIN, you can reset it with your phone's screen lock."
            : "Remember this PIN. Your phone has no screen lock, so a forgotten PIN can't be reset and you would lose access to your data."
        }
        error={error}
        onComplete={onComplete}
      />
      <ActionButton label="Cancel" variant="text" onPress={onCancel} testID="pin-setup-cancel" />
    </View>
  );
}

const useStyles = makeStyles(() => ({
  container: { alignItems: 'center', gap: 12 },
}));
