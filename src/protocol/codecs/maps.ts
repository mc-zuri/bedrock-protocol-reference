import type { PacketsOut } from '../packets.ts'

/** Asks what the server knows of a map. */
export const askForMap = (id: bigint): PacketsOut['map_info_request'] => ({ map_id: id, client_pixels: [] })

/** A glass pane is put to a map: the client makes an id up for the locked copy, and the server gives the map one of its own. */
export const lockedCopy = (original: bigint, copy: bigint): PacketsOut['map_create_locked_copy'] => ({ original_map_id: original, new_map_id: copy })
