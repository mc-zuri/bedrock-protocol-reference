// What `connect` takes when it is not told: from the command line.
import type { Login } from './players.ts'

export const defaults: Partial<Login> = {}
export const setDefaults = (given: { [Key in keyof Login]?: Login[Key] | undefined }): void => { Object.assign(defaults, Object.fromEntries(Object.entries(given).filter(([, value]) => value !== undefined))) }
