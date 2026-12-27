// Resource packs, behavior packs, and active experiments negotiated during login.

export interface PackInfo {
  uuid: string
  version: string
  subPackName?: string | undefined
}

export interface Experiment {
  name: string
  enabled: boolean
}

export interface PacksState {
  mustAccept: boolean
  hasScripts: boolean
  hasAddons: boolean
  resourcePacks: PackInfo[]
  behaviorPacks: PackInfo[]
  experiments: Experiment[]
}

export const createPacks = (): PacksState => ({
  mustAccept: false,
  hasScripts: false,
  hasAddons: false,
  resourcePacks: [],
  behaviorPacks: [],
  experiments: []
})

export const packInfo = (uuid: string, version: string, subPackName: string): PackInfo => ({ uuid, version, ...(subPackName && { subPackName }) })
