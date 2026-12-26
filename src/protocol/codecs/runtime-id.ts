import type { Context } from '../items.ts'

/** 1.16.201 has a smaller number for an entity's id in some packets. */
export const runtimeId = (id: bigint, { version }: Pick<Context, 'version'>): bigint | number => version.smallIds ? Number(id) : id
