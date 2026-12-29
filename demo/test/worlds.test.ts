import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import prismarineChunk from 'prismarine-chunk'
import prismarineRegistry from 'prismarine-registry'
import { connect } from '../../src/client/connection.ts'
import { BedrockPhysicsEngine, Client, VERSIONS } from '../../src/index.ts'
import type { PacketIn } from '../../src/protocol/wire.ts'
import { runtimeIdAt } from '../../src/state/index.ts'
import type { Running } from '../server/running.ts'
import { blankPackets } from '../server/worlds/blank.ts'
import { filesOf, type SentColumnClass } from '../server/worlds/columns.ts'
import { startInternal } from '../server/worlds/internal.ts'
import { changedBy, startProxy } from '../server/worlds/proxy.ts'
import { SavedWorld, savedWorlds } from '../server/worlds/saved.ts'
import { grid, gridState, saved } from '../server/worlds/source.ts'

/** A busy computer needs some time for the columns. */
const LONG = { ticks: 600 }
const folder = mkdtempSync(join(tmpdir(), 'demo-worlds-'))
after(() => { rmSync(folder, { recursive: true }) })

function session (version: string, hashes: boolean) {
  const registry = prismarineRegistry(`bedrock_${version}`)
  registry.handleStartGame({ block_network_ids_are_hashes: hashes })
  return { registry, Column: prismarineChunk(registry) as SentColumnClass }
}
async function visit ({ connection }: Running, does: (client: Client) => Promise<void>, chunkCache = false): Promise<void> {
  const client = await new Client(connect({ ...connection, username: 'Player' }), connection.version, { physics: new BedrockPhysicsEngine(), chunkCache }).join()
  try {
    await does(client)
    assert.deepEqual(client.problems, [])
  } finally { client.disconnect() }
}
/** How many states of the grid the client has, all of them right. */
function statesIn ({ state: { world } }: Client): number {
  const { blockStates } = world.registry as unknown as { blockStates: Array<{ stateId: number }> }
  let known = 0
  for (let x = 0; x < 200; x++) for (let z = 0; z < 200; z++) {
    const number = gridState(blockStates.length, x, z), id = number === undefined ? undefined : runtimeIdAt(world, { x, y: 4, z })
    if (id === undefined) continue
    assert.equal(id, blockStates[number!]!.stateId, `${x} ${z}`)
    known++
  }
  return known
}

test('every version can write the packets with nothing in them', () => {
  const { createSerializer, createDeserializer } = createRequire(import.meta.url)('bedrock-protocol/src/transforms/serializer') as Record<'createSerializer' | 'createDeserializer', (version: string) => { createPacketBuffer: (packet: object) => Buffer, parsePacketBuffer: (packet: Buffer) => { data: { name: string } } }>
  for (const version of VERSIONS) {
    const blank = blankPackets(version), [writer, reader] = [createSerializer(version), createDeserializer(version)]
    for (const name of ['start_game', 'resource_packs_info', 'resource_pack_stack', 'level_chunk', 'network_chunk_publisher_update']) {
      assert.equal(reader.parsePacketBuffer(writer.createPacketBuffer({ name, params: blank(name) })).data.name, name, version)
    }
  }
})

test('the name of a world is no path, and a world is of one version', () => {
  for (const name of ['', '..', 'a/b', 'a\\b', 'C:', ' a', 'a ', 'a.', '.a', 'x'.repeat(41)]) assert.throws(() => SavedWorld.open(name, folder), /The name of a world/)
  assert.throws(() => SavedWorld.open('none', folder), /There is no saved world/)
  SavedWorld.forSaving('one', '1.21.42', folder)
  assert.throws(() => SavedWorld.forSaving('one', '1.26.70', folder), /is of 1\.21\.42/)
  mkdirSync(join(folder, 'other'))
  assert.throws(() => SavedWorld.forSaving('other', '1.21.42', folder), /not a saved world/)
  assert.deepEqual(savedWorlds(folder), [], 'nobody has been in it')
  assert.deepEqual(savedWorlds(join(folder, 'nowhere')), [])
})

test('a column that was saved with hashes is read with numbers', () => {
  const [from, to] = [session('1.21.42', true), session('1.21.42', false)], column = new from.Column({ x: 2, z: 3 })
  const id = (registry: typeof to.registry, name: string) => registry.blocksByName[name]!.defaultState!
  column.setBlockStateId({ x: 1, y: 70, z: 2 }, id(from.registry, 'stone'))
  column.setBlockStateId({ x: 1, y: 70, z: 2, l: 1 }, id(from.registry, 'water'))
  const read = filesOf(to.registry, to.Column).read(filesOf(from.registry, from.Column).write(column))
  assert.deepEqual([read.x, read.z, read.getBlockStateId({ x: 1, y: 70, z: 2 }), read.getBlockStateId({ x: 1, y: 70, z: 2, l: 1 }), read.getBlockStateId({ x: 1, y: 71, z: 2 })], [2, 3, id(to.registry, 'stone'), id(to.registry, 'water'), id(to.registry, 'air')])
  assert.equal(column.getBlockStateId({ x: 1, y: 70, z: 2 }), id(from.registry, 'stone'), 'the one that was saved stays as it is')
})

test('the columns that a packet changes', () => {
  const changed = (name: string, params: object) => changedBy({ name, params } as PacketIn).map(({ x, z }) => [x, z])
  assert.deepEqual(changed('level_chunk', { x: 1, z: -2 }), [[1, -2]])
  assert.deepEqual(changed('subchunk', { x: 1, y: 0, z: 2 }), [[1, 2]])
  assert.deepEqual(changed('subchunk', { origin: { x: 1, y: 0, z: 2 }, entries: [{ dx: 1, dy: 0, dz: -1 }] }), [[2, 1]])
  assert.deepEqual(changed('update_block', { position: { x: -1, y: 0, z: 16 } }), [[-1, 1]])
  assert.deepEqual(changed('update_subchunk_blocks', { blocks: [{ position: { x: 1, y: 0, z: 1 } }], extra: [{ position: { x: 17, y: 0, z: 1 } }] }), [[0, 0], [1, 0]])
  assert.deepEqual(changed('text', {}), [])
})

test('a proxy saves the world of a server, and the internal server has it again', { concurrency: true }, async t => {
  await Promise.all(['1.16.201', '1.18.0', '1.19.1', '1.21.42', '1.26.70'].map(version => t.test(version, async () => {
    const world = SavedWorld.forSaving(version, version, folder), proxy = await startProxy(await startInternal({ version, hashes: true, source: grid }), world)
    let seen = 0, at = 0
    try {
      await visit(proxy, async client => {
        seen = await client.until(() => { const known = statesIn(client); return known > 5000 && known }, 'the blocks', LONG)
        client.input.setKey('forward', true)
        await client.wait(20)
        client.input.clearKeys()
        await client.wait(20)
        at = client.player.position.x
      })
    } finally { await proxy.stop() }
    assert.deepEqual(proxy.problems, [])
    assert.ok(savedWorlds(folder).some(({ name }) => name === version))
    // with the other kind of ids
    const again = await startInternal({ version, hashes: false, source: (registry, Column) => saved(SavedWorld.open(version, folder), registry, Column) })
    try {
      await visit(again, async client => {
        await client.until(() => statesIn(client) >= seen * 0.9, 'the blocks again', LONG)
        assert.ok(Math.abs(client.player.position.x - at) < 1, 'where the player was last')
        await client.wait(1)
      }, true)
    } finally { await again.stop() }
    assert.deepEqual(again.problems, [])
  })))
})
