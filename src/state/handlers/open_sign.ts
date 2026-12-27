import type { Handler } from './handler.ts'

export const openSign: Handler<'open_sign'> = ({ screen }, { position, is_front: front }) => { screen.sign = { position, front } }
