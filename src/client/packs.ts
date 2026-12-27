// Read-only view of negotiated Resource Packs, Behavior Packs, and experiments.
import type { Client } from './client.ts'
import type { Experiment, PackInfo } from '../state/packs.ts'

export class Packs {
  private readonly client: Client

  constructor (client: Client) { this.client = client }

  get mustAccept (): boolean { return this.client.state.packs.mustAccept }
  get hasScripts (): boolean { return this.client.state.packs.hasScripts }
  get hasAddons (): boolean { return this.client.state.packs.hasAddons }
  get resourcePacks (): readonly PackInfo[] { return this.client.state.packs.resourcePacks }
  get behaviorPacks (): readonly PackInfo[] { return this.client.state.packs.behaviorPacks }
  get experiments (): readonly Experiment[] { return this.client.state.packs.experiments }

  hasResourcePack (uuid: string): boolean { return this.resourcePacks.some(p => p.uuid === uuid) }
  hasBehaviorPack (uuid: string): boolean { return this.behaviorPacks.some(p => p.uuid === uuid) }
  hasExperiment (name: string): boolean { return this.experiments.some(e => e.name === name && e.enabled) }
}
