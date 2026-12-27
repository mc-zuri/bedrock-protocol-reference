// Pluggable physics engine interface: keeps src/state pure while allowing prismarine-physics or custom simulators.
import type { AuthInputPhysics } from '../protocol/codecs/player_auth_input.ts'
import type { PacketIn } from '../protocol/wire.ts'
import type { LatchedInput } from '../state/input.ts'
import type { ClientState } from '../state/state.ts'

export interface PhysicsEngine {
  /** Called for each inbound server packet during Phase 1 (after applyPacket) so rewind/prediction state stays in sync. */
  handlePacket?: (packet: PacketIn) => void
  /** Runs one 50 ms simulation step during Phase 3 using latched hardware input, returning computed movement fields. */
  step: (state: ClientState, input: LatchedInput) => AuthInputPhysics | undefined
}
