import type { Context } from '../state.ts'

/** 1.16.201 has a smaller number for an entity's id in some packets. */
export const runtimeId = (id: bigint, { version }: Context): bigint | number => version.transactionForm === 'flat' ? Number(id) : id
