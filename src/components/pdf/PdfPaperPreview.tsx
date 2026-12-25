import React from 'react';
import { Image, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { Text } from '@/components/shared/ScaledText';

import { BrandImage } from '@/components/business/BrandImage';
import { DEFAULT_SIGNATURE_CAPTION } from '@/domain/business/signature';
import type { InvoiceItemSnapshot } from '@/domain/invoice/types';
import { getPdfItemDetailLines, PDF_ITEM_TABLE_COLUMNS } from '@/domain/pdf/itemColumns';
import { formatDiscount, formatMoney } from '@/domain/pdf/money';
import type { InvoicePdfData } from '@/domain/pdf/types';
import { formatDisplayDate } from '@/domain/shared/dateDisplay';
import { surfaces } from '@/theme/surfaces';
import { makeStyles } from '@/theme/theme';

interface Props {
  data: InvoicePdfData;
}

/**
 * The in-app preview of the invoice PDF: the same sections, in the same order, with the same text as the generated
 * PDF (`renderInvoiceHtml`), built from the same helpers — so what the business sees here is what the customer
 * receives:
 *
 * 1. Header: logo, business name and address, phone | email | website; INVOICE, number and status.
 * 2. Bill To (name, address, contact) and Details (invoice date, due date, Tax ID).
 * 3. Line items: #, Item, Rate, Amount (`PDF_ITEM_TABLE_COLUMNS`), with each line's description, measurement and
 *    discount/tax inside the Item cell (`getPdfItemDetailLines`) and the rate's unit ("$10.00 / m²").
 * 4. Totals, on the right: Subtotal, Discount, Tax, Total, Paid, Remaining (or Overpaid).
 * 5. How to Pay: one full-width card per payment method, with a QR code per payment link.
 * 6. Payment History, full width.
 * 7. Notes and Terms side by side in two equal columns; only one set = full width, neither = left out.
 * 8. Signature and/or stamp above a line, with the signatory's name and title, only when the business set them.
 *
 * It shows the layout, not each template's fonts and colours; "Preview PDF" opens the real file.
 */
export function PdfPaperPreview({ data }: Props) {
  const styles = useStyles();
  const money = (amount: number) => formatMoney(amount, data.currency);
  const detailLines = getPdfItemDetailLines(data.fieldConfig, data.items, data.currency);
  const businessContact = [data.business.phone, data.business.email, data.business.website].filter((v): v is string => !!v);
  const customerContact = [data.customer.phone, data.customer.email, data.customer.website].filter((v): v is string => !!v);

  return (
    <View style={styles.paper} testID="pdf-preview-paper">
      {/* 1. Header */}
      <View style={styles.headerRow}>
        <View style={styles.headerInfo}>
          <View style={styles.brandRow}>
            {!!data.logoDataUri && <Image source={{ uri: data.logoDataUri }} style={styles.logo} resizeMode="contain" />}
            <View style={styles.flexShrink}>
              <Text style={styles.businessName}>{data.business.businessName}</Text>
              {!!data.business.address && <Text style={styles.muted}>{data.business.address}</Text>}
            </View>
          </View>
          <ContactRow items={businessContact} testID="pdf-preview-business-contact" />
        </View>
        <View style={styles.headerInvoice}>
          <Text style={styles.invoiceTitle}>INVOICE</Text>
          <Text style={styles.invoiceNumber}>{data.invoiceNumber}</Text>
          {!!data.invoiceFlag && (
            <Text style={styles.invoiceFlag} testID="pdf-preview-invoice-flag">
              {data.invoiceFlag}
            </Text>
          )}
          <View style={styles.statusBadge}>
            <Text style={styles.statusBadgeText}>{data.statusLabel}</Text>
          </View>
        </View>
      </View>
      <View style={styles.rule} />

      {/* 2. Bill To / Details */}
      <View style={styles.twoCol}>
        <View style={styles.flexShrink}>
          <Text style={styles.sectionTitle}>Bill to</Text>
          <Text style={styles.customerName}>{data.customer.name}</Text>
          {!!data.customer.address && <Text style={styles.muted}>{data.customer.address}</Text>}
          <ContactRow items={customerContact} testID="pdf-preview-customer-contact" />
        </View>
        <View style={styles.details}>
          <Text style={[styles.sectionTitle, styles.right]}>Details</Text>
          <Text style={styles.detailsRow}>Invoice date: {formatDisplayDate(data.issueDate)}</Text>
          {!!data.dueDate && <Text style={styles.detailsRow}>Due date: {formatDisplayDate(data.dueDate)}</Text>}
          {!!data.business.taxId && (
            <Text style={styles.detailsRow} testID="pdf-preview-tax-id">
              Tax ID: {data.business.taxId}
            </Text>
          )}
        </View>
      </View>

      {/* 3. Line items */}
      <View testID="pdf-preview-items">
        <View style={[styles.itemRow, styles.itemHeaderRow]}>
          {PDF_ITEM_TABLE_COLUMNS.map((column) => (
            <Text key={column.key} style={[styles.headerCell, cellStyle(styles, column.key)]}>
              {column.label}
            </Text>
          ))}
        </View>
        {data.items.map((item, index) => (
          <ItemRow key={item.id} item={item} index={index} data={data} details={detailLines(item)} />
        ))}
      </View>

      {/* 4. Totals */}
      <View style={styles.totals} testID="pdf-preview-totals">
        <TotalRow label="Subtotal" value={money(data.totals.subtotal)} />
        {!!data.totals.discountTotal && (
          <TotalRow label="Discount" value={formatDiscount(data.totals.discountTotal, data.currency)} testID="pdf-preview-discount" />
        )}
        {!!data.totals.taxTotal && <TotalRow label="Tax" value={money(data.totals.taxTotal)} />}
        <View style={styles.totalsRule} />
        <TotalRow label="Total" value={money(data.totals.grandTotal)} emphasis />
        <TotalRow label="Paid" value={money(data.payment.amountPaid)} />
        {data.payment.overpaid > 0 ? (
          <TotalRow label="Overpaid" value={money(data.payment.overpaid)} testID="pdf-preview-overpaid" />
        ) : (
          <TotalRow label="Remaining" value={money(data.payment.remaining)} testID="pdf-preview-remaining" />
        )}
      </View>

      {/* 5. How to Pay */}
      {!!data.paymentMethods?.length && <PaymentDetails data={data} />}

      {/* 6. Payment History */}
      {data.payments.length > 0 && (
        <View style={styles.section} testID="pdf-preview-payment-history">
          <Text style={styles.sectionTitle}>Payment History</Text>
          <View style={[styles.paymentRow, styles.itemHeaderRow]}>
            <Text style={[styles.headerCell, styles.paymentDate]}>Date</Text>
            <Text style={[styles.headerCell, styles.paymentMethod]}>Method</Text>
            <Text style={[styles.headerCell, styles.paymentReference]}>Reference</Text>
            <Text style={[styles.headerCell, styles.paymentAmount]}>Amount</Text>
          </View>
          {data.payments.map((payment, index) => (
            <View key={`${payment.paymentDate}-${index}`} style={styles.paymentRow}>
              <Text style={[styles.cell, styles.paymentDate]}>{formatDisplayDate(payment.paymentDate)}</Text>
              <Text style={[styles.cell, styles.paymentMethod]}>{payment.methodLabel}</Text>
              <Text style={[styles.cell, styles.paymentReference]}>{payment.reference || '-'}</Text>
              <Text style={[styles.cell, styles.paymentAmount]}>{money(payment.amount)}</Text>
            </View>
          ))}
        </View>
      )}

      {/* 7. Notes / Terms */}
      {(!!data.notes || !!data.terms) && (
        <View style={[styles.divided, styles.notesTerms]} testID="pdf-preview-notes-terms">
          {!!data.notes && (
            <View style={styles.notesTermsColumn}>
              <Text style={styles.sectionTitle}>Notes</Text>
              <Text style={styles.body}>{data.notes}</Text>
            </View>
          )}
          {!!data.terms && (
            <View style={styles.notesTermsColumn}>
              <Text style={styles.sectionTitle}>Terms</Text>
              <Text style={styles.body}>{data.terms}</Text>
            </View>
          )}
        </View>
      )}

      {/* 8. Signature / Stamp */}
      {!!data.signature && (data.signature.signatureDataUri || data.signature.stampDataUri) && (
        <View style={styles.divided} testID="pdf-preview-signature">
          <View style={styles.signatureBlock}>
            <View style={styles.signatureMarks}>
              {!!data.signature.stampDataUri && (
                <BrandImage uri={data.signature.stampDataUri} style={styles.stampImage} testID="pdf-preview-stamp" />
              )}
              {!!data.signature.signatureDataUri && (
                <BrandImage uri={data.signature.signatureDataUri} style={styles.signatureImage} testID="pdf-preview-signature-image" />
              )}
            </View>
            <View style={styles.signatureLine}>
              {!!data.signature.name && <Text style={styles.signatoryName}>{data.signature.name}</Text>}
              <Text style={styles.muted}>{data.signature.title || DEFAULT_SIGNATURE_CAPTION}</Text>
            </View>
          </View>
        </View>
      )}
    </View>
  );
}

/**
 * The "How to Pay" section, as on the PDF: the invoice number as the payment reference, then one full-width card per
 * method with its name and "Label: value" lines, and its payment link's QR code on the right.
 */
function PaymentDetails({ data }: { data: InvoicePdfData }) {
  const styles = useStyles();
  return (
    <View style={styles.paySection} testID="pdf-preview-payment-details">
      <View style={styles.payHeading}>
        <Text style={styles.sectionTitle}>How to Pay</Text>
        <Text style={[styles.payLine, styles.payReference]}>Reference: {data.invoiceNumber}</Text>
      </View>
      {(data.paymentMethods ?? []).map((method, index) => (
        <View key={`${method.providerName}-${index}`} style={styles.payMethod} testID={`pdf-preview-payment-method-${index}`}>
          <View style={styles.payBody}>
            <Text style={styles.payProvider}>{method.providerName}</Text>
            {!!method.accountHolder && <Text style={styles.payLine}>Account Holder: {method.accountHolder}</Text>}
            {!!method.accountId && (
              <Text style={styles.payLine}>
                {method.accountIdLabel}: {method.accountId}
              </Text>
            )}
            {!!method.extraDetails && <Text style={styles.payLine}>{method.extraDetails}</Text>}
            {!!method.paymentLink && (
              <Text style={styles.payLine} numberOfLines={1}>
                Pay online: {method.paymentLink}
              </Text>
            )}
            {!!method.instructions && <Text style={[styles.payLine, styles.payInstructions]}>{method.instructions}</Text>}
          </View>
          {!!method.paymentLink && (
            <View testID={`pdf-preview-payment-qr-${index}`}>
              <QRCode value={method.paymentLink} size={48} />
            </View>
          )}
        </View>
      ))}
    </View>
  );
}

/** One line item: the same four cells as the PDF's row. */
function ItemRow({
  item,
  index,
  data,
  details,
}: {
  item: InvoiceItemSnapshot;
  index: number;
  data: InvoicePdfData;
  details: string[];
}) {
  const styles = useStyles();
  return (
    <View style={styles.itemRow} testID={`pdf-preview-line-${item.id}`}>
      {PDF_ITEM_TABLE_COLUMNS.map((column) => {
        const value = column.render(item, data.currency, index);
        if (column.key === 'itemName') {
          return (
            <View key={column.key} style={styles.itemCell}>
              <Text style={styles.itemName}>{value}</Text>
              {details.map((line, lineIndex) => (
                <Text key={lineIndex} style={styles.itemDetail}>
                  {keepSignsWithAmounts(line)}
                </Text>
              ))}
            </View>
          );
        }
        const unit = column.renderUnit?.(item, data.fieldConfig.invoiceTypeId);
        const note = column.renderNote?.(item);
        return (
          <View key={column.key} style={cellStyle(styles, column.key)}>
            <Text style={[styles.cell, column.align === 'right' && styles.right]} testID={`pdf-preview-${column.key}-${item.id}`}>
              {unit ? `${value} ${unit}` : value}
            </Text>
            {!!note && <Text style={[styles.itemDetail, styles.right]}>{note}</Text>}
          </View>
        );
      })}
    </View>
  );
}

/** Width of one "|" separator in a contact row; the row is pulled left by exactly this much (see `ContactRow`). */
const CONTACT_SEP_WIDTH = 17;

/**
 * Phone | Email | Website, wrapping like the PDF's row: every item carries its own leading "|", and the row is pulled
 * left by one separator's width inside a clipping box, so whichever item starts a line has its "|" hidden — a wrapped
 * row never starts or ends with a dangling separator. Nothing at all when every item is empty.
 */
function ContactRow({ items, testID }: { items: string[]; testID: string }) {
  const styles = useStyles();
  if (!items.length) return null;
  return (
    <View style={styles.contactClip} testID={testID}>
      <View style={styles.contactRow}>
        {items.map((item) => (
          <View key={item} style={styles.contactItem}>
            <Text style={[styles.muted, styles.contactSep]}>|</Text>
            <Text style={[styles.muted, styles.flexShrink]}>{item}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

/** An invisible character that forbids a line break on either side of it. */
const WORD_JOINER = '\u2060';

/**
 * Glues a sign to its amount — "+$4.50", "-$10.00" — so Android never wraps between the "+" and the "$" (it did:
 * "Tax (5%) +" on one line, "$4.50" on the next). Only a sign that starts a word is glued, never a hyphen inside one.
 */
export function keepSignsWithAmounts(line: string): string {
  return line.replace(/(^|\s)([+-])(?=\S)/g, `$1$2${WORD_JOINER}`);
}

function TotalRow({ label, value, emphasis, testID }: { label: string; value: string; emphasis?: boolean; testID?: string }) {
  const styles = useStyles();
  return (
    <View style={styles.totalRow} testID={testID}>
      <Text style={[styles.totalLabel, emphasis && styles.totalEmphasis]}>{label}</Text>
      <Text style={[styles.totalValue, emphasis && styles.totalEmphasis]}>{value}</Text>
    </View>
  );
}

type Styles = ReturnType<typeof useStyles>;

function cellStyle(styles: Styles, key: (typeof PDF_ITEM_TABLE_COLUMNS)[number]['key']) {
  switch (key) {
    case 'serial':
      return styles.serialCell;
    case 'itemName':
      return styles.itemCell;
    case 'rate':
      return styles.rateCell;
    default:
      return styles.amountCell;
  }
}

const useStyles = makeStyles((colors) => ({
  paper: {
    ...surfaces.card(colors),
    width: '100%',
    padding: 16,
    gap: 12,
  },
  flexShrink: { flexShrink: 1, minWidth: 0 },
  right: { textAlign: 'right' },
  muted: { fontSize: 11, color: colors.textMuted, marginTop: 2 },
  body: { fontSize: 12, color: colors.text },

  headerRow: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  headerInfo: { flex: 1, minWidth: 0 },
  // The logo's top lines up with the business name's, however many lines the name and address take.
  brandRow: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  logo: { width: 40, height: 40, marginTop: 2 },
  contactClip: { overflow: 'hidden' },
  contactRow: { flexDirection: 'row', flexWrap: 'wrap', marginLeft: -CONTACT_SEP_WIDTH },
  contactItem: { flexDirection: 'row', maxWidth: '100%' },
  contactSep: { width: CONTACT_SEP_WIDTH, textAlign: 'center' },
  businessName: { fontSize: 15, fontWeight: '700', color: colors.text },
  headerInvoice: { alignItems: 'flex-end', maxWidth: '45%' },
  invoiceTitle: { fontSize: 15, fontWeight: '700', letterSpacing: 1, color: colors.text },
  invoiceNumber: { fontSize: 12, fontWeight: '600', color: colors.textMuted, marginTop: 2, textAlign: 'right' },
  invoiceFlag: { marginTop: 4, borderWidth: 1, borderColor: colors.primary, borderRadius: 4, paddingHorizontal: 6, paddingVertical: 1, fontSize: 11, fontWeight: '700', color: colors.primary },
  statusBadge: { marginTop: 6, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 2, backgroundColor: colors.background },
  statusBadgeText: { fontSize: 11, fontWeight: '700', color: colors.primary },
  rule: { height: 2, backgroundColor: colors.text, opacity: 0.8 },

  twoCol: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  details: { alignItems: 'flex-end', maxWidth: '50%' },
  detailsRow: { fontSize: 12, color: colors.text, marginTop: 2, textAlign: 'right' },
  sectionTitle: { fontSize: 11, fontWeight: '700', color: colors.textMuted, textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: 4 },
  customerName: { fontSize: 13, fontWeight: '700', color: colors.text },
  section: { gap: 2 },
  // The light line above Notes/Terms and above the signature, as on the PDF.
  divided: { borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 12 },
  notesTerms: { flexDirection: 'row', gap: 10, width: '100%' },
  notesTermsColumn: { flex: 1, minWidth: 0, gap: 2 },
  signatureBlock: { alignSelf: 'flex-end', width: 180, alignItems: 'center' },
  signatureMarks: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', gap: 8 },
  signatureImage: { width: 120, height: 44 },
  stampImage: { width: 60, height: 60 },
  signatureLine: { alignSelf: 'stretch', alignItems: 'center', borderTopWidth: 1, borderTopColor: '#333333', marginTop: 4, paddingTop: 2 },
  signatoryName: { fontSize: 12, fontWeight: '700', color: colors.text },

  itemRow: { flexDirection: 'row', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.border, gap: 6 },
  itemHeaderRow: { paddingVertical: 6, borderBottomWidth: 1.5 },
  headerCell: { fontSize: 11, fontWeight: '700', color: colors.textMuted },
  cell: { fontSize: 12, color: colors.text },
  serialCell: { width: 22, alignItems: 'center', textAlign: 'center' },
  itemCell: { flex: 1, minWidth: 0 },
  rateCell: { maxWidth: '30%', alignItems: 'flex-end', textAlign: 'right' },
  amountCell: { minWidth: 64, alignItems: 'flex-end', textAlign: 'right' },
  itemName: { fontSize: 13, fontWeight: '600', color: colors.text },
  itemDetail: { fontSize: 11, color: colors.textMuted, marginTop: 1 },

  paySection: { gap: 8 },
  payHeading: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  payMethod: { flexDirection: 'row', justifyContent: 'space-between', gap: 8, borderWidth: 1, borderColor: colors.border, borderRadius: 8, padding: 8 },
  payBody: { flex: 1, minWidth: 0, gap: 2 },
  payProvider: { fontSize: 12, fontWeight: '700', color: colors.text },
  payLine: { fontSize: 11, color: colors.text },
  payInstructions: { color: colors.textMuted, fontStyle: 'italic' },
  payReference: { flexShrink: 1, fontWeight: '600', textAlign: 'right' },
  totals: { alignSelf: 'flex-end', minWidth: '60%', gap: 4 },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 16 },
  totalLabel: { fontSize: 12, color: colors.textMuted },
  totalValue: { fontSize: 12, color: colors.text },
  totalEmphasis: { fontSize: 15, fontWeight: '700', color: colors.text },
  totalsRule: { height: 1.5, backgroundColor: colors.text, opacity: 0.8, marginVertical: 2 },

  paymentRow: { flexDirection: 'row', paddingVertical: 5, gap: 6 },
  paymentDate: { width: '26%' },
  paymentMethod: { width: '24%' },
  paymentReference: { flex: 1, minWidth: 0 },
  paymentAmount: { width: '24%', textAlign: 'right' },
}));
