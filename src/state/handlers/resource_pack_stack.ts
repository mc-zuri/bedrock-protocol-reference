import { packInfo } from '../packs.ts'
import type { Handler } from './handler.ts'

/** Records active pack stacks and enabled experiments from resource_pack_stack. */
export const resourcePackStack: Handler<'resource_pack_stack'> = ({ packs }, packet) => {
  packs.mustAccept = packet.must_accept
  packs.resourcePacks = packet.resource_packs.map(({ uuid, version, name }) => packInfo(uuid, version, name))
  if (packet.behavior_packs) {
    packs.behaviorPacks = packet.behavior_packs.map(({ uuid, version, name }) => packInfo(uuid, version, name))
  }
  packs.experiments = packet.experiments.map(({ name, enabled }) => ({ name, enabled }))
}
