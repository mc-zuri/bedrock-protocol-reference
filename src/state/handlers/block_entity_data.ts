import type { Handler } from './handler.ts'
import { blockKey } from '../world.ts'

export const blockEntityData: Handler<'block_entity_data'> = ({ world }, { position, nbt }) => { world.blockEntities.set(blockKey(position), nbt) }
