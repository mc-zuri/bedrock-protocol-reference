// What the player writes.
import type { Client } from './client.ts'
import { signText } from '../protocol/codecs/block_entity_data.ts'
import { compoundIn, stringIn } from '../protocol/nbt.ts'

export class Writing {
  private readonly client: Client

  constructor (client: Client) { this.client = client }

  /** Closes the screen of the sign that the server has opened, with a text of up to four lines or with what was there. */
  sign (text?: string): void {
    const { client, client: { state: { screen } } } = this, { sign } = screen, nbt = sign && client.world.blockEntityAt(sign.position)
    if (!nbt) throw new Error('No sign is open')
    const before = stringIn(compoundIn(nbt.value[sign.front ? 'FrontText' : 'BackText'])?.['Text']) ?? ''
    client.send('block_entity_data', signText(sign.position, nbt, sign.front, text ?? before))
    screen.sign = undefined
  }
}
