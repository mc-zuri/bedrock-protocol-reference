import assert from 'node:assert/strict'
import { test } from 'node:test'
import { building } from '../../test/support/building.ts'
import { join } from '../server/joining.ts'
import type { Login } from '../server/players.ts'
import { talking } from './talk.ts'

test('some players at once: a tool wants to know which, and names do not differ by case', async t => {
  const { call, close, players } = await talking(() => Promise.resolve(building({}).client))
  t.after(close)
  assert.match(await call('status'), /^!not_possible: No player is on a server: use connect first/)
  await call('connect', { username: 'One' })
  await call('connect', { username: 'Two' })
  assert.match(await call('status'), /^!not_possible: Say which player: One, Two/)
  assert.match(await call('status', { player: 'two' }), /^Two is at/)
  assert.match(await call('status', { player: 'Three' }), /There is no player Three, but One, Two/)
  assert.match(await call('connect', { username: 'ONE' }), /^!not_possible: One is on a server already/)
  assert.equal(await call('disconnect', { player: 'One' }), 'One has left')
  assert.deepEqual(players.names, ['Two'])
  // the server ends it
  players.of().client.disconnect()
  await new Promise(setImmediate)
  assert.deepEqual(players.names, [])
})

test('who has to sign in is told so at once, and the next call waits for the player', async t => {
  const logins: Login[] = [], signedIn = Promise.withResolvers<undefined>()
  const { call, close } = await talking(async (login, tell) => {
    logins.push(login)
    tell('Sign in with the code ABC')
    await signedIn.promise
    return building({}).client
  })
  t.after(close)
  assert.equal(await call('connect', { username: 'Steve', signIn: true, host: 'example' }), 'Sign in with the code ABC')
  const second = call('connect', { username: 'Steve' })
  signedIn.resolve(undefined)
  assert.match(await second, /^Steve is at/)
  assert.deepEqual(logins, [{ username: 'Steve', signIn: true, host: 'example' }])
})

test('what it cannot join with is said before anything is tried', async t => {
  const { call, close } = await talking(join)
  t.after(close)
  assert.match(await call('connect'), /^!not_possible: Say the host of the server, or a Realm/)
  assert.match(await call('connect', { realm: 'Ours' }), /^!not_possible: Say the version of the Realm/)
  assert.match(await call('connect', { host: '127.0.0.1', port: 1, proxy: 'socks5://127.0.0.1:1' }), /^!error: Choose the version/)
})
