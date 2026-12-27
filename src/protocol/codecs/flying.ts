import type { Context } from '../items.ts'
import type { PacketsIn, PacketsOut } from '../packets.ts'

type Say<Name extends keyof PacketsOut> = { [K in Name]: { readonly name: K, readonly params: PacketsOut[K] } }[Name]

export interface FlyingContext {
  readonly player: { readonly settings?: PacketsIn['adventure_settings'] | undefined, readonly abilities: { readonly mayFly: boolean } }
  readonly globals: Pick<Context, 'version'>
}

const MAY_FLY = 0x40, FLYING = 0x200

/** The player begins or ends to fly. From 1.20.30 the input says it, from 1.19.1 it is asked for, and before that the client gives back what the server has set. */
export function flies ({ player: { settings, abilities: { mayFly } }, globals: { version } }: FlyingContext, flags: readonly string[]): Say<'request_ability' | 'adventure_settings'> | undefined {
  const flying = flags.includes('start_flying')
  if (version.inputFlags.has('start_flying') || !(flying || flags.includes('stop_flying'))) return undefined
  if (version.asksToFly) return { name: 'request_ability', params: { ability: 'flying', value_type: 'bool', bool_value: flying, float_val: 0 } }
  if (!settings) return undefined
  const value = (settings.flags._value & ~(MAY_FLY | FLYING)) | (mayFly ? MAY_FLY : 0) | (flying ? FLYING : 0)
  return { name: 'adventure_settings', params: { ...settings, flags: { ...settings.flags, _value: value, allow_flight: mayFly, flying } } }
}
