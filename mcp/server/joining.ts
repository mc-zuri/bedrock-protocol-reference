// Finds the server and joins it. What the demo asks its page, an AI is told, so that it can ask the person that it works for.
import { ActionError, BedrockPhysicsEngine, Client } from '../../src/index.ts'
import { connectThrough } from '../../src/client/connection.ts'
import { lookUp, realmOf, type Ask } from '../../demo/server/remote.ts'
import type { Join } from './players.ts'

const PORT = 19132
/** 15 minutes to sign in, in ticks. */
const SIGN_IN = 15 * 60 * 20
/** The codes of invites, and not the names of Realms. */
const INVITE = /^(https:\/\/realms\.gg\/)?[\w-]{11,15}$/

export const join: Join = async ({ host, port = PORT, version = '', username, signIn = false, proxy, realm, trustKey = false }, tell, signal) => {
  let refused: string | undefined
  const ask: Ask = {
    signal,
    say: (message, link) => { tell(`${message}${link ? ` ${link}` : ''}. Tell this to the person whose account it is, and then use connect again: it waits until they have done it.`) },
    confirm: question => {
      if (!trustKey) refused = `${question} Ask the person that you work for, and then use connect with trustKey`
      return Promise.resolve(trustKey)
    },
    choose: (_, choices) => {
      const found = choices.findIndex(name => name.replace(/ \((expired|closed)\)$/, '').toLowerCase() === realm?.toLowerCase())
      if (found < 0) refused = choices.length ? `Say which Realm: ${choices.join(', ')}` : 'The account has no Realms'
      return Promise.resolve(found)
    }
  }
  if (realm === undefined && !host) throw new ActionError('not_possible', 'Say the host of the server, or a Realm')
  if (realm !== undefined && !version) throw new ActionError('not_possible', 'Say the version of the Realm: it does not tell it')
  try {
    const { connection } = realm === undefined
      ? await lookUp({ kind: 'remote', host: host!, port, signIn, ...proxy !== undefined && { proxy } }, version, ask)
      : realmOf({ kind: 'realm', ...INVITE.test(realm) && { invite: realm } }, version, ask)
    const client = new Client(await connectThrough({ ...connection, username }, signal), connection.version, { physics: new BedrockPhysicsEngine() })
    return await client.join({ signal, ...(signIn || realm !== undefined) && { ticks: SIGN_IN } })
  } catch (error) {
    if (refused !== undefined) throw new ActionError('not_possible', refused, { cause: error })
    throw error
  }
}
