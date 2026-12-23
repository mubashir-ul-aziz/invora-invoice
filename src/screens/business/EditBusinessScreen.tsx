import { Feather } from '@expo/vector-icons';
import { zodResolver } from '@hookform/resolvers/zod';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import React, { useEffect } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { View } from 'react-native';
import { Text } from '@/components/shared/ScaledText';

import { CurrencyField } from '@/components/business/CurrencyField';
import { SignatureStampSection } from '@/components/business/SignatureStampSection';
import { ActionButton } from '@/components/businessCard/ActionButton';
import { FormField } from '@/components/businessCard/FormField';
import { LogoPicker } from '@/components/businessCard/LogoPicker';
import { BottomActionBar } from '@/components/shared/BottomActionBar';
import { KeyboardAvoidingScreen } from '@/components/shared/KeyboardAvoidingScreen';
import {
  businessFormSchema,
  businessFormToCardInput,
  businessFormToProfileInput,
  businessToFormDefaults,
  type BusinessFormOutput,
  type BusinessFormValues,
} from '@/domain/business/combinedForm';
import { SIGNATORY_TEXT_MAX_LENGTH } from '@/domain/business/signature';
import { previewNextInvoiceNumber } from '@/domain/business/types';
import type { RootStackParamList } from '@/navigation/types';
import { useBusinessCardStore } from '@/state/businessCardStore';
import { useBusinessProfileStore } from '@/state/businessProfileStore';
import { toast } from '@/state/toastStore';
import { makeStyles, useTheme } from '@/theme/theme';

// Reached from both routes `RootNavigator` points at this component — see
// its doc comment on why there are two.
type Props = NativeStackScreenProps<RootStackParamList, 'EditBusiness' | 'EditBusinessCard'>;

/**
 * The single "Business" form: business info (Business Settings' view) and
 * Digital Business Card info (owner, social links) are two feature-shaped
 * slices of the same underlying `business` row (see
 * `domain/business/types.ts`), so they're edited here together and saved
 * with one Save action instead of two near-duplicate screens. Reached from
 * both the Business screen ("Business profile") and the Digital Card screen
 * ("Edit card") — see `RootNavigator`, which points both the `EditBusiness`
 * and `EditBusinessCard` routes at this same component.
 *
 * Restyled to match the Stitch "Business Details" design's card sections —
 * Brand Identity & Logo, Business Details, Financial & Tax, Social Links &
 * Maps — with every existing field/testID unchanged.
 */
export function EditBusinessScreen({ navigation, route }: Props) {
  const { colors } = useTheme();
  const styles = useStyles();
  // H-01: this form saves *both* slices of the business row, so it must never
  // start from an unloaded store — saving from `card = null` wrote a blank
  // owner name and emptied the social links. It is opened directly from
  // Settings → Business profile, Business Settings and the "add your
  // business details first" redirect, none of which load the card store, so
  // any store that hasn't been loaded yet (or failed to) is loaded here, and
  // Save stays disabled until both are ready. A store that's already loaded
  // (e.g. by the Business hub the user came from) isn't re-fetched.
  const profileStore = useBusinessProfileStore();
  const cardStore = useBusinessCardStore();
  const bothLoaded = profileStore.status === 'ready' && cardStore.status === 'ready';

  useEffect(() => {
    if (profileStore.status === 'idle' || profileStore.status === 'error') {
      profileStore.load();
    }
    if (cardStore.status === 'idle' || cardStore.status === 'error') {
      cardStore.load();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const {
    control,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<BusinessFormValues, unknown, BusinessFormOutput>({
    resolver: zodResolver(businessFormSchema),
    defaultValues: businessToFormDefaults(profileStore.profile, cardStore.card),
  });

  // Re-seed the form once both slices finish loading (defaultValues above
  // only apply on first mount).
  useEffect(() => {
    if (bothLoaded) {
      reset(businessToFormDefaults(profileStore.profile, cardStore.card));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bothLoaded]);

  const isSaving = isSubmitting || profileStore.status === 'saving' || cardStore.status === 'saving';

  const onSubmit = handleSubmit(async (values) => {
    if (!bothLoaded) {
      // Never save over data that hasn't been read yet (H-01).
      return;
    }
    try {
      // Sequential, not Promise.all: both writes target the same row, and
      // the first save is what creates it when this is a brand-new
      // business — a concurrent insert from the second save would race it.
      await profileStore.save(businessFormToProfileInput(values));
      await cardStore.save(businessFormToCardInput(values));
      toast.success('Business details saved');
      navigation.goBack();
      // Set only when this form was opened to set up the business before a first invoice.
      route?.params?.onSaved?.();
    } catch {
      toast.error({ title: "Couldn't save", message: 'Your changes could not be saved. Please try again.' });
    }
  });

  return (
    <KeyboardAvoidingScreen
      style={styles.screen}
      contentContainerStyle={styles.content}
      testID="edit-business-screen"
      footer={
        <BottomActionBar
          primary={{
            label: isSaving ? 'Saving…' : bothLoaded ? 'Save Changes' : 'Loading…',
            icon: 'check',
            onPress: onSubmit,
            disabled: isSaving || !bothLoaded,
            testID: 'save-business',
          }}
        />
      }
    >
      {/* Brand Identity & Logo */}
      <View style={styles.card}>
        <Controller
          control={control}
          name="logoUri"
          render={({ field: { value, onChange } }) => (
            <LogoPicker logoUri={value || null} onChange={(uri) => onChange(uri ?? '')} />
          )}
        />
      </View>

      {/* Business Details */}
      <View style={styles.card}>
        <View style={styles.cardHeaderRow}>
          <Feather name="briefcase" size={16} color={colors.primary} />
          <Text style={styles.cardTitle}>Business Details</Text>
        </View>
        <Field name="businessName" label="Business Name *" control={control} errors={errors} />
        <Field name="ownerName" label="Owner / Contact Name" control={control} errors={errors} />
        <Field
          name="phone"
          label="Phone"
          control={control}
          errors={errors}
          keyboardType="phone-pad"
        />
        <Field
          name="email"
          label="Email Address"
          control={control}
          errors={errors}
          keyboardType="email-address"
          autoCapitalize="none"
        />
        <Field
          name="website"
          label="Website"
          control={control}
          errors={errors}
          autoCapitalize="none"
          keyboardType="url"
        />
        <Field name="address" label="Business Address" control={control} errors={errors} multiline />
      </View>

      {/* Financial & Tax */}
      <View style={styles.card}>
        <View style={styles.cardHeaderRow}>
          <Feather name="credit-card" size={16} color={colors.primary} />
          <Text style={styles.cardTitle}>Financial &amp; Tax</Text>
        </View>
        <Controller
          control={control}
          name="currency"
          render={({ field: { value, onChange } }) => (
            <CurrencyField
              label="Base Currency"
              value={typeof value === 'string' ? value : ''}
              onChange={onChange}
              error={errors.currency?.message}
              testID="field-currency"
            />
          )}
        />
        <Field name="taxId" label="Tax / VAT Number" control={control} errors={errors} />
        <Field name="invoicePrefix" label="Invoice Prefix" control={control} errors={errors} />
        {/*
          Read-only, not an editable input: the invoice sequence is reserved
          and advanced exclusively by `BusinessRepository.reserveNextInvoiceNumber()`
          at invoice-creation time (see `domain/business/types.ts`'s doc
          comment on `formatNextInvoiceNumber`) — nothing in the app is allowed
          to change it by hand, so this field is shown for visibility only.
        */}
        <View style={styles.readOnlyRow}>
          <Text style={styles.readOnlyLabel}>Next invoice number</Text>
          <Text style={styles.readOnlyValue} testID="field-nextInvoiceNumber">
            {previewNextInvoiceNumber(
              profileStore.profile?.invoicePrefix ?? 'INV-',
              profileStore.profile?.nextInvoiceNumber ?? 1,
            )}
          </Text>
        </View>
      </View>

      {/* Payment Methods: managed on their own screen (bank, wallet, PayPal, payment link). */}
      <View style={styles.card}>
        <View style={styles.cardHeaderRow}>
          <Feather name="dollar-sign" size={16} color={colors.primary} />
          <Text style={styles.cardTitle}>Payment Methods</Text>
        </View>
        <Text style={styles.sectionHint}>
          Bank accounts, mobile wallets, PayPal and payment links, shown on your invoices so clients know how to pay.
        </Text>
        <ActionButton
          label="Manage payment methods"
          icon="credit-card"
          onPress={() => navigation.navigate('PaymentMethods')}
          testID="action-payment-methods"
        />
      </View>

      {/* Signature & Stamp (printed at the bottom of invoice PDFs) */}
      <Controller
        control={control}
        name="signatureUri"
        render={({ field: signature }) => (
          <Controller
            control={control}
            name="stampUri"
            render={({ field: stamp }) => (
              <SignatureStampSection
                signatureUri={signature.value || null}
                stampUri={stamp.value || null}
                onChangeSignature={(uri) => signature.onChange(uri ?? '')}
                onChangeStamp={(uri) => stamp.onChange(uri ?? '')}
              >
                <Field
                  name="signatoryName"
                  label="Name under signature"
                  control={control}
                  errors={errors}
                  maxLength={SIGNATORY_TEXT_MAX_LENGTH}
                  placeholder="e.g. Ali Khan"
                />
                <Field
                  name="signatoryTitle"
                  label="Title under signature"
                  control={control}
                  errors={errors}
                  maxLength={SIGNATORY_TEXT_MAX_LENGTH}
                  placeholder="Default: Authorized Signature"
                />
              </SignatureStampSection>
            )}
          />
        )}
      />

      {/* Social Links & Maps */}
      <View style={styles.card}>
        <View style={styles.cardHeaderRow}>
          <Feather name="share-2" size={16} color={colors.primary} />
          <Text style={styles.cardTitle}>Social Links &amp; Maps</Text>
        </View>
        <Text style={styles.sectionHint}>
          Shown on the back of your digital business card, along with a QR code.
        </Text>
        <Field
          name="whatsapp"
          label="WhatsApp Business"
          control={control}
          errors={errors}
          keyboardType="phone-pad"
          placeholder="+44 ..."
        />
        <Field
          name="facebook"
          label="Facebook Page"
          control={control}
          errors={errors}
          autoCapitalize="none"
          placeholder="facebook.com/page"
        />
        <Field
          name="instagram"
          label="Instagram URL"
          control={control}
          errors={errors}
          autoCapitalize="none"
          placeholder="https://instagram.com/username"
        />
        <Field
          name="googleMapsUrl"
          label="Google Maps Location"
          control={control}
          errors={errors}
          autoCapitalize="none"
          placeholder="maps.google.com/..."
        />
      </View>
    </KeyboardAvoidingScreen>
  );
}

/** Local helper to cut down on per-field Controller boilerplate above. */
function Field({
  name,
  label,
  control,
  errors,
  ...inputProps
}: {
  name: keyof BusinessFormValues;
  label: string;
  control: ReturnType<typeof useForm<BusinessFormValues>>['control'];
  errors: Record<string, { message?: string } | undefined>;
} & React.ComponentProps<typeof FormField>) {
  return (
    <Controller
      control={control}
      name={name}
      render={({ field: { value, onChange, onBlur } }) => (
        <FormField
          {...inputProps}
          label={label}
          value={typeof value === 'string' ? value : String(value ?? '')}
          onChangeText={onChange}
          onBlur={onBlur}
          error={errors[name]?.message}
          testID={`field-${name}`}
        />
      )}
    />
  );
}

const useStyles = makeStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: 16, gap: 14, paddingBottom: 40 },

  card: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: 16,
    gap: 14,
    shadowColor: '#000',
    shadowOpacity: 0.04,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  cardHeaderRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cardTitle: { fontSize: 16, fontWeight: '700', color: colors.text },

  sectionHint: { fontSize: 12, color: colors.textMuted, marginTop: -6 },

  readOnlyRow: { gap: 2 },
  readOnlyLabel: { fontSize: 13, fontWeight: '600', color: colors.text },
  readOnlyValue: { fontSize: 15, color: colors.textMuted },
}));
