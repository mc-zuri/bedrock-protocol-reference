// The screens by the name that they are opened with, each with the windows that the server opens it as.
import { ActionError } from '../errors.ts'
import type { Client } from '../client/client.ts'
import type { WindowType } from '../protocol/packets.ts'
import { AnvilScreen } from './anvil.ts'
import { BeaconScreen } from './beacon.ts'
import { BrewingScreen } from './brewing.ts'
import { CartographyScreen } from './cartography.ts'
import { ContainerScreen } from './container.ts'
import { CrafterScreen } from './crafter.ts'
import { CraftingScreen } from './crafting.ts'
import { EnchantingScreen } from './enchanting.ts'
import { FurnaceScreen } from './furnace.ts'
import { GrindstoneScreen } from './grindstone.ts'
import { HorseScreen } from './horse.ts'
import { LecternScreen } from './lectern.ts'
import { LoomScreen } from './loom.ts'
import { SmithingScreen } from './smithing.ts'
import { StonecutterScreen } from './stonecutter.ts'
import { TradingScreen } from './trading.ts'
import type { Window } from '../state/screen.ts'

/** What can be done in each screen. */
export interface ScreensByKind {
  anvil: AnvilScreen
  beacon: BeaconScreen
  brewing_stand: BrewingScreen
  cartography_table: CartographyScreen
  /** Any screen: a chest, a hopper. */
  container: ContainerScreen
  crafter: CrafterScreen
  crafting_table: CraftingScreen
  enchanting_table: EnchantingScreen
  /** Also a blast furnace and a smoker. */
  furnace: FurnaceScreen
  grindstone: GrindstoneScreen
  /** Also a donkey, a mule, a llama and a camel. */
  horse: HorseScreen
  inventory: CraftingScreen
  lectern: LecternScreen
  loom: LoomScreen
  smithing_table: SmithingScreen
  stonecutter: StonecutterScreen
  trading: TradingScreen
}
export type ScreenKind = keyof ScreensByKind
export type ScreenOf<Kind extends ScreenKind> = ScreensByKind[Kind]

const SCREENS: { [Kind in ScreenKind]: { type: new (client: Client, window: Window) => ScreenOf<Kind>, /** All when it is not given. */ windows?: WindowType[] } } = {
  anvil: { type: AnvilScreen, windows: ['anvil'] },
  beacon: { type: BeaconScreen, windows: ['beacon'] },
  brewing_stand: { type: BrewingScreen, windows: ['brewing_stand'] },
  cartography_table: { type: CartographyScreen, windows: ['cartography'] },
  container: { type: ContainerScreen },
  crafter: { type: CrafterScreen, windows: ['crafter'] },
  crafting_table: { type: CraftingScreen, windows: ['workbench'] },
  enchanting_table: { type: EnchantingScreen, windows: ['enchantment'] },
  furnace: { type: FurnaceScreen, windows: ['furnace', 'blast_furnace', 'smoker'] },
  grindstone: { type: GrindstoneScreen, windows: ['grindstone'] },
  horse: { type: HorseScreen, windows: ['horse'] },
  inventory: { type: CraftingScreen, windows: ['inventory'] },
  lectern: { type: LecternScreen, windows: ['lectern'] },
  loom: { type: LoomScreen, windows: ['loom'] },
  smithing_table: { type: SmithingScreen, windows: ['smithing_table'] },
  stonecutter: { type: StonecutterScreen, windows: ['stonecutter'] },
  trading: { type: TradingScreen, windows: ['trading'] }
}

/** The open screen, when it is of this kind. */
export function screenOf<Kind extends ScreenKind> (client: Client, kind: Kind): ScreenOf<Kind> {
  const { window } = client.state.screen, { type: Type, windows } = SCREENS[kind]
  if (!window || (windows && !windows.includes(window.type))) throw new ActionError('not_possible', `Not the screen "${kind}": ${window ? window.type : 'nothing'} is open`)
  return new Type(client, window)
}
