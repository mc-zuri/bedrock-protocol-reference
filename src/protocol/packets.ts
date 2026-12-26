// The packets of all versions as one set of types; generated/Bedrock.d.ts is made (npm run types).
import type { NBT, Tags, TagType } from 'prismarine-nbt'
import type { MCProtocol } from './generated/Bedrock.js'

export type { MCProtocol, NBT }
export type Tag = Tags[TagType]

/** What the server sends, by packet name. */
export type PacketsIn = MCProtocol.Bedrock.Read.Clientbound.Packets
/** What the client sends, by packet name. */
export type PacketsOut = MCProtocol.Bedrock.Write.Serverbound.Packets
/** What a recording has of the client. */
export type PacketsSent = MCProtocol.Bedrock.Read.Serverbound.Packets

export type ContainerName = Extract<MCProtocol.Bedrock.Read.Types.ContainerSlotType, string>
export type WindowType = Extract<MCProtocol.Bedrock.Read.Types.WindowType, string>
export type WindowId = MCProtocol.Bedrock.Read.Types.WindowID
export type GameMode = MCProtocol.Bedrock.Read.Types.GameMode

type KeysOf<U> = U extends unknown ? keyof U : never
type ValueOf<U, K extends PropertyKey> = U extends unknown ? K extends keyof U ? U[K] : never : never
/** One object with the fields of every member of a union: what a version does not have is undefined. */
export type Merged<U> = { [K in KeysOf<U>]?: ValueOf<U, K> | undefined }
export type Element<A> = A extends ReadonlyArray<infer E> ? E : never

export interface Vec3 { x: number, y: number, z: number }
