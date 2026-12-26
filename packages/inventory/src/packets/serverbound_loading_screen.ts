import type { PacketsOut } from '@bedrock-reference/core'
import type { Context } from '../state.ts'

/** From 1.21.20: the loading screen starts and ends. The server refuses requests until it has ended. */
export const loadingScreens = ({ version }: Pick<Context, 'version'>): Array<PacketsOut['serverbound_loading_screen']> => version.loadingScreen ? [{ type: 1 }, { type: 2 }] : []
