import { npcRequest } from '../protocol/codecs/npc_request.ts'
import type { NpcDialogue } from '../state/npc.ts'
import type { Client } from './client.ts'
import { indexIn } from './form-button.ts'

/** An NPC speaks. The server runs the commands of a button, and says whether that ends it. */
export class NpcTalk {
  private readonly client: Client
  private readonly said: NpcDialogue

  constructor (client: Client, said: NpcDialogue) {
    this.client = client
    this.said = said
  }

  get name (): string { return this.said.name }
  get text (): string { return this.said.text }
  get buttons (): readonly string[] { return this.said.buttons }

  /** Presses a button, by its text or its number from 0. */
  select (button: number | string): void { this.client.send('npc_request', npcRequest({ ...this.said, does: indexIn(this.name, this.buttons, button) })) }

  close (): void {
    this.client.send('npc_request', npcRequest({ ...this.said, does: 'close' }))
    if (this.client.state.forms.npc === this.said) this.client.state.forms.npc = undefined
  }
}
