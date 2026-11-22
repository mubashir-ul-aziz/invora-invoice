/**
 * Whether the Invoice Items step shows the "add from saved items" (catalog)
 * button. Hidden for now to keep line entry simple: every line is added
 * through the custom-line form, labelled "Add Line Item". The catalog flow
 * itself (`handleAddFromCatalog` → ItemList → `invoiceLineFromItem`) is kept
 * intact and still tested end to end; set this to `true` to bring the button back.
 */
export const SHOW_CATALOG_ADD_BUTTON = false;
