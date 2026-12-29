// The MCP server as a client starts it, on a real server of Minecraft:
//   BEDROCK_SERVERS=<folder> VERSION=1.21.42 npm --prefix mcp run test:live
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { suite, test } from 'node:test'
import { Client } from '@modelcontextprotocol/client'
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio'
import { VERSIONS } from '../../../src/index.ts'
import { schemaOf } from '../../../src/protocol/schema.ts'
import { installed, startServer } from '../../../test/support/server.ts'

const PLAYER = 'Steve'

for (const { build, version, port } of installed(VERSIONS, 27000)) suite(build, { timeout: 400_000 }, () => {
  test('an AI plays', async t => {
    const nethernet = version.localeCompare('1.26.60', 'en', { numeric: true }) >= 0, y = schemaOf(version).protocol >= 475 ? -60 : 4
    const server = await startServer(build, port, nethernet ? 'nethernet' : 'raknet')
    t.after(() => server.stop())
    // one with NetherNet does not tell its version
    const transport = new StdioClientTransport({ command: process.execPath, args: [join(import.meta.dirname, '../../server/index.ts'), '--host', '127.0.0.1', '--port', String(port), '--username', PLAYER, '--commands', ...nethernet ? ['--version', version] : []], stderr: 'inherit' })
    const client = new Client({ name: 'test', version: '1.0.0' }), errors: Error[] = []
    client.onerror = error => { errors.push(error) }
    await client.connect(transport)
    t.after(() => client.close())
    const ask = async (name: string, args: Record<string, unknown> = {}) => {
      const { content, isError } = await client.callTool({ name, arguments: args }) as { content: Array<{ text: string }>, isError?: boolean }
      return { text: content[0]!.text, isError: isError === true }
    }
    /** What came of it in the end; an error fails the test. */
    const call = async (name: string, args?: Record<string, unknown>) => {
      let { text, isError } = await ask(name, args)
      while (text.startsWith('Not done yet')) ({ text, isError } = await ask('wait'))
      assert.equal(isError, false, `${name}: ${text}`)
      return text
    }
    if (nethernet) assert.match((await ask('connect')).text, /^not_possible: .*key.*trustKey/)
    assert.match(await call('connect', nethernet ? { trustKey: true } : {}), new RegExp(`^${PLAYER} is at`))
    await call('run_command', { command: 'gamerule domobspawning false' })
    for (const command of [`fill 0 ${y} 0 14 ${y + 6} 14 air`, `tp ${PLAYER} 1.5 ${y} 1.5`, `setblock 6 ${y} 1 crafting_table`, `setblock 6 ${y} 3 chest`, `give ${PLAYER} ${schemaOf(version).protocol < 560 ? 'log' : 'oak_log'} 6`, `give ${PLAYER} dirt 64`, `give ${PLAYER} stone 40`]) server.command(command)
    await call('wait', { seconds: 3 })

    await call('goto', { x: 6, y, z: 1, range: 2 })
    assert.match(await call('plan_craft', { item: 'wooden_pickaxe' }), /crafting table/)
    assert.match(await call('craft', { item: 'wooden_pickaxe' }), /^Made 1 wooden_pickaxe/)
    await call('goto', { x: 6, y, z: 3, range: 2 })
    assert.match(await call('chest', { x: 6, y, z: 3, put: [{ item: 'stone', count: 5 }] }), /^Put 5 stone\nIn it: 5 stone/)
    const corner = (x: number, up: number, z: number) => ({ x, y: up, z })
    assert.match(await call('design_building', { design: 'hut', parts: [{ from: corner(0, 0, 0), to: corner(3, 2, 3), block: 'stone' }, { from: corner(1, 0, 1), to: corner(2, 1, 2), block: 'air' }, { from: corner(1, 0, 0), to: corner(1, 1, 0), block: 'air' }] }), /\n38 stone(\[stone_type=stone\])?$/)
    assert.match(await call('build', { design: 'hut', x: 9, y, z: 8, chests: true }), /^Placed 38 blocks\nThe player/)
    assert.match(await call('read_blocks', { fromX: 9, fromY: y, fromZ: 8, toX: 12, toY: y, toZ: 11 }), /\n#\.##\n#\.\.#\n#\.\.#\n####$/)
    await call('goto', { x: 9, y, z: 7, range: 1 })
    assert.match(await call('dig', { x: 9, y, z: 8 }), /^The stone is gone/)
    server.command(`summon cow 4.5 ${y} 6.5`)
    await call('wait', { seconds: 1 })
    assert.match(await call('entities', { type: 'cow' }), /: cow at/)
    assert.match(await call('attack', { entity: 'cow' }), /^The cow is gone, after \d+ hits/)
    server.command('say hello')
    await call('wait', { seconds: 5 })
    assert.match(await call('read_chat'), /hello/)
    assert.match((await ask('goto', { x: 9, y: y + 60, z: 7 })).text, /^not_possible/)
    assert.equal(await call('disconnect'), `${PLAYER} has left`)
    assert.deepEqual(errors, [])
  })
})
