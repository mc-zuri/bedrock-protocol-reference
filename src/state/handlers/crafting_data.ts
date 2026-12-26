import type { Handler } from './handler.ts'
import { readRecipes } from '../recipes.ts'

export const craftingData: Handler<'crafting_data'> = (state, packet) => { state.globals.recipes = readRecipes(packet, state.globals.items) }
