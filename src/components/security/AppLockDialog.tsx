import { Feather } from '@expo/vector-icons';
import React, { useState } from 'react';
import { ScrollView, View } from 'react-native';

import { ActionButton } from '@/components/businessCard/ActionButton';
import { OverlayModal } from '@/components/shared/OverlayModal';
import { PressableScale } from '@/components/shared/PressableScale';
import { Text } from '@/components/shared/ScaledText';
import { useSecurityStore } from '@/state/securityStore';
import { toast } from '@/state/toastStore';
import { radius, spacing } from '@/theme/colors';
import { surfaces } from '@/theme/surfaces';
import { makeStyles, useTheme } from '@/theme/theme';

import { PinCheck } from './PinCheck';
import { PinSetup } from './PinSetup';

interface Props {
  /** `turn-on` — choose Metriqo PIN or phone security. `turn-off` — enter the current PIN first. */
  mode: 'turn-on' | 'turn-off';
  onClose: () => void;
}

interface DialogProps {
  /** Null keeps the dialog closed. */
  mode: Props['mode'] | null;
  onClose: () => void;
}

/** Turning App Lock on or off from the Security screen. App Lock only turns on after the chosen way to unlock has worked once. */
export function AppLockDialog({ mode, onClose }: DialogProps) {
  const styles = useStyles();
  return (
    <OverlayModal
      visible={!!mode}
      onClose={onClose}
      variant="dialog"
      backdropColor="rgba(15, 23, 42, 0.55)"
      dismissOnBackdrop={false}
      contentStyle={styles.dialogArea}
      testID="app-lock-dialog"
    >
      {!!mode && <AppLockDialogCard mode={mode} onClose={onClose} />}
    </OverlayModal>
  );
}

/** Separate from the overlay so each opening starts fresh, on the first step with no error. */
function AppLockDialogCard({ mode, onClose }: Props) {
  const styles = useStyles();
  const { deviceSecurityAvailable, enableWithPin, enableWithDevice, disableLock } = useSecurityStore();
  const [choosingPin, setChoosingPin] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const usePhoneSecurity = async () => {
    setBusy(true);
    setError(null);
    try {
      if (await enableWithDevice()) {
        onClose();
        toast.success('App Lock is on');
      } else {
        setError("Your phone's unlock didn't work, so App Lock is still off. Try again or use a Metriqo PIN.");
      }
    } catch {
      setError('App Lock could not be turned on. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const turnOff = async () => {
    await disableLock();
    onClose();
    toast.success('App Lock is off');
  };

  return (
    <View style={styles.card}>
      <ScrollView contentContainerStyle={styles.content} bounces={false}>
        {mode === 'turn-off' ? (
          <PinCheck
            title="Enter your PIN to turn off App Lock"
            onSuccess={turnOff}
            onForgotVerified={turnOff}
            onCancel={onClose}
          />
        ) : choosingPin ? (
          <PinSetup
            canReset={deviceSecurityAvailable}
            onSave={async (pin) => {
              await enableWithPin(pin);
              onClose();
              toast.success('App Lock is on');
            }}
            onCancel={() => setChoosingPin(false)}
          />
        ) : (
          <>
            <Text style={styles.title} accessibilityRole="header">
              How do you want to unlock Metriqo?
            </Text>
            <MethodOption
              icon="hash"
              label="Metriqo PIN"
              description="A 4-digit PIN only for this app"
              disabled={busy}
              onPress={() => setChoosingPin(true)}
              testID="lock-method-pin"
            />
            <MethodOption
              icon="smartphone"
              label="Phone security"
              description={
                deviceSecurityAvailable
                  ? "Your phone's own PIN, pattern, password, fingerprint or face"
                  : 'Not available: this phone has no screen lock'
              }
              disabled={busy || !deviceSecurityAvailable}
              onPress={usePhoneSecurity}
              testID="lock-method-device"
            />
            {!!error && (
              <Text style={styles.error} accessibilityLiveRegion="polite" testID="app-lock-dialog-error">
                {error}
              </Text>
            )}
            <ActionButton label="Cancel" variant="text" onPress={onClose} testID="app-lock-dialog-cancel" />
          </>
        )}
      </ScrollView>
    </View>
  );
}

interface MethodOptionProps {
  icon: React.ComponentProps<typeof Feather>['name'];
  label: string;
  description: string;
  disabled: boolean;
  onPress: () => void;
  testID: string;
}

function MethodOption({ icon, label, description, disabled, onPress, testID }: MethodOptionProps) {
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={`${label}. ${description}`}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      testID={testID}
      style={({ pressed }) => [styles.option, disabled && styles.optionDisabled, pressed && styles.pressed]}
    >
      <Feather name={icon} size={20} color={disabled ? colors.textMuted : colors.primary} />
      <View style={styles.optionText}>
        <Text style={styles.optionLabel}>{label}</Text>
        <Text style={styles.optionDescription}>{description}</Text>
      </View>
    </PressableScale>
  );
}

const useStyles = makeStyles((colors) => ({
  dialogArea: { alignItems: 'center', padding: spacing.lg },
  card: { ...surfaces.modal(colors), width: '100%', maxWidth: 440, maxHeight: '95%' },
  content: { padding: spacing.xl, gap: spacing.md },
  title: { fontSize: 18, lineHeight: 24, fontWeight: '700', color: colors.text },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceAlt,
  },
  optionDisabled: { opacity: 0.5 },
  optionText: { flex: 1, minWidth: 0, gap: 2 },
  optionLabel: { fontSize: 15, fontWeight: '600', color: colors.text },
  optionDescription: { fontSize: 12, lineHeight: 17, color: colors.textMuted },
  error: { fontSize: 13, lineHeight: 18, color: colors.danger },
  pressed: { opacity: 0.7 },
}));
