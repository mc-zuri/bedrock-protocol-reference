import type { MCProtocol, WindowType } from '../../protocol/packets.ts'

/** The player's own inventory is -1, and 1.16.201 reads that as 255. */
export const windowTypeOf = (type: MCProtocol.Bedrock.Read.Types.WindowType): WindowType => {
  if (typeof type === 'string') return type
  if (type === 255 || type === -1) return 'inventory'
  throw new Error(`Unknown window type ${type}`)
}
