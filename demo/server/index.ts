// The demo: serves the page, and plays for it. Only for this computer, and with HOST for the network of that address too.
import { createReadStream } from 'node:fs'
import { createServer, type RequestListener } from 'node:http'
import { isIPv4 } from 'node:net'
import { extname, join } from 'node:path'
import { Server } from 'socket.io'
import type { Found, ToPage, ToServer } from '../shared/messages.ts'
import { bundlePage } from './bundle.ts'
import { choices } from './dedicated.ts'
import { findServers } from './lan.ts'
import { Session } from './session.ts'
import { assetFile, viewerProblem } from './viewer.ts'

const PORT = Number(process.env['PORT'] ?? 3000)
/** An address of this computer in its network. Whoever reaches it plays, starts servers and uses the account that is signed in: there is no password. */
const HOST = process.env['HOST']
const ADDRESSES = ['127.0.0.1', ...HOST && HOST !== '127.0.0.1' ? [HOST] : []]
const HOSTS = new Set(['localhost', ...ADDRESSES].map(host => `${host}:${PORT}`))
const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png' }
const PAGE: Record<string, string> = { '/': 'index.html', '/style.css': 'style.css' }

/** The browser keeps the pictures and models of the viewer, in seconds. */
const KEPT = 3600
/** Some of them are large. */
const PIECE = 1 << 20

const problem = viewerProblem()
if (problem) {
  console.error(problem)
  process.exit(1)
}

if (!ADDRESSES.every(address => isIPv4(address) && address !== '0.0.0.0')) {
  console.error(`HOST is one address of this computer, as 192.168.1.10, not ${HOST}`)
  process.exit(1)
}

const serve: RequestListener = (request, response) => {
  // another site cannot read this through a name of its own
  if (!HOSTS.has(request.headers.host ?? '')) { response.writeHead(403).end(); return }
  const { pathname } = new URL(request.url ?? '/', 'http://localhost')
  if (pathname === '/main.js') {
    // made again for each visit: a change shows after a reload
    bundlePage().then(script => { response.writeHead(200, { 'content-type': TYPES['.js'] }).end(script) }, (error: Error) => { response.writeHead(500).end(error.message) })
    return
  }
  const own = PAGE[pathname]
  const file = own ? join(import.meta.dirname, '../web', own) : assetFile(decodeURIComponent(pathname))
  if (!file) { response.writeHead(404).end(); return }
  response.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': own ? 'no-cache' : `max-age=${KEPT}` })
  createReadStream(file, { highWaterMark: PIECE }).on('error', () => { response.destroy() }).pipe(response)
}

const io = new Server<ToServer, ToPage>({
  // a page of another site can open a socket, unless it is refused
  allowRequest: ({ headers: { host, origin } }, answer) => { answer(null, HOSTS.has(host ?? '') && (!origin || HOSTS.has(origin.replace('http://', '')))) }
})
const session = new Session((name, ...args) => {
  io.emit(name, ...args)
  // the proxy may have saved a world
  if (name === 'status' && session.isOut) io.emit('choices', choices())
})

let searching: Promise<void> | undefined
/** One at a time, for all pages. */
function search (tell: (found: Found | null) => void): Promise<void> {
  searching ??= findServers(tell).catch((error: unknown) => { console.error(error) }).finally(() => {
    searching = undefined
    tell(null)
  })
  return searching
}

io.on('connection', socket => {
  socket.emit('choices', choices())
  session.greet()
  socket.on('login', login => { session.login(login) })
  socket.on('search', () => { void search(found => { io.emit('found', found) }) })
  socket.on('answer', yes => { session.answer(yes) })
  socket.on('logout', () => { void session.logout() })
  socket.on('key', (key, pressed) => { session.key(key, pressed) })
  socket.on('releaseKeys', () => { session.releaseKeys() })
  socket.on('goTo', (block, face, options) => { session.goTo(block, face, options) })
  socket.on('stop', () => { session.stop() })
  socket.on('look', look => { session.look(look) })
  socket.on('attack', pressed => { session.attack(pressed) })
  socket.on('use', pressed => { session.use(pressed) })
  socket.on('select', slot => { session.select(slot) })
  socket.on('dropHeld', all => { session.dropHeld(all) })
  socket.on('respawn', () => { session.respawn() })
  socket.on('leaveCredits', () => { session.leaveCredits() })
  socket.on('openInventory', () => { session.openInventory() })
  socket.on('closeScreen', () => { session.closeScreen() })
  socket.on('clickSlot', (id, click) => { session.desk('Click', desk => { desk.click(id, click) }) })
  socket.on('dropCursor', one => { session.desk('Drop', (_, { pointer }) => { pointer.drop(one ? 'right' : 'left') }) })
  socket.on('takeResult', shift => { session.desk('Take', (_, { pointer }) => { pointer.takeResult(shift) }) })
  socket.on('choose', index => { session.desk('Choose', desk => { desk.choose(index) }) })
  socket.on('takeCreative', (entry, shift) => { session.desk('Take', (_, { pointer }) => { pointer.takeCreative(entry, { shift }) }) })
  socket.on('confirmBeacon', (primary, secondary) => { session.desk('Confirm', desk => { desk.confirmBeacon(primary, secondary) }) })
  socket.on('rename', name => { session.desk('Name', (_, { pointer }) => { pointer.type(name) }) })
  socket.on('answerForm', (key, answer) => { session.answerForm(key, answer) })
  socket.on('openSettings', () => { session.openSettings() })
  socket.on('run', task => { session.run(task) })
  socket.on('openStructure', (name, file) => { session.openStructure(name, file) })
  socket.on('cancelTask', () => { session.cancelTask() })
  socket.on('eatWhenHungry', on => { session.eatWhenHungry(on) })
  socket.on('watchDebug', on => { session.watchDebug(on) })
  socket.on('setup', setup => { session.setup(setup) })
  socket.on('give', (item, count) => { session.give(item, count) })
  socket.on('gameMode', mode => { session.gameMode(mode) })
  socket.on('command', line => { session.command(line) })
  // nobody holds them any more
  socket.on('disconnect', () => { session.releaseKeys() })
})

for (const address of ADDRESSES) {
  const http = createServer(serve)
  io.attach(http)
  http.once('error', error => {
    console.error(`${address}:${PORT} can not be opened: ${error.message}`)
    process.exit(1)
  })
  http.listen(PORT, address, () => { console.log(address === '127.0.0.1' ? `http://localhost:${PORT}` : `http://${address}:${PORT}  open to its network, without a password`) })
}

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => { void session.logout().finally(() => { process.exit() }) })
}
