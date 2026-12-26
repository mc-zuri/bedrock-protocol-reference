// Packets as bytes, without a connection.
import { createRequire } from 'node:module'
import type { PacketsIn, PacketsOut, PacketsSent } from './protocol/index.ts'

interface Proto { setVariable: (name: string, value: number) => void }
interface Serializer { proto: Proto, createPacketBuffer: (packet: { name: string, params: unknown }) => Buffer }
interface Deserializer { proto: Proto, parsePacketBuffer: (bytes: Buffer) => { data: AnyPacket, metadata: { size: number } } }

type Named<Packets> = { [Name in keyof Packets]: { name: Name, params: Packets[Name] } }
export type PacketIn<Name extends keyof PacketsIn = keyof PacketsIn> = Named<PacketsIn>[Name]
export type PacketOut<Name extends keyof PacketsOut = keyof PacketsOut> = Named<PacketsOut>[Name]
/** A packet of a recording, from the client or the server. */
export type AnyPacket = PacketIn | Named<PacketsSent>[keyof PacketsSent]

const { createDeserializer, createSerializer }: {
  createDeserializer: (version: string) => Deserializer
  createSerializer: (version: string) => Serializer
} = createRequire(import.meta.url)('bedrock-protocol/src/transforms/serializer.js')

export class Wire {
  private readonly serializer: Serializer
  private readonly deserializer: Deserializer

  constructor (version: string) {
    this.serializer = createSerializer(version)
    this.deserializer = createDeserializer(version)
  }

  /** The shield is written differently from other items, so the packets need its network id. */
  setShieldId (id: number): void {
    this.serializer.proto.setVariable('ShieldItemID', id)
    this.deserializer.proto.setVariable('ShieldItemID', id)
  }

  read (bytes: Buffer): AnyPacket {
    const { data, metadata } = this.deserializer.parsePacketBuffer(bytes)
    if (metadata.size !== bytes.length) throw new Error(`${data.name}: read ${metadata.size} of ${bytes.length} bytes`)
    return data
  }

  write (packet: PacketOut | AnyPacket): Buffer { return this.serializer.createPacketBuffer(packet) }
}
