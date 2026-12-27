import type { Context } from '../items.ts'
import type { PacketsOut } from '../packets.ts'

export const FormCancelReason = {
  Closed: 'closed',
  Busy: 'busy'
} as const
export type FormCancelReason = (typeof FormCancelReason)[keyof typeof FormCancelReason]

export interface FormResponseInput {
  readonly formId: number
  /** JSON-encoded answer (undefined when cancelled). */
  readonly data?: string | undefined
  readonly cancelReason?: FormCancelReason | undefined
}

/** Formats a serverbound modal_form_response packet across legacy and optional-field versions. */
export function modalFormResponse ({ version }: Pick<Context, 'version'>, { formId, data, cancelReason = FormCancelReason.Closed }: FormResponseInput): PacketsOut['modal_form_response'] {
  if (version.formResponseForm === 'data') return { form_id: formId, data: data ?? 'null\n' }
  if (data !== undefined) return { form_id: formId, has_response_data: true, data, has_cancel_reason: false }
  return { form_id: formId, has_response_data: false, has_cancel_reason: true, cancel_reason: cancelReason }
}
