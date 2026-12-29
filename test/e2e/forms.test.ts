// The forms of a script and the words of an NPC on a real server, answered by the client.
//   BEDROCK_SERVERS=<folder> npm run test:e2e        VERSION=1.26.70 for one of them, SHARD=1/4 for a part of them
import assert from 'node:assert/strict'
import { suite, test } from 'node:test'
import { Client } from '../../src/client/client.ts'
import { connect } from '../../src/client/connection.ts'
import { BedrockPhysicsEngine } from '../../src/physics/bedrock.ts'
import { schemaOf } from '../../src/protocol/schema.ts'
import { VERSIONS } from '../../src/protocol/versions.ts'
import { writtenIn } from '../../src/state/form-text.ts'
import { hasForms } from '../support/pack.ts'
import { installed, startServer } from '../support/server.ts'

const PLAYER = 'Tester'
/** The protocols of the first versions with NPCs that speak, and of those whose scripts have headers and labels, or close a form. */
const DIALOGUES = schemaOf('1.17.10').protocol, ELEMENTS = schemaOf('1.21.90').protocol, CLOSES = schemaOf('1.21.42').protocol
const [shard = 1, shards = 1] = (process.env['SHARD'] ?? '1/1').split('/').map(Number)
const servers = installed(VERSIONS, 23000).filter((_, i) => i % shards === shard - 1)

for (const { build, version, port } of servers) suite(build, { timeout: 180_000 }, () => {
  test('forms', async t => {
    const nethernet = version.localeCompare('1.26.60', 'en', { numeric: true }) >= 0, { protocol } = schemaOf(version)
    const server = await startServer(build, port, nethernet ? 'nethernet' : 'raknet', { pack: true })
    try {
      const client = new Client(connect({ host: '127.0.0.1', port, version, username: PLAYER, ...(nethernet ? { transport: 'nethernet', nethernet: { signalling: 'http', onServerKey: () => true } } : { transport: 'raknet' }) }), version, { physics: new BedrockPhysicsEngine() })
      await client.join()
      await client.wait(40)
      const { chat, forms } = client, wait = { ticks: 200 }
      const show = (form: string) => { server.command(`scriptevent reference:${form}`) }
      /** What the script has got. */
      const answer = async (form: string) => {
        const message = await chat.waitFor(({ message }) => writtenIn(message, {}).startsWith(`${form} {`), wait), said = writtenIn(message.message, {})
        return JSON.parse(said.slice(said.indexOf('{'))) as object
      }
      const skipForms = { skip: !hasForms(build) }, elements = protocol >= ELEMENTS

      await t.test('presses a button, and closes the form', skipForms, async () => {
        for (const [does, expected] of [['last', { selection: 2 }], ['close', { canceled: 'UserClosed' }]] as const) {
          const next = forms.nextActionForm(wait)
          show('action')
          const form = await next
          assert.deepEqual([form.title, form.content, form.buttons], ['Apple', '§lbody Yes', [{ text: 'plain' }, { text: 'No', image: { type: 'path', data: 'textures/items/apple' } }, { text: 'last' }]])
          assert.deepEqual(form.elements.map(({ type }) => type), elements ? ['header', 'label', 'button', 'button', 'divider', 'button'] : ['button', 'button', 'button'])
          const said = answer('action')
          if (does === 'close') form.cancel()
          else form.select(does)
          assert.deepEqual(await said, expected)
        }
      })
      await t.test('answers a question', skipForms, async () => {
        const next = forms.nextMessageForm(wait)
        show('message')
        const form = await next, said = answer('message')
        assert.deepEqual([form.title, form.content, [form.button1, form.button2].sort()], ['message', 'sure?', ['first', 'second']])
        // older script modules send the buttons the other way round
        form.choose('second')
        assert.deepEqual(await said, { selection: 1 })
      })
      await t.test('fills in a form', skipForms, async () => {
        const next = forms.nextModalForm(wait)
        show('modal')
        const form = await next, said = answer('modal')
        assert.deepEqual([form.fields.length, form.submitText], [elements ? 7 : 4, protocol >= ELEMENTS ? 'Send it' : form.submitText])
        form.submit({ name: 'Alex', size: 7, color: 'red' })
        const { formValues } = await said as { formValues: unknown[] }
        assert.deepEqual(formValues.filter(value => value !== null), ['Alex', true, 7, 0])
      })
      await t.test('a form that comes while another is open is refused, and the server closes that one', { skip: !hasForms(build) || protocol < CLOSES }, async () => {
        const next = forms.nextActionForm(wait)
        show('action')
        await next
        const refused = answer('message')
        show('message')
        assert.deepEqual(await refused, { canceled: 'UserBusy' })
        const closed = answer('action')
        show('close')
        assert.ok('canceled' in await closed)
        assert.equal(forms.current, undefined)
      })
      await t.test('listens to an NPC, presses its button and leaves', { skip: protocol < DIALOGUES }, async () => {
        const { x, y, z } = client.player.position, opened = chat.waitFor(/opened/, wait), next = forms.nextNpc(wait)
        server.command(`summon npc ${Math.floor(x) + 2} ${Math.floor(y)} ${Math.floor(z)}`)
        await client.until(() => client.entities.nearest('npc', 10), 'the NPC', wait)
        server.command(`dialogue open @e[type=npc] ${PLAYER} reference_npc`)
        const npc = await next
        assert.deepEqual([npc.name, npc.text, npc.buttons], ['Guide', 'one Apple', ['first', 'second']])
        await opened
        const pressed = chat.waitFor(/pressed/, wait), closed = chat.waitFor(/closed/, wait)
        npc.select('second')
        assert.match((await pressed).message, /pressed second/)
        npc.close()
        await closed
        assert.equal(forms.npc, undefined)
      })
      assert.deepEqual(client.state.problems, [])
      client.disconnect()
    } finally { await server.stop() }
  })
})
