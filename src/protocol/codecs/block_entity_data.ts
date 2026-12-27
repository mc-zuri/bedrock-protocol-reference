import { compound, compoundIn, string } from '../nbt.ts'
import type { NBT, PacketsOut, Vec3 } from '../packets.ts'

/** The screen of a sign closes: the client says all of the sign again, with the text of the side that was open. */
export function signText (position: Vec3, sign: NBT, front: boolean, text: string): PacketsOut['block_entity_data'] {
  const side = front ? 'FrontText' : 'BackText'
  return { position, nbt: { ...sign, value: { ...sign.value, [side]: compound({ ...compoundIn(sign.value[side]), Text: string(text) }) } } }
}
