import { packInfo } from '../packs.ts'
import type { Handler } from './handler.ts'

/** Records Resource Packs and legacy Behavior Packs offered by the server during login. */
export const resourcePacksInfo: Handler<'resource_packs_info'> = ({ packs }, packet) => {
  packs.mustAccept = packet.must_accept
  packs.hasScripts = packet.has_scripts
  packs.hasAddons = packet.has_addons ?? false
  packs.resourcePacks = packet.texture_packs.map(({ uuid, version, sub_pack_name: name }) => packInfo(uuid, version, name))
  if (packet.behaviour_packs) {
    packs.behaviorPacks = packet.behaviour_packs.map(({ uuid, version, sub_pack_name: name }) => packInfo(uuid, version, name))
  }
}
