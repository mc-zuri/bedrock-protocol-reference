import assert from 'node:assert/strict'
import { test } from 'node:test'
import { particleOf } from './particles.ts'
import { entityOf, joined } from '../../test/support/fake.ts'

test('the pieces of a block, an explosion and what a fish does are told as particles', () => {
  const { client, connection } = joined(), { state: { entities, globals: { registry } } } = client, stone = registry.blocksByName['stone']!.defaultState!, position = { x: 1.5, y: 2.5, z: 3.5 }
  const heard: unknown[] = [], stop = client.events.on('particleSpawn', particle => { heard.push(particle) })
  const told = (name: 'level_event' | 'entity_event', params: object) => { connection.receive(name, params as never); client.step(); return heard.splice(0) }
  const level = (event: string, data: number) => told('level_event', { event, position, data })
  assert.deepEqual(level('particle_destroy', stone), [{ name: 'minecraft:block_destruct', position, block: 'stone' }])
  // the side that is hit is up
  assert.deepEqual(level('particle_punch_block', 1 << 24 | stone), [{ name: 'minecraft:block_destruct', position: { ...position, y: position.y + 0.55 }, block: 'stone' }])
  assert.deepEqual(level('particle_punch_block', 9 << 24 | stone), [{ name: 'minecraft:block_destruct', position, block: 'stone' }])
  assert.deepEqual(level('particle_explosion', 4), [{ name: 'minecraft:huge_explosion_emitter', position }])
  assert.deepEqual([level('particle_destroy', 9_999_999), level('start_rain', 1)], [[], []])
  const hook = (event: string) => told('entity_event', { runtime_entity_id: 7n, event_id: event, data: 0 })
  assert.deepEqual(hook('fish_hook_hook'), [])
  entities.set(7n, entityOf('fishing_hook', 8n, { position }))
  assert.deepEqual([hook('fish_hook_hook'), hook('hurt_animation')], [[{ name: 'minecraft:water_splash_particle_manual', position }], []])
  assert.deepEqual(hook('dragon_puke'), [{ name: 'minecraft:dragon_breath_fire', position, entityId: 7n }])
  assert.equal(particleOf(client.state, { name: 'set_time', params: { time: 1 } }), undefined)
  stop()
  assert.deepEqual(level('particle_destroy', stone), [])
})
