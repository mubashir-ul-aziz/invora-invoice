import React from 'react';
import { View } from 'react-native';
import { Text } from '@/components/shared/ScaledText';

import type { InvoiceItemSnapshot } from '@/domain/invoice/types';
import type { PdfItemColumn } from '@/domain/pdf/itemColumns';
import { makeStyles } from '@/theme/theme';

interface Props {
  item: InvoiceItemSnapshot;
  columns: PdfItemColumn[];
  currency: string;
  /** Fixed row height, set when some row on the invoice has a note line (so the pinned row numbers stay lined up). */
  height?: number;
  testID?: string;
}

/** Height of every item row (and its row number) on an invoice where some row has a note line under a value. */
export const PDF_ITEM_ROW_WITH_NOTE_HEIGHT = 58;

/** Fixed width for every item-table cell (header and body alike), so columns always line up and a row never needs to wrap. */
export const PDF_ITEM_CELL_WIDTH = 110;

/** Item Name is the column readers scan first, so it gets 70% more width than every other fixed-width column. */
export const PDF_ITEM_NAME_CELL_WIDTH = PDF_ITEM_CELL_WIDTH * 1.7;

/** Fixed width of the sticky row-number column shown to the left of the scrollable columns. */
export const PDF_ROW_NUMBER_CELL_WIDTH = 32;

/**
 * AREA/VOLUME's measurement column holds a whole formula ("10.5 ft × 8.25 ft = 86.625 ft²"), which a standard cell
 * cut off mid-text on a phone ("12 r", QA BUG-09); it gets twice the width.
 */
export const PDF_MEASUREMENT_CELL_WIDTH = PDF_ITEM_CELL_WIDTH * 2;

/** The cell width for a column, shared by the header row and every body row so they always line up. */
export function pdfItemCellWidth(column: Pick<PdfItemColumn, 'key'>): number {
  if (column.key === 'itemName') return PDF_ITEM_NAME_CELL_WIDTH;
  if (column.key === 'measurement') return PDF_MEASUREMENT_CELL_WIDTH;
  return PDF_ITEM_CELL_WIDTH;
}

/**
 * One line of the in-app PDF preview's item table — renders exactly the
 * columns `getPdfItemColumns()` resolved for this invoice's field config
 * (see the "when applicable" requirement on Weight/Dimensions), so the
 * preview can never show a column the actual generated PDF wouldn't.
 *
 * Every cell has a fixed width and `numberOfLines={1}` so a line item always
 * stays on a single row — the parent (`InvoicePdfPreviewScreen`) wraps the
 * whole table in a horizontal `ScrollView` so extra columns scroll sideways
 * on a narrow screen instead of wrapping onto a second row.
 */
export function PdfLineItemRow({ item, columns, currency, height, testID }: Props) {
  const styles = useStyles();
  return (
    <View style={[styles.row, height != null && { height }]} testID={testID}>
      {columns.map((column) => {
        const note = column.renderNote?.(item);
        return (
          <View
            key={column.key}
            style={[styles.cell, { width: pdfItemCellWidth(column) }]}
          >
            <Text
              style={[styles.cellValue, column.align === 'right' && styles.cellValueRight]}
              numberOfLines={1}
              ellipsizeMode="tail"
            >
              {column.render(item, currency) || '—'}
            </Text>
            {!!note && (
              <Text style={[styles.cellNote, column.align === 'right' && styles.cellValueRight]} numberOfLines={1}>
                {note}
              </Text>
            )}
          </View>
        );
      })}
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  row: {
    flexDirection: 'row',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  cell: { width: PDF_ITEM_CELL_WIDTH, paddingLeft: 3, paddingRight: 8, justifyContent: 'center' },
  cellValue: { fontSize: 13, color: colors.text },
  cellValueRight: { textAlign: 'right' },
  cellNote: { fontSize: 11, color: colors.textMuted, marginTop: 2 },
}));
