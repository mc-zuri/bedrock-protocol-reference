// What docs/versions.md and docs/examples.md are made of (npm run docs).
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fromJson, toJson } from '@bedrock-reference/testing'
import type { DocsConfig } from '../../../scripts/docs.ts'
import { loadingScreens } from '../src/packets/index.ts'
import type { Action, SlotRef } from '../src/requests.ts'
import { readRequests } from '../src/requests.ts'
import { versionInfo } from '../src/version.ts'
import { setup } from '../test/fixtures.ts'
import type { ScenarioFile } from '../test/scenario.ts'

const EXAMPLES = '1.21.93'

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
    'Click on a block': info.interactAction === undefined ? '`inventory_transaction`' : '`inventory_transaction`, and `player_action` 25: without it only chests, shulker boxes and crafting tables open',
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
  if ('primary' in action) parts.push(`effects ${action.primary} and ${action.secondary}`)
  return `\`${type}\` ${parts.join(', ')}`.trimEnd()
}

function examples (): string {
  const { items, scenarios } = fromJson(readFileSync(join(import.meta.dirname, `../test/scenarios/${EXAMPLES}.json`), 'utf8')) as ScenarioFile
  const { wire, context } = setup(EXAMPLES, items)
  const kinds = Map.groupBy(scenarios.filter(({ step }) => 'action' in step), ({ step }) => 'action' in step ? step.action : '')
  const sections = [...kinds].map(([kind, all]) => {
    const shortest = all.toSorted((a, b) => a.packet.length - b.packet.length)[0]
    if (!shortest || !('args' in shortest.step)) return ''
    const packet = wire.read(Buffer.from(shortest.packet, 'hex'))
    if (packet.name !== 'item_stack_request') return ''
    const requests = readRequests(packet.params, context)
    const before = Object.entries(shortest.state.slots ?? {}).map(([at, i]) => `${at}: ${i.count} ${i.name}, stack ${i.stackId}`)
    return `## ${kind}

\`client.act('${kind}', ${toJson(shortest.step.args)})\`${shortest.state.window ? `, with the screen \`${shortest.state.window.type}\` open` : ''}

Before: ${before.slice(0, 6).join('; ')}${before.length > 6 ? ` and ${before.length - 6} more` : ''}

${requests.map(r => `Request ${r.id}${r.names.length ? `, names: ${r.names.map(n => `"${n}"`).join(', ')}` : ''}\n\n${r.actions.map((a, i) => `${i + 1}. ${sentence(a)}`).join('\n')}`).join('\n\n')}

\`\`\`
${shortest.packet.replace(/.{1,120}/g, '$&\n').trimEnd()}
\`\`\`
`
  })
  return `# Requests of the vanilla client

Recorded on ${EXAMPLES}, the shortest one of each action. Made by \`npm run docs\` from \`test/scenarios\`: do not edit it. The
bytes are the packet, from its id on.

${sections.join('\n')}`
}

export const config: DocsConfig = {
  packets: ['item_stack_request', 'item_stack_response', 'inventory_content', 'inventory_slot', 'inventory_transaction', 'container_open', 'container_close', 'container_set_data', 'crafting_data', 'creative_content', 'player_enchant_options', 'update_trade', 'mob_equipment'],
  // long lists that have little to do with inventories
  skip: ['MapInfo'],
  facts,
  files: () => ({ 'examples.md': examples() })
}
