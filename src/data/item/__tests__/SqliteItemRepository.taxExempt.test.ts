jest.mock('@/data/db/client', () => require('@/data/db/testSqliteDatabase').mockDbClientModule());

import { __resetDatabaseForTests } from '@/data/db/client';
import { getTestDatabase } from '@/data/db/testSqliteDatabase';
import { EMPTY_ITEM_INPUT } from '@/domain/item/types';

import { SqliteItemRepository } from '../SqliteItemRepository';

beforeEach(() => {
  __resetDatabaseForTests();
});

/** M-22 — Exempt is its own stored state, apart from "not set" (null) and a 0% rate. */
describe('SqliteItemRepository tax exempt (M-22)', () => {
  it('stores Exempt as rate 0 + the exempt flag, and keeps "not set" and 0% distinct', async () => {
    const repo = new SqliteItemRepository();
    const exempt = await repo.create({ ...EMPTY_ITEM_INPUT, name: 'Book', defaultPrice: 10, taxRate: null, taxExempt: true });
    const notSet = await repo.create({ ...EMPTY_ITEM_INPUT, name: 'Pen', defaultPrice: 1, taxRate: null });
    const zero = await repo.create({ ...EMPTY_ITEM_INPUT, name: 'Bread', defaultPrice: 2, taxRate: 0 });

    expect(await repo.getById(exempt.id)).toMatchObject({ taxRate: 0, taxExempt: true });
    expect(await repo.getById(notSet.id)).toMatchObject({ taxRate: null, taxExempt: false });
    expect(await repo.getById(zero.id)).toMatchObject({ taxRate: 0, taxExempt: false });

    const row = getTestDatabase().sqlite.prepare('SELECT tax_rate, tax_exempt FROM item WHERE id = ?').get(exempt.id);
    expect(row).toEqual({ tax_rate: 0, tax_exempt: 1 });

    const updated = await repo.update(exempt.id, { ...EMPTY_ITEM_INPUT, name: 'Book', defaultPrice: 10, taxRate: 20 });
    expect(updated).toMatchObject({ taxRate: 20, taxExempt: false });
  });
});
