import { readResponses } from '../requests.ts'
import type { Handler } from './handler.ts'

export const itemStackResponse: Handler<'item_stack_response'> = (packet, state, { version }) => {
  for (const response of readResponses(packet, version)) state.responses.set(response.id, response)
}
