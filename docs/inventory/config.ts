// What versions.md and docs/examples.md are made of (npm run docs).
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { loadingScreens } from '../../src/protocol/codecs/serverbound_loading_screen.ts'
import type { Item } from '../../src/protocol/items.ts'
import { readRequests, readResponses, type Action, type SlotRef } from '../../src/protocol/requests.ts'
import { versionInfo } from '../../src/protocol/version-info.ts'
import { setup, type CaseFile } from '../../test/support/inventory-case.ts'
import { fromJson, toJson } from '../../test/support/json.ts'
import type { DocsConfig } from '../../scripts/docs.ts'

const EXAMPLES = '1.26.70'

const facts = (version: string): Record<string, string> => {
  const info = versionInfo(version), { protocol } = info
  const has = (action: string) => info.actions.has(action)
  return {
    'Containers in a request': { number: 'a number', name: 'a name', full: 'a name, and the id of a bundle when it is one', 'full, id always': 'a name and the id of a bundle, which is always there' }[info.containerForm],
    'Items that a craft makes': { auxiliary: 'network id, and count and metadata in one number', legacy: 'network id, count, metadata, block and extra data', descriptor: 'a descriptor: the name, or a tag or molang' }[info.resultForm],
    'Ingredients of craft_recipe_auto': { none: 'not sent', network: 'by network id', name: 'by name; a tag has the metadata of the item that is used' }[info.ingredientForm],
    'Crafting many at once': info.repeats.has('craft_recipe') ? '`times_crafted` in the action' : info.repeats.has('craft_recipe_auto') ? 'the recipe book only' : 'the recipe book only, and only `results_deprecated` says how many',
    'Anvil': protocol < 560 ? 'always says the name that is shown, changed or not' : 'says the name when it is changed',
    'Grindstone': !has('craft_grindstone_request') ? '`non_implemented`, and the result' : protocol < 589 ? '`craft_grindstone_request`; its recipe is about the second item when there is one' : '`craft_grindstone_request`; its recipe is about the first item',
    'Loom': has('craft_loom_request') ? '`craft_loom_request` with the pattern' : '`non_implemented`, and the result',
    'Smithing table': protocol < 486 ? '`non_implemented`: the client knows the recipes itself' : protocol < 582 ? '`craft_recipe`; uses the material before the item' : '`craft_recipe`; uses the template, the item and the material',
    'Click on a block': !info.interactBlock ? '`inventory_transaction`' : '`inventory_transaction`, and `player_action` `interact_block`: without it only chests, shulker boxes and crafting tables open',
    'inventory_transaction': { flat: 'its own form: `network_ids`, then the actions', nested: '`network_ids` with the actions', list: 'a list of actions' }[info.transactionForm],
    'Buttons of player_auth_input': { flags: 'a flag for each', list: 'a list of the ones that are pressed' }[info.inputForm],
    'After the spawn': loadingScreens({ version: info }).length ? '`serverbound_loading_screen` 1 and 2: the server refuses requests before it' : 'nothing more'
  }
}

const slot = ({ container, slot: number, stackId, dynamicId }: SlotRef) => `${container} ${number}${dynamicId ? ` of bundle ${dynamicId}` : ''} (stack ${stackId})`
function sentence (action: Action): string {
  const { type } = action
  const parts: string[] = []
  if ('recipe' in action) parts.push(`recipe ${action.recipe}`)
  if ('times' in action) parts.push(`times ${action.times}`)
  if ('count' in action) parts.push(`${action.count}`)
  if ('source' in action) parts.push(`from ${slot(action.source)}`)
  if ('destination' in action) parts.push(`to ${slot(action.destination)}`)
  if ('ingredients' in action) parts.push(`ingredients: ${action.ingredients.map(i => `${i.count} ${'name' in i ? i.name : i.type}`).join(', ')}`)
  if ('items' in action) parts.push(`items: ${action.items.map(i => `${i.count} ${i.name}${i.nbt ? ` with ${Object.keys(i.nbt.value).join(' and ')}` : ''}`).join(', ')}`)
  if ('pattern' in action) parts.push(`pattern ${action.pattern}`)
  if ('entry' in action) parts.push(`entry ${action.entry}`)
  if ('cost' in action) parts.push(`cost ${action.cost}`)
  if ('track' in action) parts.push(`track ${action.track}`)
  if ('randomly' in action && action.randomly) parts.push('randomly')
  if ('primary' in action) parts.push(`effects ${action.primary} and ${action.secondary}`)
  return `\`${type}\` ${parts.join(', ')}`.trimEnd()
}

const stacks = (slots: Record<string, Item | null> = {}) => Object.entries(slots).map(([at, i]) => i ? `${at}: ${i.count} ${i.name}, stack ${i.stackId}` : `${at}: empty`).join('; ') || 'nothing in the slots'

function examples (): string {
  const folder = join(import.meta.dirname, '../../test/fixtures/inventory', EXAMPLES)
  const sections = readdirSync(folder).flatMap(file => {
    const { cases } = fromJson(readFileSync(join(folder, file), 'utf8')) as CaseFile
    const whole = cases.filter(c => c.after && c.actions?.length === 1 && c.packets[0]?.name === 'item_stack_request')
    const [shortest] = whole.toSorted((a, b) => (a.packets[0]?.hex.length ?? 0) - (b.packets[0]?.hex.length ?? 0))
    const [step] = shortest?.actions ?? []
    if (!shortest || !step) return []
    const { wire, globals } = setup(EXAMPLES, shortest.items)
    const said = shortest.packets.flatMap(({ hex, name, from }): string[] => {
      const packet = wire.read(Buffer.from(hex, 'hex'))
      if (packet.name === 'item_stack_request') {
        return readRequests(packet.params, globals).map(r => `Request ${r.id}${r.names.length ? `, names: ${r.names.map(n => `"${n}"`).join(', ')}` : ''}\n\n${r.actions.map((a, i) => `${i + 1}. ${sentence(a)}`).join('\n')}`)
      }
      if (packet.name === 'item_stack_response') {
        return readResponses(packet.params, globals.version).map(r => `Response to ${r.id}: ${r.status ? `refused, ${r.status}` : 'accepted'}\n\n${r.slots.map(s => `- ${s.container} ${s.slot}${s.dynamicId ? ` of bundle ${s.dynamicId}` : ''}: ${s.count ? `${s.count}, stack ${s.stackId}` : 'empty'}${s.name ? `, named "${s.name}"` : ''}${s.filteredName ? `, filtered "${s.filteredName}"` : ''}`).join('\n')}`)
      }
      return [`\`${name}\` from the ${from}`]
    })
    return [`## ${step.action}

\`client.stacks.act('${step.action}', ${toJson(step.args)})\`${shortest.state?.window ? `, with the screen \`${shortest.state.window.type}\` open` : ''}

Before: ${stacks(shortest.state?.slots)}

${said.join('\n\n')}

After: ${stacks(shortest.after?.slots)}

The request:

\`\`\`
${shortest.packets[0]?.hex.replace(/.{1,120}/g, '$&\n').trimEnd()}
\`\`\`
`]
  })
  return `# Requests of the vanilla client

Recorded on ${EXAMPLES}, the shortest one of each action. Made by \`npm run docs\` from \`test/fixtures\`: do not edit it. The
bytes are the packet, from its id on; the fixtures also have every packet as minecraft-data reads it.

${sections.join('\n')}`
}

export const config: DocsConfig = {
  packets: ['item_stack_request', 'item_stack_response', 'inventory_content', 'inventory_slot', 'inventory_transaction', 'container_open', 'container_close', 'container_set_data', 'crafting_data', 'creative_content', 'player_enchant_options', 'update_trade', 'update_equipment', 'item_registry', 'mob_equipment', 'interact', 'player_action', 'player_auth_input', 'serverbound_loading_screen'],
  // long lists that have little to do with inventories
  skip: ['MapInfo'],
  facts,
  files: () => ({ 'examples.md': examples() })
}
