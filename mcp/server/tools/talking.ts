// The chat, signs, forms and commands.
import { z } from 'zod'
import { action, asks, at, cellOf, item, quick, type Tool } from '../tool.ts'
import { place } from '../words.ts'
import { answer, formText } from './form-text.ts'

export const talking: Tool[] = [
  quick('say', 'Writes a line in the chat, to all or to one player', { text: z.string().min(1).max(512), to: z.string().optional() }, async ({ client: { chat } }, { text, to }, { signal }) => {
    // a command has a tool of its own, which has to be allowed
    const line = text.replace(/[\r\n]+/g, ' ').replace(/^\/+/, '')
    if (to === undefined) chat.say(line)
    else await chat.whisper(to, line, { signal })
    return 'Written'
  }),
  quick('read_chat', 'What others and the server have written since the last time', {}, played => played.readChat().join('\n') || 'Nothing new'),
  quick('answer_form', 'Answers the form or the dialogue that status shows: presses a button, or fills in values. Without both it is closed.', {
    button: z.string().optional().describe('Its text'), values: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).optional().describe('By the texts of the fields; those that are not said stay as they are')
  }, async ({ client }, given, { signal }) => {
    const done = answer(client, given)
    // often another one comes
    await client.wait(10, { signal })
    const next = formText(client)
    return next === undefined ? done : `${done}. Now this is open:\n${next}`
  }),
  action('place_sign', 'Places a sign of the player on a block or its side, and writes on it', { item: item.describe('As oak_sign'), ...cellOf, side: z.enum(['up', 'north', 'south', 'west', 'east']).optional().describe('Default: up'), text: z.string().describe('Up to four lines') },
    async ({ client, client: { player, writing, state } }, { item: wanted, side = 'up', text, ...against }, signal) => {
      await player.equip(wanted, 'mainhand', { signal })
      const where = await player.place(at(against), { face: ({ up: 1, north: 2, south: 3, west: 4, east: 5 } as const)[side], signal })
      await client.until(() => state.screen.sign && client.world.blockEntityAt(where), 'the sign to write on', { signal })
      writing.sign(text)
      return `The sign is at ${place(where)}`
    }),
  asks('read_signs', 'What is written on the signs around', { distance: z.number().max(64).optional().describe('Default: 16') }, ({ client: { world } }, { distance = 16 }) => world.findBlocks(/(^|_)sign$/, { distance }).map(({ position }) => {
    const tags = world.blockEntityAt(position)?.value, side = (name: string) => { const tag = tags?.[name]; return tag?.type === 'compound' ? (tag.value as Record<string, { value: unknown } | undefined>)['Text']?.value : undefined }
    return `${place(position)}: ${JSON.stringify([side('FrontText') ?? tags?.['Text']?.value, side('BackText')].filter(Boolean).join(' / '))}`
  }).join('\n') || 'No signs')
]

export const command: Tool = quick('run_command', 'Runs a command of the game, when the server lets the player do so', { command: z.string().describe('As time set day') }, async ({ client: { commands } }, { command: line }, { signal }) => {
  const { ok, messages } = await commands.run(line, { signal })
  return { text: messages.join('\n') || (ok ? 'Done' : 'It has done nothing'), isError: !ok }
})
