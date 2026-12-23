import { create } from 'zustand';

import { getPaymentMethodRepository } from '@/data/container';
import type { PaymentMethodRepository } from '@/data/paymentMethod/PaymentMethodRepository';
import type { PaymentMethod, PaymentMethodInput } from '@/domain/paymentMethod/types';

import { assertBusinessWritable } from './businessWriteGuard';

export type PaymentMethodListStatus = 'idle' | 'loading' | 'ready' | 'error';

interface PaymentMethodState {
  status: PaymentMethodListStatus;
  methods: PaymentMethod[];
  error: string | null;
  load: () => Promise<void>;
  create: (input: PaymentMethodInput) => Promise<PaymentMethod>;
  update: (id: string, input: PaymentMethodInput) => Promise<PaymentMethod>;
  remove: (id: string) => Promise<void>;
  /** Moves one method up (-1) or down (+1) in the saved order. */
  move: (id: string, direction: -1 | 1) => Promise<void>;
}

/**
 * The business's saved payment methods (`domain/paymentMethod`). Every write reloads the list, because saving a
 * default changes the other methods too. The repository is resolved lazily so tests can inject an in-memory one.
 */
export function createPaymentMethodStore(repository?: PaymentMethodRepository) {
  const repo = () => repository ?? getPaymentMethodRepository();

  return create<PaymentMethodState>((set, get) => ({
    status: 'idle',
    methods: [],
    error: null,

    load: async () => {
      set({ status: 'loading', error: null });
      try {
        set({ methods: await repo().list(), status: 'ready' });
      } catch (err) {
        set({ status: 'error', error: err instanceof Error ? err.message : String(err) });
      }
    },

    create: async (input) => {
      assertBusinessWritable();
      const created = await repo().create(input);
      set({ methods: await repo().list(), status: 'ready' });
      return created;
    },

    update: async (id, input) => {
      assertBusinessWritable();
      const updated = await repo().update(id, input);
      set({ methods: await repo().list(), status: 'ready' });
      return updated;
    },

    remove: async (id) => {
      assertBusinessWritable();
      await repo().delete(id);
      set({ methods: await repo().list(), status: 'ready' });
    },

    move: async (id, direction) => {
      assertBusinessWritable();
      const ids = get().methods.map((method) => method.id);
      const from = ids.indexOf(id);
      const to = from + direction;
      if (from === -1 || to < 0 || to >= ids.length) {
        return;
      }
      [ids[from], ids[to]] = [ids[to], ids[from]];
      set({ methods: await repo().reorder(ids), status: 'ready' });
    },
  }));
}

export const usePaymentMethodStore = createPaymentMethodStore();
