import { PDF_PAGE_DIMENSIONS, type PdfPageSize } from '@/domain/pdf/pageSize';
import * as FileSystem from 'expo-file-system/legacy';
import * as MailComposer from 'expo-mail-composer';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';

import { PDF_FOOTER_RESERVE, PDF_PAGE_TOP_MARGIN } from '@/domain/pdf/pageFooter';
import { assertPdfUri, logPdfDiagnostic } from '@/domain/pdf/pdfErrors';

import type { GeneratePdfOptions, PdfService } from './PdfService';
import { stampPageNumbers } from './stampPageNumbers';

/**
 * The real, device-native implementation — see the doc comment on
 * `PdfService`. `printToFileAsync` renders the given HTML entirely on-device
 * (no network call), so PDF generation works offline exactly like every
 * other functionality in this codebase.
 */
export class ExpoPdfService implements PdfService {
  async generatePdf(html: string, options?: GeneratePdfOptions): Promise<string> {
    const uri = await this.renderPdf(html, options?.pageSize ?? 'a4', {
      invoiceNumber: options?.invoiceNumber,
      generatedOn: options?.generatedOn,
    });
    return options?.fileName ? this.nameForSharing(uri, options.fileName) : uri;
  }

  /**
   * Copies the rendered PDF to `<cache>/invoice-pdfs/<fileName>`, so WhatsApp, email and other share targets show
   * "INV-483920-12.pdf" instead of the print engine's random cache name. Any failure keeps the original file: the
   * name must never stop an invoice from being shared.
   */
  private async nameForSharing(uri: string, fileName: string): Promise<string> {
    try {
      const directory = `${FileSystem.cacheDirectory}invoice-pdfs/`;
      await FileSystem.makeDirectoryAsync(directory, { intermediates: true });
      const target = `${directory}${fileName}`;
      await FileSystem.deleteAsync(target, { idempotent: true });
      await FileSystem.copyAsync({ from: uri, to: target });
      return target;
    } catch (error) {
      logPdfDiagnostic('Could not name the PDF for sharing; using the generated file', error);
      return uri;
    }
  }

  private async renderPdf(
    html: string,
    pageSize: PdfPageSize,
    footer: { invoiceNumber?: string; generatedOn?: string },
  ): Promise<string> {
    const result = await Print.printToFileAsync({
      html,
      base64: true,
      // Android only: without it the phone's own font size setting enlarges the PDF's text (but not its columns).
      // The sizes themselves are set in `domain/pdf/fontSizes`.
      textZoom: 100,
      // A4 or US Letter, in points (M-23) — without these iOS always printed US Letter.
      width: PDF_PAGE_DIMENSIONS[pageSize].width,
      height: PDF_PAGE_DIMENSIONS[pageSize].height,
      // iOS only (Android reads the HTML's `@page` rule instead): a small top margin on every page, and the bottom
      // strip kept free for the page number.
      margins: { top: PDF_PAGE_TOP_MARGIN, left: 0, right: 0, bottom: PDF_FOOTER_RESERVE },
    });
    // A missing result used to crash with "Cannot destructure property 'uri'…" and reach the user verbatim (BUG-12).
    const uri = assertPdfUri(result?.uri);
    const base64 = result.base64;
    if (!base64) {
      return uri;
    }
    try {
      // Literal `process.env.EXPO_PUBLIC_…` access so Expo inlines it at bundle time. Unset = footer without a link.
      const stamped = await stampPageNumbers(base64, { footerLinkUrl: process.env.EXPO_PUBLIC_PLAY_STORE_URL, ...footer });
      await FileSystem.writeAsStringAsync(uri, stamped, { encoding: 'base64' });
    } catch (error) {
      // A page-number failure must never block the invoice PDF itself — the
      // unstamped file at `uri` is still a complete, valid invoice.
      logPdfDiagnostic('Page numbers could not be added; sharing the PDF without them', error);
    }
    return uri;
  }

  async previewPdf(uri: string): Promise<void> {
    await Print.printAsync({ uri });
  }

  async sharePdf(uri: string, options?: { dialogTitle?: string }): Promise<void> {
    const available = await Sharing.isAvailableAsync();
    if (!available) {
      throw new Error('Sharing is not available on this device.');
    }
    await Sharing.shareAsync(uri, {
      mimeType: 'application/pdf',
      UTI: 'com.adobe.pdf',
      dialogTitle: options?.dialogTitle,
    });
  }

  async isEmailAvailable(): Promise<boolean> {
    return MailComposer.isAvailableAsync();
  }

  async shareViaEmail(
    uri: string,
    options: { subject: string; body: string; recipients?: string[] },
  ): Promise<void> {
    await MailComposer.composeAsync({
      recipients: options.recipients,
      subject: options.subject,
      body: options.body,
      attachments: [uri],
    });
  }
}
