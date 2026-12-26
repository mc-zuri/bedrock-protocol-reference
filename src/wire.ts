// Packets as bytes, without a connection.
import { createRequire } from 'node:module'

const { createDeserializer, createSerializer } = createRequire(import.meta.url)('bedrock-protocol/src/transforms/serializer.js')

export interface Packet { name: string, params: any }

export class Wire {
  private readonly serializer: any
  private readonly deserializer: any

  constructor (version: string) {
    this.serializer = createSerializer(version)
    this.deserializer = createDeserializer(version)
  }

  /** The shield is written differently from other items, so the packets need its network id. */
  setShieldId (id: number): void {
    this.serializer.proto.setVariable('ShieldItemID', id)
    this.deserializer.proto.setVariable('ShieldItemID', id)
  }

  read (bytes: Buffer): Packet {
    const { data, metadata } = this.deserializer.parsePacketBuffer(bytes)
    if (metadata.size !== bytes.length) throw new Error(`${data.name}: read ${metadata.size} of ${bytes.length} bytes`)
    return data
  }

  write (packet: Packet): Buffer {
    return this.serializer.createPacketBuffer(packet)
  }
}
