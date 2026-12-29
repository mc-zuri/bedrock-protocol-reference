// What an action fails with.

/**
 * `timeout`: it has not happened in time. `refused`: the server has said no. `not_possible`: it can not be done as things are, and nothing
 * was tried. `cancelled`: its signal, or a call that stops it. `disconnected`: the connection has ended.
 */
export type ActionErrorCode = 'timeout' | 'refused' | 'not_possible' | 'cancelled' | 'disconnected'

/** Every failure of an action: `code` is for the program, `message` for people. */
export class ActionError extends Error {
  readonly code: ActionErrorCode

  constructor (code: ActionErrorCode, message: string, options?: ErrorOptions) {
    super(message, options)
    this.name = new.target.name
    this.code = code
  }
}

/** Something has not come in the ticks that it had. */
export class TimeoutError extends ActionError {
  constructor (message: string, options?: ErrorOptions) { super('timeout', message, options) }
}

/** An action has not worked: something else may be tried. Not so when somebody has stopped it, or the connection has ended. */
export const isFailure = (error: unknown): error is ActionError => error instanceof ActionError && error.code !== 'cancelled' && error.code !== 'disconnected'
