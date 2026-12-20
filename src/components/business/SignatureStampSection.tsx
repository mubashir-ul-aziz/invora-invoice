import { Feather } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import React, { useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import { Text } from '@/components/shared/ScaledText';

import { toast } from '@/state/toastStore';
import { makeStyles, useTheme } from '@/theme/theme';

import { BrandImage } from './BrandImage';
import { SignaturePad } from './SignaturePad';

interface Props {
  signatureUri: string | null;
  stampUri: string | null;
  onChangeSignature: (uri: string | null) => void;
  onChangeStamp: (uri: string | null) => void;
  /** Shown at the end of the card — the name and title printed under the signature line. */
  children?: React.ReactNode;
}

/** Opens the photo library; resolves to the picked image's uri, or null when cancelled or not allowed. */
async function pickImage(purpose: string, options: ImagePicker.ImagePickerOptions): Promise<string | null> {
  const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) {
    toast.error({ title: 'Permission needed', message: `Allow photo library access to add your ${purpose}.` });
    return null;
  }
  const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8, ...options });
  return !result.canceled && result.assets[0] ? result.assets[0].uri : null;
}

/**
 * The Edit Business "Signature & Stamp" card: the owner's signature (drawn on screen or uploaded as a photo) and
 * the company stamp (uploaded as a photo), both printed at the bottom of every invoice PDF. Saved with the rest of
 * the form; nothing is written until Save.
 */
export function SignatureStampSection({ signatureUri, stampUri, onChangeSignature, onChangeStamp, children }: Props) {
  const { colors } = useTheme();
  const styles = useStyles();
  const [padOpen, setPadOpen] = useState(false);

  const uploadSignature = async () => {
    // A signature is wide, but iOS can only crop to a square, so it is cropped only where the crop is free (Android).
    const uri = await pickImage('signature', { allowsEditing: Platform.OS === 'android' });
    if (uri) onChangeSignature(uri);
  };

  const uploadStamp = async () => {
    const uri = await pickImage('company stamp', { allowsEditing: true, aspect: [1, 1] });
    if (uri) onChangeStamp(uri);
  };

  return (
    <View style={styles.card} testID="signature-stamp-section">
      <View style={styles.cardHeaderRow}>
        <Feather name="edit-3" size={16} color={colors.primary} />
        <Text style={styles.cardTitle}>Signature &amp; Stamp</Text>
      </View>
      <Text style={styles.sectionHint}>Printed at the bottom of your invoices, above the signature line.</Text>

      {/* Signature */}
      <Text style={styles.label}>Signature</Text>
      <View style={[styles.previewBox, styles.signatureBox]}>
        {signatureUri ? (
          <BrandImage
            uri={signatureUri}
            style={styles.signatureImage}
            testID="signature-preview"
            accessibilityLabel="Your signature"
          />
        ) : (
          <Text style={styles.placeholder} testID="signature-placeholder">
            No signature yet
          </Text>
        )}
      </View>
      <View style={styles.actionRow}>
        <ActionButton icon="pen-tool" label="Draw" onPress={() => setPadOpen(true)} testID="signature-draw" />
        <ActionButton icon="image" label="Upload photo" onPress={uploadSignature} testID="signature-upload" />
        {!!signatureUri && (
          <ActionButton icon="trash-2" label="Remove" danger onPress={() => onChangeSignature(null)} testID="signature-remove" />
        )}
      </View>

      {/* Stamp */}
      <Text style={styles.label}>Company stamp</Text>
      <View style={styles.stampRow}>
        <View style={[styles.previewBox, styles.stampBox]}>
          {stampUri ? (
            <BrandImage uri={stampUri} style={styles.stampImage} testID="stamp-preview" accessibilityLabel="Your company stamp" />
          ) : (
            <Feather name="award" size={26} color={colors.textFaint} testID="stamp-placeholder" />
          )}
        </View>
        <View style={styles.stampActions}>
          <ActionButton icon="image" label={stampUri ? 'Change stamp' : 'Upload stamp'} onPress={uploadStamp} testID="stamp-upload" />
          {!!stampUri && (
            <ActionButton icon="trash-2" label="Remove" danger onPress={() => onChangeStamp(null)} testID="stamp-remove" />
          )}
        </View>
      </View>
      <Text style={styles.tip}>
        Tip: stamp or sign on plain white paper and photograph it in good light. The white paper blends into the
        invoice page.
      </Text>
      {children ? <View style={styles.fields}>{children}</View> : null}

      <SignaturePad
        visible={padOpen}
        onCancel={() => setPadOpen(false)}
        onDone={(uri) => {
          setPadOpen(false);
          onChangeSignature(uri);
        }}
      />
    </View>
  );
}

function ActionButton({
  icon,
  label,
  onPress,
  danger,
  testID,
}: {
  icon: React.ComponentProps<typeof Feather>['name'];
  label: string;
  onPress: () => void;
  danger?: boolean;
  testID: string;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  const color = danger ? colors.danger : colors.primary;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      testID={testID}
      style={({ pressed }) => [styles.actionButton, pressed && styles.pressed]}
    >
      <Feather name={icon} size={14} color={color} />
      <Text style={[styles.actionLabel, { color }]}>{label}</Text>
    </Pressable>
  );
}

const useStyles = makeStyles((colors) => ({
  card: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: 16,
    gap: 10,
    shadowColor: '#000',
    shadowOpacity: 0.04,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  cardHeaderRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cardTitle: { fontSize: 16, fontWeight: '700', color: colors.text },
  sectionHint: { fontSize: 12, color: colors.textMuted, marginTop: -4 },
  label: { fontSize: 13, fontWeight: '600', color: colors.text, marginTop: 4 },
  // White like the paper the image will be printed on, in light and dark mode.
  previewBox: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  signatureBox: { height: 96, padding: 8 },
  signatureImage: { width: '100%', height: '100%' },
  placeholder: { fontSize: 13, color: '#94A0B8' },
  stampRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  stampBox: { width: 96, height: 96, padding: 6 },
  stampImage: { width: '100%', height: '100%' },
  stampActions: { flex: 1, gap: 8, alignItems: 'flex-start' },
  actionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  actionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
  },
  actionLabel: { fontSize: 13, fontWeight: '600' },
  pressed: { opacity: 0.6 },
  tip: { fontSize: 11, color: colors.textMuted },
  fields: { gap: 14, marginTop: 6 },
}));
