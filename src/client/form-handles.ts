// The forms that the server sends, each with the answers that it takes.
import { FormCancelReason, modalFormResponse } from '../protocol/codecs/modal_form_response.ts'
import type { ActionFormButton, ActionFormElement, FormPayload, ModalFormField } from '../state/forms.ts'
import type { Client } from './client.ts'
import { indexIn } from './form-button.ts'

export type ModalValue = boolean | number | string | null

type Payload<Type extends FormPayload['type']> = Extract<FormPayload, { type: Type }>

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

  /** Presses the first or the second button, or the one with this text. */
  choose (button: 1 | 2 | string): void { this.reply(`${typeof button === 'number' ? button === 1 : this.indexOf([this.button1, this.button2], button) === 0}\n`) }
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
