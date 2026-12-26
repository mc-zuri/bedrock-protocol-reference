import { readResponses } from '../../protocol/requests.ts'
import type { Handler } from './handler.ts'

export const itemStackResponse: Handler<'item_stack_response'> = (state, packet) => {
  for (const response of readResponses(packet, state.globals.version)) state.requests.responses.set(response.id, response)
}
