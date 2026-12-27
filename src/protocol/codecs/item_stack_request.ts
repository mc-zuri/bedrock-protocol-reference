import type { Context } from '../items.ts'
import type { PacketsOut } from '../packets.ts'
import { writeRequests, type Request } from '../requests.ts'

export interface RequestDraft {
  readonly request: Request
  readonly state: { readonly globals: Context }
}

export const itemStackRequest = (first: RequestDraft, ...more: RequestDraft[]): PacketsOut['item_stack_request'] =>
  writeRequests([first, ...more].map(({ request }) => request), first.state.globals)
