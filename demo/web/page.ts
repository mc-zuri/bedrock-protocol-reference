// What all parts of the page use.
import { io, type Socket } from 'socket.io-client'
import type { ToPage, ToServer } from '../shared/messages.ts'

export const socket: Socket<ToPage, ToServer> = io()

export function $<E extends HTMLElement = HTMLElement> (id: string): E {
  const element = document.getElementById(id)
  if (!element) throw new Error(`No #${id}`)
  return element as E
}
