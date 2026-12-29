// Leaves a screen. The server does not say that a lectern and a structure block are closed.
import type { Client } from './client.ts'
import { containerClose } from '../protocol/codecs/container_close.ts'
import { lecternPage } from '../protocol/codecs/lectern_update.ts'
import { structureBlock } from '../protocol/codecs/structure_block_update.ts'
import { lecternAt } from '../state/lectern.ts'
import type { Window } from '../state/screen.ts'

/** Turns to an opening of the book on a lectern: two pages. */
export function turnLectern (client: Client, { position }: Window, opening: number): void {
  client.send('lectern_update', lecternPage(position!, opening, lecternAt(client.state.world, position)?.count ?? 0))
}

export function leaveWindow (client: Client, window: Window): void {
  const { state: { screen, player, globals, world } } = client, { position } = window
  if (window.type === 'lectern') turnLectern(client, window, screen.chosen ?? lecternAt(world, position)?.opening ?? 0)
  else if (window.type === 'structure_editor') client.send('structure_block_update', structureBlock(position!, client.world.blockEntityAt(position!), player.uniqueId, globals.version.protocol))
  else {
    client.send('container_close', containerClose(window))
    return
  }
  screen.window = undefined
}
