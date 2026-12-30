// The form before the game: which server, and how.
import { SETUPS, type Choices, type Found, type Login, type Status, type Target } from '../shared/messages.ts'
import { $, socket } from './page.ts'

type Kind = Target['kind']
const STAGES: Record<Status['stage'], string> = { out: '', server: 'Starting…', joining: 'Joining…', playing: 'Playing…' }
const field = <Of extends HTMLElement = HTMLInputElement>(id: string) => $<Of>(id)
const form = field<HTMLFormElement>('login'), server = field<HTMLSelectElement>('server'), version = field<HTMLSelectElement>('version'), world = field<HTMLSelectElement>('saved-world')
const hashes = field('hashes'), cache = field('cache'), proxy = field('proxy'), save = field('save'), host = field('host'), port = field('port'), signIn = field('sign-in'), socks = field('socks'), invite = field('invite')
const button = field<HTMLButtonElement>('login-button'), search = field<HTMLButtonElement>('search'), list = $('found')

let choices: Choices = { versions: [], worlds: [] }
let status: Status = { stage: 'out' }
/** A world that NetherNet has found: it has no address. */
let networkId: string | undefined

const kind = () => server.value as Kind
let shown: Kind | undefined
/** The saved world that is chosen. */
const chosenWorld = () => kind() === 'internal' ? choices.worlds.find(({ name }) => name === world.value) : undefined

/** Shows what belongs to the kind of server, with the versions that it can have. */
function arrange (): void {
  const now = kind(), fixed = chosenWorld()?.version, remote = now === 'remote'
  const wanted = fixed ?? (remote ? shown === now ? version.value : '' : version.value || localStorage.getItem('version'))
  shown = now
  for (const part of form.querySelectorAll<HTMLElement>('[data-for]')) part.hidden = !part.dataset['for']!.split(' ').includes(now)
  const versions = choices.versions.filter(({ build }) => now !== 'dedicated' || build)
  version.replaceChildren(
    ...(remote ? [new Option('That of the server', '')] : []),
    ...versions.map(one => new Option(now === 'dedicated' ? `${one.version}  (server ${one.build})` : one.version, one.version, false, one.version === wanted))
  )
  version.disabled = fixed !== undefined
  // the server decides
  hashes.disabled = remote || !versions.find(one => one.version === version.value)?.hashes
  if (hashes.disabled) hashes.checked = false
  // the relay that saves goes to the server by itself
  proxy.disabled = remote && socks.value.trim() !== ''
  if (proxy.disabled) proxy.checked = false
  save.disabled = !proxy.checked
  const nothing = now === 'dedicated' && !versions.length
  button.disabled = status.stage !== 'out' || nothing
  if (status.stage === 'out' && !status.message) say(nothing ? choices.problem ?? '' : '')
}

function say (message: string, link?: string): void {
  const parts: Array<string | Node> = [message]
  if (link?.startsWith('https://')) parts.push(' ', Object.assign(document.createElement('a'), { href: link, target: '_blank', rel: 'noreferrer', textContent: link }))
  $('message').replaceChildren(...parts)
}

function targetOf (data: FormData): Target {
  if (kind() === 'internal') return { kind: 'internal', ...(world.value && { world: world.value }) }
  if (kind() === 'remote') return { kind: 'remote', host: host.value.trim(), port: port.valueAsNumber || 19132, signIn: signIn.checked, ...(networkId && { networkId }), ...(socks.value.trim() && { proxy: socks.value.trim() }) }
  if (kind() === 'realm') return { kind: 'realm', ...(invite.value.trim() && { invite: invite.value.trim() }) }
  return { kind: 'dedicated', world: data.get('world') === 'flat' ? 'flat' : 'normal', gameMode: data.get('gameMode') === 'creative' ? 'creative' : 'survival', setups: SETUPS.filter(setup => data.getAll('setup').includes(setup)) }
}

function add (found: Found): void {
  const item = document.createElement('li'), choose = Object.assign(document.createElement('button'), { type: 'button', textContent: `${found.name || 'A server'}  ${found.version ?? ''}` })
  choose.append(Object.assign(document.createElement('small'), { textContent: found.transport === 'raknet' ? `${found.host}:${found.port}` : 'NetherNet' }))
  choose.addEventListener('click', () => {
    networkId = found.transport === 'nethernet' ? found.networkId : undefined
    host.value = found.transport === 'raknet' ? found.host : found.name
    port.value = found.transport === 'raknet' ? String(found.port) : ''
    version.value = found.version ?? ''
  })
  item.append(choose)
  list.append(item)
}

/** What was chosen for the player last time. */
function remember (): void {
  const boxes = [...form.querySelectorAll<HTMLInputElement>('[name=setup]')], before = localStorage.getItem('setups')?.split(' ')
  for (const box of boxes) {
    if (before) box.checked = before.includes(box.value)
    box.addEventListener('change', () => { localStorage.setItem('setups', boxes.filter(({ checked }) => checked).map(({ value }) => value).join(' ')) })
  }
}

export function listenToLogin (begins: (version: string) => void): void {
  remember()
  socket.on('choices', now => {
    const before = world.value
    choices = now
    world.replaceChildren(new Option('All blocks, in a grid', ''), ...now.worlds.map(({ name, version: of }) => new Option(`${name}  (${of})`, name, false, name === before)))
    arrange()
  })
  socket.on('status', now => {
    status = now
    const { stage, message, link, question, choices: offered } = now
    $('cancel').hidden = stage === 'out'
    $('question').hidden = !question
    $('question-text').textContent = question ?? ''
    for (const id of ['yes', 'no']) $(id).hidden = !!offered
    $('question-choices').replaceChildren(...(offered ?? []).map((name, i) => {
      const choose = Object.assign(document.createElement('button'), { type: 'button', textContent: name })
      choose.addEventListener('click', () => { socket.emit('answer', i) })
      return choose
    }))
    say(message ?? STAGES[stage], link)
    arrange()
  })
  socket.on('found', found => {
    if (found) add(found)
    else {
      search.disabled = false
      search.textContent = 'Search again'
      if (!list.childElementCount) list.textContent = 'No server has answered'
    }
  })
  search.addEventListener('click', () => {
    search.disabled = true
    search.textContent = 'Searching…'
    list.replaceChildren()
    socket.emit('search')
  })
  for (const yes of [true, false]) $(yes ? 'yes' : 'no').addEventListener('click', () => { socket.emit('answer', yes) })
  for (const one of [server, version, world, proxy, socks]) one.addEventListener('change', arrange)
  // another address is another server
  for (const one of [host, port]) one.addEventListener('input', () => { networkId = undefined })
  form.addEventListener('submit', event => {
    event.preventDefault()
    const target = targetOf(new FormData(form)), login: Login = { version: version.value, hashes: hashes.checked, cache: cache.checked, target, ...((target.kind === 'dedicated' || target.kind === 'remote') && proxy.checked && { save: save.value.trim() }) }
    if (version.value) localStorage.setItem('version', version.value)
    say('')
    button.disabled = true
    begins(version.value)
    socket.emit('login', login)
  })
}
