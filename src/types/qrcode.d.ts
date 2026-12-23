/**
 * The one part of the `qrcode` package the app uses directly (`domain/pdf/qrSvg.ts`): building the module matrix.
 * The package ships no types and `@types/qrcode` isn't installed, so only this call is declared.
 */
declare module 'qrcode' {
  interface QRCodeModules {
    size: number;
    /** `size * size` cells, row by row; truthy = dark. */
    data: ArrayLike<number | boolean>;
  }
  interface QRCodeCreateOptions {
    errorCorrectionLevel?: 'L' | 'M' | 'Q' | 'H';
  }
  function create(text: string, options?: QRCodeCreateOptions): { modules: QRCodeModules };
  const QRCode: { create: typeof create };
  export { create };
  export default QRCode;
}
