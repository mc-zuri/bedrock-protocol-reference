import { pressButton, screenClosed } from '../protocol/codecs/data_driven_ui.ts'
import { ActionError } from '../errors.ts'
import type { OpenForm } from '../state/forms.ts'
import type { Client } from './client.ts'
import { ActionForm, MessageForm, ModalForm } from './form-handles.ts'
import { NpcTalk } from './npc-talk.ts'
import { ScriptForm } from './script-form.ts'
import type { Wait } from './waiter.ts'

/** The protocol from which a value of a script's screen has one name. */
const WHOLE_NAMES = 2259

export type FormHandle = ActionForm | MessageForm | ModalForm

export class Forms {
  private readonly client: Client

  constructor (client: Client) { this.client = client }

  get current (): FormHandle | undefined {
    const open = this.client.state.forms.current
    return open && this.wrap(open)
  }

  /** The screen that a script shows by its data, which is no form of JSON. */
  get script (): ScriptForm | undefined {
    const { script } = this.client.state.forms
    return script && new ScriptForm(this.client, script)
  }

  /** Presses a button of that screen: `button1` of a message box, `closeButton` of a custom form. Both close it. */
  press (button?: string): void {
    const { client } = this, { forms, forms: { script }, globals: { version } } = client.state
    if (!script) throw new ActionError('not_possible', 'No screen of a script is open')
    if (button !== undefined) client.send('serverbound_data_store', pressButton(script, button, { of: name => forms.counts.get(name) ?? 0 }, version.protocol >= WHOLE_NAMES))
    if (script.kind !== 'message_box' && button !== undefined && button !== 'closeButton') return
    client.send('serverbound_data_driven_screen_closed', screenClosed(script, false))
    forms.script = undefined
  }

  /** The page that the server has for the settings, after `openSettings`. */
  get settings (): ModalForm | undefined {
    const { settings } = this.client.state.forms
    return settings?.payload.type === 'custom_form' ? new ModalForm(this.client, settings.id, settings.payload) : undefined
  }

  /** The settings are opened: a server may answer with a page of its own for them, `settings`. */
  openSettings (): void { this.client.send('server_settings_request', {}) }

  /** What an NPC says to the player, until it is closed. */
  get npc (): NpcTalk | undefined {
    const { npc } = this.client.state.forms
    return npc && new NpcTalk(this.client, npc)
  }

  /** Waits until an NPC speaks, or says something else. */
  async nextNpc (wait?: Wait): Promise<NpcTalk> {
    const { forms } = this.client.state, before = forms.npc
    return new NpcTalk(this.client, await this.client.until(() => forms.npc === before ? undefined : forms.npc, 'the words of an NPC', wait))
  }

  /** Waits for the next form opened by the server. */
  async nextForm (wait?: Wait): Promise<FormHandle> {
    const start = this.client.state.forms.history.length
    const open = await this.client.until(() => this.client.state.forms.history[start], 'a modal form', wait)
    return this.wrap(open)
  }

  async nextActionForm (wait?: Wait): Promise<ActionForm> {
    const form = await this.nextForm(wait)
    if (form.kind !== 'action') throw new ActionError('not_possible', `Expected an action form, got ${form.kind}`)
    return form
  }

  async nextMessageForm (wait?: Wait): Promise<MessageForm> {
    const form = await this.nextForm(wait)
    if (form.kind !== 'message') throw new ActionError('not_possible', `Expected a message form, got ${form.kind}`)
    return form
  }

  async nextModalForm (wait?: Wait): Promise<ModalForm> {
    const form = await this.nextForm(wait)
    if (form.kind !== 'modal') throw new ActionError('not_possible', `Expected a modal form, got ${form.kind}`)
    return form
  }

  private wrap ({ id, payload }: OpenForm): FormHandle {
    switch (payload.type) {
      case 'form': return new ActionForm(this.client, id, payload)
      case 'modal': return new MessageForm(this.client, id, payload)
      case 'custom_form': return new ModalForm(this.client, id, payload)
    }
  }
}
