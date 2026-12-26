import type { Draft } from '../draft.ts'
import type { PacketsOut } from '@bedrock-reference/core'
import { writeRequests } from '../requests.ts'

export const itemStackRequest = (draft: Draft): PacketsOut['item_stack_request'] => writeRequests([draft.request], draft.context)
