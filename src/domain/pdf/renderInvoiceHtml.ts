import { PDF_PAGE_CSS_SIZE } from './pageSize';
import { DEFAULT_SIGNATURE_CAPTION } from '@/domain/business/signature';
import { formatDisplayDate } from '@/domain/shared/dateDisplay';

import { escapeHtml, escapeHtmlMultiline } from './escapeHtml';
import { computeItemColumnWidths } from './columnWidths';
import { getPdfFontSizes, type PdfFontSizes } from './fontSizes';
import { getPdfItemDetailLines, PDF_ITEM_TABLE_COLUMNS, type PdfTableColumn } from './itemColumns';
import { formatDiscount, formatMoney } from './money';
import { PDF_FOOTER_RESERVE, PDF_PAGE_TOP_MARGIN } from './pageFooter';
import { qrCodeSvg } from './qrSvg';
import type { InvoicePdfData } from './types';

/**
 * One shared HTML document + item-table structure, styled per template via a
 * `tpl-<id>` class on `<body>` and this template's own CSS block — rather
 * than three near-duplicate HTML builders. This keeps every template
 * guaranteed to show the same *content* (per `MVP_BUILD_PLAN.md`'s PDF
 * content requirements) while still looking genuinely different: Classic is
 * a plain bordered black-and-white layout, Modern adds a colored header band
 * and accent-colored totals, Compact tightens every spacing/font-size value
 * for a denser, shorter document. Adding a fourth template later is one more
 * CSS block here, not a fourth HTML builder.
 */
const templateCss = (fonts: PdfFontSizes): Record<InvoicePdfData['template'], string> => ({
  classic: `
    body.tpl-classic { font-family: Georgia, 'Times New Roman', serif; color: #1a1a1a; }
    .tpl-classic .header { border-bottom: 2px solid #1a1a1a; padding-bottom: 10px; }
    .tpl-classic .invoice-title { font-size: ${fonts.invoiceTitle ?? 18}pt; letter-spacing: 1.5px; text-transform: uppercase; }
    .tpl-classic table.line-items { border: 1px solid #1a1a1a; }
    .tpl-classic table.line-items th, .tpl-classic table.line-items td { border: 1px solid #ccc; }
    .tpl-classic table.line-items th { background: #f0f0f0; }
    .tpl-classic .grand-total td { border-top: 2px solid #1a1a1a; }
  `,
  modern: `
    body.tpl-modern { font-family: 'Helvetica Neue', Arial, sans-serif; color: #171923; }
    .tpl-modern .header { background: #2952CC; color: #fff; padding: 14px 18px; border-radius: 10px; }
    .tpl-modern .header .muted, .tpl-modern .header .invoice-number { color: #E3E9FF; }
    .tpl-modern .invoice-title { font-size: ${fonts.invoiceTitle ?? 17}pt; font-weight: 700; }
    .tpl-modern table.line-items th { background: #EEF2FF; color: #2952CC; }
    .tpl-modern table.line-items td { border-bottom: 1px solid #E2E5EC; }
    .tpl-modern .grand-total td { color: #2952CC; }
  `,
  compact: `
    body.tpl-compact { font-family: Arial, Helvetica, sans-serif; color: #171923; }
    .tpl-compact .header { border-bottom: 1px solid #999; padding-bottom: 6px; }
    .tpl-compact .invoice-title { font-size: ${fonts.invoiceTitle ?? 16}pt; font-weight: 700; }
    .tpl-compact table.line-items th { border-bottom: 1px solid #999; }
    .tpl-compact table.line-items td { border-bottom: 1px solid #eee; }
  `,
});

const baseCss = (fonts: PdfFontSizes) => `
  /* Every size is in pt and comes from fontSizes.ts (M-23): by default at least 9pt everywhere, 10pt for body text. */
  * { box-sizing: border-box; }
  /* Top: 2px + the 24px @page top margin (PDF_PAGE_TOP_MARGIN) = the 26px page 1 always had. */
  body { margin: 2px 30px 26px; font-family: Arial, Helvetica, sans-serif; font-size: ${fonts.body}pt; line-height: 1.4; color: #1a1a1a; }
  /* Header: two columns. Left = business info (logo | name + address, then
     phone | email | website), wrapping inside its own column; right = invoice title/number/status. */
  .header { display: flex; align-items: flex-start; margin-bottom: 18px; }
  .header-info { flex: 1 1 auto; min-width: 0; margin-right: 14px; }
  /* The logo's top lines up with the business name's, however many lines the name and address take. */
  .header-brand { display: flex; align-items: flex-start; }
  .header-logo { flex: 0 0 auto; margin-right: 20px; margin-top: 3px; }
  .logo { display: block; width: 48px; height: 48px; object-fit: contain; }
  .header-business { flex: 1 1 auto; min-width: 0; overflow-wrap: break-word; }
  .header-business .header-address { margin-top: 3px; }
  /* Never squeezed by a long business name: its own width, up to 45%; only a single over-long word (invoice number) breaks. */
  .header-invoice { flex: 0 0 auto; max-width: 45%; text-align: right; overflow-wrap: break-word; }
  .header-address { overflow-wrap: anywhere; }
  .header-contact { margin-top: 5px; }
  /* Phone | Email | Website: every item carries its own leading "|", and the row is pulled left by one separator's
     width inside a clipping box, so the "|" of whichever item starts a line is hidden — a wrapped row never starts or
     ends with a dangling separator. An item that doesn't fit the rest of the line moves whole to the next line; it
     only breaks (inside its own text, beside its separator) if it's wider than the column. */
  .header-contact, .bill-to-contact { overflow: hidden; }
  .contact-row { margin-left: -13px; }
  .contact-item { display: inline-flex; max-width: 100%; vertical-align: top; }
  .contact-item .contact-sep { flex: 0 0 13px; text-align: center; }
  .contact-text { min-width: 0; overflow-wrap: anywhere; }
  .header a, .bill-to-contact a { color: inherit; text-decoration: none; }
  .business-name { font-size: ${fonts.businessName}pt; font-weight: 700; }
  .invoice-title { font-weight: 700; }
  .invoice-flag { display: inline-block; margin-top: 4px; padding: 1px 8px; border: 1px solid currentColor; border-radius: 4px; font-size: ${fonts.small}pt; font-weight: 700; }
  .invoice-number { font-size: ${fonts.body}pt; font-weight: 600; color: #444; margin-top: 2px; }
  .muted { color: #666; font-size: ${fonts.small}pt; line-height: 1.4; }
  .section { margin-top: 12px; }
  .section-title {
    font-size: ${fonts.small}pt;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.8px;
    color: #888;
    margin-bottom: 4px;
    page-break-after: avoid;
    break-after: avoid;
  }
  .customer-name { font-size: ${fonts.customerName}pt; font-weight: 700; }
  .details-row { font-size: ${fonts.body}pt; margin-top: 2px; }

  /* Line items: always # | Item | Rate | Amount. A <colgroup> gives #, Rate
     and Amount the width of their own longest value or header (see
     columnWidths.ts) and the Item column the rest, so with table-layout:
     fixed the table always fits the page. #, Rate and Amount never wrap;
     the Item cell's text (name, description, measurement, discount/tax)
     wraps inside it. Every cell starts at the top, beside the item name. */
  table.items { width: 100%; margin-top: 8px; border-collapse: collapse; table-layout: fixed; }
  table.items th { text-align: left; font-size: ${fonts.small}pt; font-weight: 700; padding: 5px 6px; vertical-align: bottom; }
  table.items td { font-size: ${fonts.medium}pt; padding: 5px 6px; vertical-align: middle; }
  table.items td.num, table.items th.num { text-align: right; }
  table.line-items th, table.line-items td { white-space: normal; word-break: break-word; }
  table.line-items td { vertical-align: top; }
  table.line-items th.num, table.line-items td.num, table.line-items th.serial, table.line-items td.serial { white-space: nowrap; word-break: normal; }
  table.line-items th.serial, table.line-items td.serial { text-align: center; }
  table.line-items tbody tr { page-break-inside: avoid; break-inside: avoid; }
  table.line-items thead { display: table-header-group; }
  /* Rate: "$10.00 / m²" on one line; only a unit too long for the column moves, whole, under the price. */
  table.line-items td.rate { white-space: normal; }
  .rate-price { white-space: nowrap; }
  .rate-unit { display: inline-block; white-space: nowrap; }
  .item-name { font-size: ${fonts.body}pt; font-weight: 600; }
  .item-desc { display: block; font-size: ${fonts.small}pt; font-weight: 400; color: #777; line-height: 1.3; margin-top: 1px; }

  /* Summary: the totals, on the right — never split across pages, and kept on the same page as the last item row, so
     they never start a page on their own. The payment methods, then the payment history, follow below at full width; the
     history may run onto the next page row by row, its header repeated. */
  .summary { display: flex; justify-content: flex-end; align-items: flex-start; margin-top: 12px; page-break-inside: avoid; break-inside: avoid; page-break-before: avoid; break-before: avoid; }
  .totals { flex: 0 0 auto; }

  /* Payment details: one full-width card per method, one under the other — a name, then "Label: value" lines, with its
     payment link's QR code on the right. A card is never split across pages, and the heading stays with the first
     one. Long numbers and IBANs wrap inside the card. */
  .payment-details { margin-top: 14px; font-size: ${fonts.small}pt; line-height: 1.4; }
  .pay-first { page-break-inside: avoid; break-inside: avoid; }
  .pay-heading { display: flex; justify-content: space-between; align-items: baseline; gap: 20px; }
  .pay-heading .section-title { flex: 0 0 auto; }
  .pay-method { display: flex; align-items: flex-start; width: 100%; border: 1px solid #ddd; border-radius: 6px; padding: 8px 10px; page-break-inside: avoid; break-inside: avoid; }
  .pay-first + .pay-method, .pay-method + .pay-method { margin-top: 8px; }
  .pay-method-body { flex: 1 1 auto; min-width: 0; overflow-wrap: anywhere; }
  .pay-provider { font-size: ${fonts.medium}pt; font-weight: 700; }
  .pay-link a { color: inherit; text-decoration: none; }
  /* Beside its QR code a long link is cut to one line with "…"; a tap still opens the whole link. */
  .pay-link-short { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .pay-instructions { color: #666; font-style: italic; }
  .pay-qr { flex: 0 0 auto; margin-left: 10px; }
  .pay-qr svg { display: block; }
  .pay-reference { min-width: 0; overflow-wrap: anywhere; text-align: right; font-weight: 600; }
  table.totals-table { min-width: 220px; font-size: ${fonts.body}pt; }
  table.totals-table td { padding: 3px 8px; }
  table.totals-table td:first-child { color: #555; }
  table.totals-table td:last-child { text-align: right; font-variant-numeric: tabular-nums; font-size: ${fonts.body}pt; }
  table.totals-table tr.grand-total td { font-size: ${fonts.grandTotal}pt; font-weight: 700; }
  .status-badge { display: inline-block; padding: 2px 9px; border-radius: 10px; font-size: ${fonts.small}pt; font-weight: 700; background: #EEF2FF; color: #2952CC; }

  .payment-history { margin-top: 14px; }
  table.payments tbody tr { page-break-inside: avoid; break-inside: avoid; }
  table.payments thead { display: table-header-group; }
  table.payments th { font-size: ${fonts.small}pt; font-weight: 700; }
  /* Every cell starts at the top of its row, level with the first line of a long, wrapped Reference. */
  table.payments td { font-size: ${fonts.small}pt; vertical-align: top; }
  table.payments td.num, table.payments th.num { white-space: nowrap; }
  table.payments td:first-child, table.payments th:first-child { white-space: nowrap; }
  table.payments td:nth-child(2), table.payments th:nth-child(2) { white-space: nowrap; }
  table.payments td:nth-child(3), table.payments th:nth-child(3) { white-space: normal; word-break: break-word; }

  /* Notes and Terms: one full-width row of two equal columns; when only one is set, it takes the whole row.
     A light line above separates it from the payment history. */
  .notes-terms { display: flex; gap: 10px; width: 100%; margin-top: 14px; padding-top: 12px; border-top: 1px solid #ddd; page-break-inside: avoid; break-inside: avoid; }
  .notes-terms > div { flex: 1 1 0; min-width: 0; font-size: ${fonts.medium}pt; line-height: 1.4; overflow-wrap: anywhere; }
  /* Signature and stamp: one unbroken block at the bottom right, after Notes/Terms, under a light full-width line. "multiply" lets a photo's white
     paper background melt into the page, so a photographed signature or stamp looks printed on it. */
  .signature-block { display: flex; justify-content: flex-end; margin-top: 14px; padding-top: 14px; border-top: 1px solid #ddd; page-break-inside: avoid; break-inside: avoid; }
  .signature-box { width: 270px; text-align: center; }
  .signature-marks { display: flex; align-items: flex-end; justify-content: center; gap: 12px; min-height: 36px; }
  .signature-marks img { display: block; object-fit: contain; mix-blend-mode: multiply; }
  .signature-img { height: 56px; max-width: 170px; }
  .stamp-img { width: 80px; height: 80px; }
  .signature-line { border-top: 1px solid #333; margin-top: 4px; padding-top: 4px; }
  .signatory-name { font-size: ${fonts.body}pt; font-weight: 700; }
  .signature-caption { font-size: ${fonts.small}pt; }
  .two-col { display: flex; justify-content: space-between; gap: 20px; }
  /* Bill To wraps inside its own column; the Details column keeps its width, so the dates never break. */
  .bill-to { flex: 1 1 auto; min-width: 0; }
  .bill-details { flex: 0 0 auto; max-width: 45%; }
`;

/** Width and height of each payment link's QR code in the "How to Pay" box, in CSS px. */
export const PAYMENT_QR_SIZE = 64;

function addressBlock(lines: (string | null)[]): string {
  return lines
    .filter((line): line is string => !!line)
    .map((line) => `<div>${escapeHtml(line)}</div>`)
    .join('');
}

/** A `mailto:` link for an email that is one unbroken word, otherwise null (printed as plain text). */
function emailHref(email: string): string | null {
  const trimmed = email.trim();
  return /^[^\s@]+@[^\s@]+$/.test(trimmed) ? `mailto:${trimmed}` : null;
}

/** A web link for a website value: kept as is with http(s)://, `https://` added to a bare domain; null when it has spaces. */
function websiteHref(website: string): string | null {
  const trimmed = website.trim();
  if (!trimmed || /\s/.test(trimmed)) {
    return null;
  }
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

function contactItem(text: string, href: string | null): string {
  const label = escapeHtml(text);
  const content = href ? `<a href="${escapeHtml(href)}">${label}</a>` : label;
  // The leading "|" is hidden when this item starts a line (see .contact-row in baseCss).
  return `<span class="contact-item"><span class="contact-sep">|</span><span class="contact-text">${content}</span></span>`;
}

/** Phone | Email | Website in one row, wrapping when it doesn't fit; only filled fields and the separators between them. */
function contactRow(business: InvoicePdfData['business']): string {
  const items = [
    business.phone ? contactItem(business.phone, null) : null,
    business.email ? contactItem(business.email, emailHref(business.email)) : null,
    business.website ? contactItem(business.website, websiteHref(business.website)) : null,
  ];
  return joinContactItems(items, 'muted header-contact');
}

/** A "Label: value" line in the How to Pay box; nothing when the value is empty. */
function payLine(label: string, value: string | null, className = ''): string {
  return value ? `<div${className ? ` class="${className}"` : ''}>${escapeHtml(`${label}: ${value}`)}</div>` : '';
}

/**
 * The "How to Pay" section, full width below the totals: the invoice number as the payment reference, then one card
 * per payment method — its name, account holder, account ID, extra details (line breaks kept), payment link and
 * instructions, with the link's QR code on the right. Empty when the invoice has no payment methods.
 */
function paymentDetailsSection(data: InvoicePdfData): string {
  const methods = data.paymentMethods ?? [];
  if (!methods.length) {
    return '';
  }
  const [firstCard, ...otherCards] = methods.map((method) => {
    const href = method.paymentLink ? websiteHref(method.paymentLink) : null;
    const qr = href ? qrCodeSvg(href, PAYMENT_QR_SIZE) : null;
    const link = method.paymentLink
      ? `<div class="pay-link${qr ? ' pay-link-short' : ''}">Pay online: ${href ? `<a href="${escapeHtml(href)}">${escapeHtml(method.paymentLink)}</a>` : escapeHtml(method.paymentLink)}</div>`
      : '';
    return `<div class="pay-method">
      <div class="pay-method-body">
        <div class="pay-provider">${escapeHtml(method.providerName)}</div>
        ${payLine('Account Holder', method.accountHolder)}
        ${payLine(method.accountIdLabel, method.accountId)}
        ${method.extraDetails ? `<div>${escapeHtmlMultiline(method.extraDetails)}</div>` : ''}
        ${link}
        ${method.instructions ? `<div class="pay-instructions">${escapeHtmlMultiline(method.instructions)}</div>` : ''}
      </div>
      ${qr ? `<div class="pay-qr">${qr}</div>` : ''}
    </div>`;
  });
  return `<div class="payment-details">
    <div class="pay-first">
      <div class="pay-heading"><div class="section-title">How to Pay</div>${payLine('Reference', data.invoiceNumber, 'pay-reference')}</div>
      ${firstCard}
    </div>
    ${otherCards.join('')}
  </div>`;
}

/**
 * The signature block: stamp and signature side by side above a line, then the signatory's name and their title
 * (or "Authorized Signature"). Empty when the invoice has neither a signature nor a stamp.
 */
function signatureSection(signature: InvoicePdfData['signature']): string {
  if (!signature || (!signature.signatureDataUri && !signature.stampDataUri)) {
    return '';
  }
  const stamp = signature.stampDataUri
    ? `<img class="stamp-img" src="${escapeHtml(signature.stampDataUri)}" alt="Company stamp" />`
    : '';
  const sign = signature.signatureDataUri
    ? `<img class="signature-img" src="${escapeHtml(signature.signatureDataUri)}" alt="Signature" />`
    : '';
  const name = signature.name ? `<div class="signatory-name">${escapeHtml(signature.name)}</div>` : '';
  const caption = `<div class="muted signature-caption">${escapeHtml(signature.title || DEFAULT_SIGNATURE_CAPTION)}</div>`;
  return `<div class="signature-block">
    <div class="signature-box">
      <div class="signature-marks">${stamp}${sign}</div>
      <div class="signature-line">${name}${caption}</div>
    </div>
  </div>`;
}

/** Bill To: Phone | Email | Website in one row, laid out like the business contact row. */
function customerContactRow(customer: InvoicePdfData['customer']): string {
  return joinContactItems(
    [
      customer.phone ? contactItem(customer.phone, null) : null,
      customer.email ? contactItem(customer.email, emailHref(customer.email)) : null,
      customer.website ? contactItem(customer.website, websiteHref(customer.website)) : null,
    ],
    'bill-to-contact',
  );
}

/** The filled items, each with its own "|", in one wrapping row; nothing at all when every item is empty. */
function joinContactItems(items: (string | null)[], className: string): string {
  const filled = items.filter((item): item is string => !!item);
  return filled.length ? `<div class="${className}"><div class="contact-row">${filled.join('')}</div></div>` : '';
}

/** Unambiguous day-month-year display (BUG-19) — see `formatDisplayDate`. */
function formatDate(isoDate: string): string {
  return formatDisplayDate(isoDate);
}

/** A line-items cell's class: `num` for Rate/Amount, `serial` for #. */
function tableCellClass(column: PdfTableColumn): string {
  if (column.align === 'right') return 'num';
  return column.key === 'serial' ? 'serial' : '';
}

/** The only place invoice PDF HTML is generated — see the module doc comment for why one shared builder serves all three templates. */
export function renderInvoiceHtml(data: InvoicePdfData): string {
  const columns = PDF_ITEM_TABLE_COLUMNS;
  const fonts = getPdfFontSizes();
  const detailLines = getPdfItemDetailLines(data.fieldConfig, data.items, data.currency);
  // #, Rate and Amount get the width their longest value needs; Item takes the rest (see columnWidths.ts).
  const invoiceTypeId = data.fieldConfig.invoiceTypeId;
  const columnWidths = computeItemColumnWidths(columns, data.items, data.currency, data.pageSize ?? 'a4', invoiceTypeId);

  const colgroup = columnWidths.map((pct) => `<col style="width:${pct.toFixed(2)}%" />`).join('');

  const headerRow = columns
    .map((col) => `<th class="${tableCellClass(col)}">${escapeHtml(col.label)}</th>`)
    .join('');

  const bodyRows = data.items
    .map((item, index) => {
      const cells = columns
        .map((col) => {
          const value = escapeHtml(col.render(item, data.currency, index));
          if (col.key === 'itemName') {
            const details = detailLines(item)
              .map((line) => `<span class="item-desc">${escapeHtml(line)}</span>`)
              .join('');
            return `<td><span class="item-name">${value}</span>${details}</td>`;
          }
          const noteText = col.renderNote?.(item);
          const note = noteText ? `<span class="item-desc">${escapeHtml(noteText)}</span>` : '';
          const unitText = col.renderUnit?.(item, invoiceTypeId);
          if (unitText) {
            // "/ m²" never splits between the slash and the unit.
            const unit = escapeHtml(unitText.replace(/ /g, '\u00a0'));
            return `<td class="${tableCellClass(col)} rate"><span class="rate-price">${value}</span> <span class="rate-unit">${unit}</span>${note}</td>`;
          }
          return `<td class="${tableCellClass(col)}">${value}${note}</td>`;
        })
        .join('');
      return `<tr>${cells}</tr>`;
    })
    .join('');

  const paymentRows = data.payments
    .map(
      (payment) =>
        `<tr><td>${escapeHtml(formatDate(payment.paymentDate))}</td><td>${escapeHtml(payment.methodLabel)}</td><td>${escapeHtml(payment.reference || '-')}</td><td class="num">${escapeHtml(formatMoney(payment.amount, data.currency))}</td></tr>`,
    )
    .join('');

  // Always full width, below How to Pay.
  const paymentHistorySection = data.payments.length
    ? `<div class="section payment-history">
    <div class="section-title">Payment History</div>
    <table class="items payments">
      <colgroup><col style="width:16%" /><col style="width:22%" /><col style="width:42%" /><col style="width:20%" /></colgroup>
      <thead><tr><th>Date</th><th>Method</th><th>Reference</th><th class="num">Amount</th></tr></thead>
      <tbody>${paymentRows}</tbody>
    </table>
  </div>`
    : '';

  const remainingOrOverpaidRow =
    data.payment.overpaid > 0
      ? `<tr><td>Overpaid</td><td>${escapeHtml(formatMoney(data.payment.overpaid, data.currency))}</td></tr>`
      : `<tr><td>Remaining</td><td>${escapeHtml(formatMoney(data.payment.remaining, data.currency))}</td></tr>`;

  // Left out entirely (no empty block, no spacing) when the invoice has neither.
  const notesTermsSection =
    data.notes || data.terms
      ? `<div class="notes-terms">
    ${data.notes ? `<div><div class="section-title">Notes</div><div>${escapeHtmlMultiline(data.notes)}</div></div>` : ''}
    ${data.terms ? `<div><div class="section-title">Terms</div><div>${escapeHtmlMultiline(data.terms)}</div></div>` : ''}
  </div>`
      : '';

  // The address sits under the business name and keeps the line breaks typed into the multi-line Business Address field.
  const headerAddress = data.business.address
    ? `<div class="muted header-address">${escapeHtmlMultiline(data.business.address)}</div>`
    : '';
  // The business Tax ID sits in the Details column, below the dates.
  const detailsTaxId = data.business.taxId
    ? `<div class="details-row">${escapeHtml(`Tax ID: ${data.business.taxId}`)}</div>`
    : '';

  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>@page { size: ${PDF_PAGE_CSS_SIZE[data.pageSize ?? 'a4']}; margin: ${PDF_PAGE_TOP_MARGIN}px 0 ${PDF_FOOTER_RESERVE}px 0; }${baseCss(fonts)}${templateCss(fonts)[data.template]}</style>
</head>
<body class="tpl-${data.template}">
  <div class="header">
    <div class="header-info">
      <div class="header-brand">
        ${data.logoDataUri ? `<div class="header-logo"><img class="logo" src="${data.logoDataUri}" /></div>` : ''}
        <div class="header-business">
          <div class="business-name">${escapeHtml(data.business.businessName)}</div>
          ${headerAddress}
        </div>
      </div>
      ${contactRow(data.business)}
    </div>
    <div class="header-invoice">
      <div class="invoice-title">Invoice</div>
      <div class="invoice-number">${escapeHtml(data.invoiceNumber)}</div>${data.invoiceFlag ? `
      <div class="invoice-flag">${escapeHtml(data.invoiceFlag)}</div>` : ''}
      <div style="margin-top:6px" class="status-badge">${escapeHtml(data.statusLabel)}</div>
    </div>
  </div>

  <div class="section two-col">
    <div class="bill-to">
      <div class="section-title">Bill to</div>
      <div class="customer-name">${escapeHtml(data.customer.name)}</div>
      <div class="muted">${addressBlock([data.customer.address])}${customerContactRow(data.customer)}</div>
    </div>
    <div class="bill-details" style="text-align:right">
      <div class="section-title">Details</div>
      <div class="details-row">Invoice date: ${escapeHtml(formatDate(data.issueDate))}</div>
      ${data.dueDate ? `<div class="details-row">Due date: ${escapeHtml(formatDate(data.dueDate))}</div>` : ''}
      ${detailsTaxId}
    </div>
  </div>

  <table class="items line-items">
    <colgroup>${colgroup}</colgroup>
    <thead><tr>${headerRow}</tr></thead>
    <tbody>${bodyRows}</tbody>
  </table>

  <div class="summary">
  <div class="totals">
    <table class="totals-table">
      <tr><td>Subtotal</td><td>${escapeHtml(formatMoney(data.totals.subtotal, data.currency))}</td></tr>
      ${data.totals.discountTotal ? `<tr><td>Discount</td><td>${escapeHtml(formatDiscount(data.totals.discountTotal, data.currency))}</td></tr>` : ''}
      ${data.totals.taxTotal ? `<tr><td>Tax</td><td>${escapeHtml(formatMoney(data.totals.taxTotal, data.currency))}</td></tr>` : ''}
      <tr class="grand-total"><td>Total</td><td>${escapeHtml(formatMoney(data.totals.grandTotal, data.currency))}</td></tr>
      <tr><td>Paid</td><td>${escapeHtml(formatMoney(data.payment.amountPaid, data.currency))}</td></tr>
      ${remainingOrOverpaidRow}
    </table>
  </div>
  </div>

  ${paymentDetailsSection(data)}

  ${paymentHistorySection}

  ${notesTermsSection}${signatureSection(data.signature)}
</body>
</html>`;
}
