// What a tool is: its input is checked before it runs, and what it fails with is a result too, so that the AI can read it.
import { z } from 'zod'
import type { Vec3 } from '../../src/index.ts'
import type { Outcome, Played } from './played.ts'
import type { Players } from './players.ts'

export interface Context { players: Players, /** Ends when the client takes its request back. */ signal: AbortSignal }
export interface Tool {
  name: string
  description: string
  input: z.ZodObject
  /** It changes nothing. */
  isReadOnly: boolean
  run: (input: Record<string, unknown>, context: Context) => Promise<Outcome>
}

const player = z.string().optional().describe('The name of the player; not needed while there is only one')
export const cellOf = { x: z.int(), y: z.int(), z: z.int() }
export const item = z.string().describe('The name of an item, as oak_planks')

/** For what has no player yet. */
export const plain = <Shape extends z.ZodRawShape>(name: string, description: string, shape: Shape, run: (input: z.infer<z.ZodObject<Shape>>, context: Context) => Promise<string> | string): Tool =>
  ({ name, description, input: z.object(shape), isReadOnly: false, run: async (input, context) => ({ text: await run(input as z.infer<z.ZodObject<Shape>>, context), isError: false }) })

/** Done at once. */
export const quick = <Shape extends z.ZodRawShape>(name: string, description: string, shape: Shape, run: (played: Played, input: z.infer<z.ZodObject<Shape>>, context: Context) => Promise<string | Outcome> | string | Outcome, isReadOnly = false): Tool => ({
  name, description, isReadOnly,
  input: z.object({ ...shape, player }),
  run: async (input, context) => {
    const said = await run(context.players.of(input['player'] as string | undefined), input as z.infer<z.ZodObject<Shape>>, context)
    return typeof said === 'string' ? { text: said, isError: false } : said
  }
})
/** The same for what only tells something. */
export const asks = <Shape extends z.ZodRawShape>(name: string, description: string, shape: Shape, run: (played: Played, input: z.infer<z.ZodObject<Shape>>) => string): Tool => quick(name, description, shape, run, true)

/** Takes a while, and can be stopped: one at a time for each player. */
export const action = <Shape extends z.ZodRawShape>(name: string, description: string, shape: Shape, run: (played: Played, input: z.infer<z.ZodObject<Shape>>, signal: AbortSignal, tell: (progress: string) => void) => Promise<string>): Tool =>
  quick(name, description, shape, (played, input, { signal }) => played.act(name, signal, (stop, tell) => run(played, input, stop, tell)))

export const at = ({ x: ax, y: ay, z: az }: Vec3): Vec3 => ({ x: ax, y: ay, z: az })
