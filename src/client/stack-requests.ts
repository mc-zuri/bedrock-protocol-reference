// Item stack requests: they go one after the other, as the next one needs the stack ids of the answer before it.
import { draftOf, type ActionArgs, type ActionName } from '../actions/index.ts'
import type { Client } from './client.ts'
import { itemStackRequest } from '../protocol/codecs/item_stack_request.ts'
import type { Response } from '../protocol/requests.ts'
import { ItemStackResult, resultName } from '../protocol/results.ts'
import { accept, type Draft } from '../state/draft.ts'

export class RequestError extends Error {
  readonly status: number

  constructor (status: number, draft: Draft) {
    super(`The server refused ${typesOf(draft)}: ${resultName(status)}`)
    this.status = status
  }
}

const typesOf = (draft: Draft) => draft.actions.map(a => a.type).join(', ')

export class StackRequests {
  private readonly client: Client
  private turn: Promise<unknown> = Promise.resolve()

  constructor (client: Client) { this.client = client }

  /**
   * Sends one request and waits for the answer. `make` sees the state after the request before it. The inventory changes when
   * the server has accepted.
   */
  request (make: () => Draft): Promise<Response> {
    const run = async (): Promise<Response> => {
      const { state } = this.client, { requests } = state
      const draft = make()
      this.client.send('item_stack_request', itemStackRequest(draft))
      requests.last = draft.id
      const response = await this.client.until(() => requests.responses.get(draft.id), `the answer to ${typesOf(draft)}`)
      requests.responses.delete(draft.id)
      if (response.status !== ItemStackResult.Success) throw new RequestError(response.status, draft)
      accept(state, draft, response)
      return response
    }
    const result = this.turn.then(run)
    this.turn = result.catch(() => {})
    return result
  }

  /** Does one of the actions of src/actions. */
  act<Name extends ActionName> (name: Name, args: ActionArgs<Name>): Promise<Response> { return this.request(() => draftOf(name, args, this.client.state)) }
}
