import { readRecipes } from '../recipes.ts'
import type { Handler } from './handler.ts'

export const craftingData: Handler<'crafting_data'> = (packet, state, { items }) => { state.recipes = readRecipes(packet, items) }
