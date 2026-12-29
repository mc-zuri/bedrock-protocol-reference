// The demo: serves the page, and plays for it. Only for this computer.
import { createReadStream } from 'node:fs'
import { createServer } from 'node:http'
import { extname, join } from 'node:path'
import { Server } from 'socket.io'
import type { ToPage, ToServer } from '../shared/messages.ts'
import { bundlePage } from './bundle.ts'
import { choices } from './dedicated.ts'
import { Session } from './session.ts'
import { assetFile, viewerProblem } from './viewer.ts'

const PORT = Number(process.env['PORT'] ?? 3000)
const HOSTS = new Set([`localhost:${PORT}`, `127.0.0.1:${PORT}`])
const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png' }
const PAGE: Record<string, string> = { '/': 'index.html', '/style.css': 'style.css' }

const problem = viewerProblem()
if (problem) {
  console.error(problem)
  process.exit(1)
}

const http = createServer((request, response) => {
  // another site cannot read this through a name of its own
  if (!HOSTS.has(request.headers.host ?? '')) { response.writeHead(403).end(); return }
  const { pathname } = new URL(request.url ?? '/', 'http://localhost')
  if (pathname === '/main.js') {
    // made again for each visit: a change shows after a reload
    bundlePage().then(script => { response.writeHead(200, { 'content-type': TYPES['.js'] }).end(script) }, (error: Error) => { response.writeHead(500).end(error.message) })
    return
  }
  const file = PAGE[pathname] ? join(import.meta.dirname, '../web', PAGE[pathname]) : assetFile(decodeURIComponent(pathname))
  if (!file) { response.writeHead(404).end(); return }
  response.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' })
  createReadStream(file).on('error', () => { response.destroy() }).pipe(response)
})

const io = new Server<ToServer, ToPage>(http, {
  // a page of another site can open a socket, unless it is refused
  allowRequest: ({ headers: { host, origin } }, answer) => { answer(null, HOSTS.has(host ?? '') && (!origin || HOSTS.has(origin.replace('http://', '')))) }
})
const session = new Session((name, ...args) => { io.emit(name, ...args) })

io.on('connection', socket => {
  socket.emit('choices', choices())
  session.greet()
  socket.on('login', login => { session.login(login) })
  socket.on('logout', () => { void session.logout() })
  socket.on('key', (key, pressed) => { session.key(key, pressed) })
  socket.on('releaseKeys', () => { session.releaseKeys() })
  socket.on('goTo', (block, face, options) => { session.goTo(block, face, options) })
  socket.on('stop', () => { session.stop() })
  socket.on('look', look => { session.look(look) })
  // nobody holds them any more
  socket.on('disconnect', () => { session.releaseKeys() })
})

http.listen(PORT, '127.0.0.1', () => { console.log(`http://localhost:${PORT}`) })

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => { void session.logout().finally(() => { process.exit() }) })
}
