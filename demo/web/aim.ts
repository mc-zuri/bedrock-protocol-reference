// Under the crosshair: what it is on, and how long that takes to break.
import { $, socket } from './page.ts'

socket.on('aim', aim => {
  const { label = '', broken, takes, block } = aim ?? {}
  const time = takes === null ? 'cannot be broken' : takes && takes > 1 ? `hold for ${takes.toFixed(1)} s` : ''
  $('aim').textContent = [label, block && (broken === undefined ? time : `${Math.floor(broken * 100)}%`)].filter(Boolean).join(' · ')
})
