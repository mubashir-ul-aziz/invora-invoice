// The project has no Node type definitions, and these are only needed here.
declare const require: (id: string) => any;
declare const __dirname: string;

const { readFileSync } = require('fs');
const { join } = require('path');

const ROOT = join(__dirname, '..', '..', '..');
const read = (path: string): string => readFileSync(join(ROOT, path), 'utf8');

describe('no plan or time-based gate in front of the app', () => {
  it.each([
    ['InvoiceDetail', 'InvoiceDetailScreen'],
    ['RecordPayment', 'RecordPaymentScreen'],
    ['CustomerHistory', 'CustomerHistoryScreen'],
    ['InvoicePdfPreview', 'InvoicePdfPreviewScreen'],
  ])('%s opens %s directly, for every plan', (route, screen) => {
    const navigator = read('src/navigation/RootNavigator.tsx');
    // Editor screens (RecordPayment) may be wrapped in the read-only gate, which depends only on being
    // signed out after an account was used — never on the plan or on time.
    expect(navigator).toMatch(new RegExp(`name="${route}"\\s+component=\\{(Gated\\.)?${screen}\\}`));
  });

  it('the only screen wrapper is the sign-out read-only gate', () => {
    const navigator = read('src/navigation/RootNavigator.tsx');
    expect(navigator).toMatch(/const Gated = \{[^}]*withReadOnlyGate\(/);
    expect(navigator).not.toMatch(/component=\{(?!Gated\.)[A-Za-z]+\(/);
  });

  it('does not wrap the app in a verification gate', () => {
    expect(read('App.tsx')).not.toMatch(/VerificationGate/);
  });
});
