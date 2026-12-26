import { blockKey } from '../state.ts'
import type { Handler } from './handler.ts'

export const blockEntityData: Handler<'block_entity_data'> = ({ position, nbt }, state) => { state.blockEntities.set(blockKey(position), nbt) }
