import type { PacketsOut } from '../packets.ts'
import { writeRequests } from '../requests.ts'
import type { Draft } from '../../state/draft.ts'

export const itemStackRequest = (draft: Draft): PacketsOut['item_stack_request'] => writeRequests([draft.request], draft.state.globals)
