// Server-driven UI forms (@minecraft/server-ui): ActionForm, MessageForm, ModalForm.
import { ActionError } from '../errors.ts'
import type { Client } from './client.ts'
import type { Wait } from './waiter.ts'
import { FormCancelReason, modalFormResponse } from '../protocol/codecs/modal_form_response.ts'
import { pressButton, screenClosed, type ScriptScreen } from '../protocol/codecs/data_driven_ui.ts'
import { npcRequest } from '../protocol/codecs/npc_request.ts'
import type { NpcDialogue } from '../state/npc.ts'
import type { ActionFormButton, ActionFormElement, FormPayload, ModalFormField, OpenForm } from '../state/forms.ts'

/** The protocol from which a value of a script's screen has one name. */
const WHOLE_NAMES = 2259

export type ModalValue = boolean | number | string | null

type Payload<Type extends FormPayload['type']> = Extract<FormPayload, { type: Type }>

/** By its text, or its number from 0. */
function indexIn (title: string, texts: readonly string[], wanted: number | string): number {
  const index = typeof wanted === 'string' ? texts.indexOf(wanted) : wanted
  if (texts[index] === undefined) throw new ActionError('not_possible', `The form "${title}" has no ${JSON.stringify(wanted)}, but ${texts.join(', ')}`)
  return index
}

class BaseForm<Type extends FormPayload['type']> {
  readonly id: number
  readonly title: string
  protected readonly client: Client
  protected readonly payload: Payload<Type>

  constructor (client: Client, id: number, payload: Payload<Type>) {
    this.client = client
    this.id = id
    this.title = payload.title
    this.payload = payload
  }

  /** Closes the form without an answer. */
  cancel (reason: FormCancelReason = FormCancelReason.Closed): void { this.reply(undefined, reason) }

  protected reply (data: string | undefined, cancelReason?: FormCancelReason): void {
    const { forms, globals } = this.client.state
    this.client.send('modal_form_response', modalFormResponse(globals, { formId: this.id, data, cancelReason }))
    if (forms.current?.id === this.id) forms.current = undefined
    if (forms.settings?.id === this.id) forms.settings = undefined
  }

  protected indexOf (texts: readonly string[], wanted: number | string): number { return indexIn(this.title, texts, wanted) }
}

/** A form with buttons. */
export class ActionForm extends BaseForm<'form'> {
  readonly kind = 'action' as const
  get content (): string { return this.payload.content }
  get buttons (): readonly ActionFormButton[] { return this.payload.buttons }
  /** The buttons, and the headers, labels and lines between them. */
  get elements (): readonly ActionFormElement[] { return this.payload.elements }

  /** Presses a button, by its text or its number from 0. */
  select (button: number | string): void { this.reply(`${this.indexOf(this.buttons.map(({ text }) => text), button)}\n`) }
}

/** A question with two buttons. */
export class MessageForm extends BaseForm<'modal'> {
  readonly kind = 'message' as const
  get content (): string { return this.payload.content }
  get button1 (): string { return this.payload.button1 }
  get button2 (): string { return this.payload.button2 }

  choose (button: 1 | 2): void { this.reply(`${button === 1 ? 'true' : 'false'}\n`) }
}

/** A form to fill in. */
export class ModalForm extends BaseForm<'custom_form'> {
  readonly kind = 'modal' as const
  get fields (): readonly ModalFormField[] { return this.payload.content }
  /** On the button that sends it, when the server has a text of its own. */
  get submitText (): string | undefined { return this.payload.submit }

  /**
   * Sends it: with a value for each of `fields`, null for those that ask nothing, or with those that differ from what is there, by the text of
   * their field: `submit({ Name: 'Steve', Color: 'red' })`. A choice is its text or its number from 0.
   */
  submit (values: readonly ModalValue[] | Readonly<Record<string, ModalValue>> = {}): void {
    const all = isList(values) ? values : this.filled(values)
    this.reply(`[${all.map((value, i) => this.fields[i]?.type === 'slider' && Number.isInteger(value) ? `${String(value)}.0` : JSON.stringify(value)).join(',')}]\n`)
  }

  private filled (values: Readonly<Record<string, ModalValue>>): ModalValue[] {
    const asked = this.fields.flatMap(field => valueOf(field) === null ? [] : [(field as { text: string }).text])
    for (const text of Object.keys(values)) this.indexOf(asked, text)
    return this.fields.map(field => {
      const before = valueOf(field)
      if (before === null) return null
      const { text, ...asks } = field as Exclude<ModalFormField, { type: 'label' | 'header' | 'divider' }>, value = values[text] ?? before
      if (asks.type === 'dropdown') return this.indexOf(asks.options, value as number | string)
      return asks.type === 'step_slider' ? this.indexOf(asks.steps, value as number | string) : value
    })
  }
}

const isList = (values: readonly ModalValue[] | Readonly<Record<string, ModalValue>>): values is readonly ModalValue[] => Array.isArray(values)
/** What is in a field before anybody has changed it; null for one that asks nothing. */
export function valueOf (field: ModalFormField): ModalValue {
  switch (field.type) {
    case 'toggle': return field.default ?? false
    case 'slider': return field.default ?? field.min
    case 'input': return field.default ?? ''
    case 'dropdown': case 'step_slider': return field.default ?? 0
    default: return null
  }
}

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

export type FormHandle = ActionForm | MessageForm | ModalForm

export class Forms {
  private readonly client: Client

  constructor (client: Client) { this.client = client }

  get current (): FormHandle | undefined {
    const open = this.client.state.forms.current
    return open && this.wrap(open)
  }

  /** The screen that a script shows by its data, which is no form of JSON. */
  get script (): ScriptScreen | undefined { return this.client.state.forms.script }

  /** Presses a button of that screen: `button1` of a message box, `closeButton` of a custom form. Both close it. */
  press (button: string): void {
    const { client, script } = this, { forms, globals: { version } } = client.state
    if (!script) throw new ActionError('not_possible', 'No screen of a script is open')
    client.send('serverbound_data_store', pressButton(script, button, { of: name => forms.counts.get(name) ?? 0 }, version.protocol >= WHOLE_NAMES))
    if (script.kind !== 'message_box' && button !== 'closeButton') return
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
