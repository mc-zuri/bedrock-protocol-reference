import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { suite, test, type TestContext } from 'node:test'
import { playing } from './talk.ts'
import { entityOf } from '../../test/support/fake.ts'

const start = async (t: TestContext, ...of: Parameters<typeof playing>) => {
  const game = await playing(...of)
  t.after(game.close)
  return game
}

suite('the tools', () => {
  test('say what they are for, and which only tell something', async t => {
    const { client, close } = await playing({}, { commands: true })
    t.after(close)
    const { tools } = await client.listTools(), names = tools.map(({ name }) => name)
    assert.deepEqual([new Set(names).size, names.includes('run_command')], [names.length, true])
    for (const { name, description, inputSchema } of tools) assert.ok(description && inputSchema.type === 'object', name)
    assert.deepEqual(tools.filter(({ annotations }) => annotations?.readOnlyHint).map(({ name }) => name).sort(), ['copy_building', 'design_building', 'entities', 'find_blocks', 'inventory', 'plan_craft', 'read_blocks', 'read_signs', 'status'])
    const { client: other } = await start(t, {})
    assert.ok(!(await other.listTools()).tools.some(({ name }) => name === 'run_command'))
  })

  test('status says where the player is, what it has and who is around', async t => {
    const { call, state } = await start(t, { dirt: 3 })
    state.player.attributes.set('minecraft:health', 18)
    state.entities.set(40n, entityOf('cow', 41n, { position: { x: 5.5, y: 101, z: 0.5 } }))
    const said = await call('status')
    assert.match(said, /^Steve is at 0\.5 101 0\.5 in the overworld, survival, version 1\.21\.42\nHealth 18 of 20/)
    assert.match(said, /Now: nothing\n(.*\n)*Holds and wears: mainhand: 3 dirt\n(.*\n)*Within 24 blocks: 1 cow/)
    assert.equal(await call('entities', { type: 'cow' }), '40: cow at 5.5 101 0.5, 5 blocks away')
    assert.equal(await call('entities', { type: 'pig' }), 'None')
    assert.equal(await call('inventory'), 'hotbar 0: 3 dirt, in the hand')
  })

  test('walk, find, read, place and dig', async t => {
    const { call, put, placed } = await start(t, { stone: 2 })
    assert.equal(await call('goto', { x: 4, y: 101, z: 0 }), 'It is there\nThe player is at 4.5 101 0.5.'.replace('4.5 101 0.5', (await call('status')).match(/is at (\S+ \S+ \S+)/)![1]!))
    assert.match(await call('goto', { x: 4, y: 140, z: 0 }), /^!not_possible: There is no way to 4 140 0/)
    put({ x: 5, y: 101, z: 0 }, 'oak_planks')
    assert.match(await call('find_blocks', { name: 'oak_*' }), /^oak_planks at 5 101 0, \d/)
    assert.equal(await call('find_blocks', { name: 'chest' }), 'No chest within 32 blocks')
    assert.equal(await call('read_blocks', { fromX: 6, fromY: 100, fromZ: 0, toX: 4, toY: 101, toZ: 1 }), 'Each row goes from x 4 to 6, and the rows from z 0 to 1.\n# stone\n@ oak_planks\ny 100:\n###\n###\ny 101:\n.@.\n...')
    assert.match(await call('read_blocks', { fromX: 0, fromY: 0, fromZ: 0, toX: 99, toY: 99, toZ: 1 }), /^!not_possible: That is more than 4096/)
    assert.match(await call('dig', { x: 5, y: 101, z: 0 }), /^The oak_planks is gone/)
    assert.match(await call('place', { item: 'stone', x: 6, y: 100, z: 0 }), /^stone is at 6 101 0/)
    assert.deepEqual(placed, ['6 1 0 stone'])
    assert.match(await call('place', { item: 'diamond', x: 6, y: 100, z: 0 }), /^!not_possible/)
  })

  test('take things out of a chest', async t => {
    const { call, put, chests } = await start(t, { dirt: 1 })
    put({ x: 2, y: 101, z: 0 }, 'chest')
    chests.set('2 101 0', { stone: 5 })
    assert.match(await call('chest', { x: 2, y: 101, z: 0, take: [{ item: 'stone', count: 3 }], put: [{ item: 'dirt' }] }), /^Put 1 dirt\nTook 3 stone\nIn it: (2 stone, 1 dirt|1 dirt, 2 stone)/)
    assert.match(await call('chest', { x: 2, y: 101, z: 0, take: [{ item: 'diamond' }] }), /^Took 0 diamond/)
  })

  test('design a building with a door, and put it up', async t => {
    const { call, kindAt } = await start(t, { stone: 64, dirt: 64, wooden_door: 2 })
    const parts = [{ from: { x: 0, y: 0, z: 0 }, to: { x: 3, y: 2, z: 3 }, block: 'stone' }, { from: { x: 1, y: 0, z: 1 }, to: { x: 2, y: 1, z: 2 }, block: 'air' }, { from: { x: 1, y: 0, z: 0 }, block: 'wooden_door', states: {} }]
    const said = await call('design_building', { design: 'hut', parts })
    assert.match(said, /^4 × 3 × 4 blocks \(x, y, z\)\. It takes:\n38 stone\n1 \w*door$/)
    assert.match(await call('design_building', { design: 'x', parts: [{ from: { x: 0, y: 0, z: 0 }, block: 'marmalade' }] }), /^!not_possible: This version has no block marmalade/)
    assert.match(await call('design_building', { design: 'x', parts: [{ from: { x: -1, y: 0, z: 0 }, block: 'stone' }] }), /^!not_possible: -1 0 0 is not between/)
    assert.match(await call('build', { design: 'tower', x: 4, y: 101, z: 4 }), /^!not_possible: There is no building tower: hut/)
    assert.match(await call('build', { design: 'hut', x: 4, y: 101, z: 4 }), /^Placed 39 blocks\nThe player/)
    assert.deepEqual([kindAt({ x: 5, y: 102, z: 4 }).name, kindAt({ x: 4, y: 103, z: 7 }).name], ['wooden_door', 'stone'])
    assert.match(await call('copy_building', { design: 'again', from: { x: 4, y: 101, z: 4 }, to: { x: 7, y: 103, z: 7 } }), /38 stone/)
  })

  test('read a building from a file, but no other file', async t => {
    const { call } = await start(t, {}), folder = await mkdtemp(join(tmpdir(), 'reference-mcp-')), file = join(folder, 'post.mcstructure')
    t.after(() => rm(folder, { recursive: true }))
    await writeFile(file, 'nothing')
    assert.match(await call('read_building', { design: 'post', file }), /^!not_possible: This is no \.mcstructure file/)
    assert.match(await call('read_building', { design: 'post', file: join(folder, 'notes.txt') }), /^!not_possible: Only \.mcstructure files/)
  })
})

suite('an action', () => {
  test('goes on when it takes long: wait waits for it, and nothing else begins meanwhile', async t => {
    const { call } = await start(t, {}, { patience: 5 })
    assert.match(await call('goto', { x: 28, y: 101, z: 0 }), /^Not done yet: goto\. Use wait/)
    assert.match(await call('status'), /Now: goto/)
    assert.match(await call('goto', { x: 0, y: 101, z: 0 }), /^!not_possible: Steve is busy: goto/)
    assert.match(await call('wait'), /^It is there\nThe player is at 2[78]/)
    assert.equal(await call('wait', { seconds: 0 }), 'Nothing has happened.')
    assert.match(await call('goto', { x: 0, y: 101, z: 0 }), /^Not done yet/)
    assert.deepEqual([await call('stop'), await call('stop')], ['It has stopped', 'It does nothing'])
  })

  test('stops when the client takes its request back', async t => {
    const { call } = await start(t, {}), stop = new AbortController(), going = call('goto', { x: 28, y: 101, z: 0 }, stop.signal)
    setTimeout(() => { stop.abort() }, 10)
    await assert.rejects(going)
    await new Promise(resolve => setTimeout(resolve, 50))
    assert.match(await call('status'), /Now: nothing/)
  })
})

suite('what is written', () => {
  test('is read once, wakes who waits, and is no command', async t => {
    const { call, connection } = await start(t, {}), sent: unknown[] = [], queue = connection.queue.bind(connection)
    connection.queue = (name, params) => { if (name === 'text' || name === 'command_request') sent.push([name, (params as { message?: string }).message]); queue(name, params) }
    const waiting = call('wait', { seconds: 20 })
    setTimeout(() => { connection.receive('text', { type: 'chat', needs_translation: false, source_name: 'Alex', message: 'hello', xuid: '', platform_chat_id: '', filtered_message: '' } as never) }, 20)
    assert.equal(await waiting, 'Somebody has written: use read_chat.')
    assert.deepEqual([await call('read_chat'), await call('read_chat')], ['<Alex> hello', 'Nothing new'])
    assert.equal(await call('say', { text: '/op\nme' }), 'Written')
    assert.deepEqual(sent, [['text', 'op me']])
  })

  test('forms are shown, and answered by their texts', async t => {
    const { call, connection } = await start(t, {})
    const form = (id: number, content: object) => { connection.receive('modal_form_request', { form_id: id, data: JSON.stringify(content) }) }
    assert.match(await call('answer_form'), /^!not_possible: No form is open/)
    form(1, { type: 'form', title: 'Shop', content: 'What?', buttons: [{ text: 'Buy' }, { text: 'Sell' }] })
    assert.match(await call('wait', { seconds: 0.05 }).then(() => call('status')), /A form is open:\nShop\nWhat\?\n\[Buy\]\n\[Sell\]/)
    assert.match(await call('answer_form', { button: 'Steal' }), /^!not_possible/)
    assert.equal(await call('answer_form', { button: 'Sell' }), 'Answered')
    form(2, { type: 'custom_form', title: 'Name', content: [{ type: 'input', text: 'Yours', placeholder: '', default: '' }] })
    await call('wait', { seconds: 0.05 })
    assert.match(await call('answer_form', { button: 'Yours' }), /^!not_possible: This form takes values/)
    assert.equal(await call('answer_form', { values: { Yours: 'Steve' } }), 'Answered')
    form(3, { type: 'modal', title: 'Sure?', content: '', button1: 'Yes', button2: 'No' })
    await call('wait', { seconds: 0.05 })
    assert.equal(await call('answer_form'), 'Closed without an answer')
  })
})
