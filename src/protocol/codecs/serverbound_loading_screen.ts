import { LoadingScreenType } from '../enums.ts'
import type { Context } from '../items.ts'
import type { PacketsOut } from '../packets.ts'

/** From 1.21.20: the loading screen starts and ends. The server refuses requests until it has ended. */
export const loadingScreens = ({ version }: Pick<Context, 'version'>): Array<PacketsOut['serverbound_loading_screen']> =>
  version.loadingScreen ? [{ type: LoadingScreenType.Start }, { type: LoadingScreenType.End }] : []
