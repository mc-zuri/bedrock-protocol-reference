// The particles of the game: of effects, explosions, broken blocks and what the entities give off.
import * as THREE from 'three'
import type { EntityAssets } from 'prismarine-viewer/viewer/lib/bedrock/entity/assets.js'
import { ParticleSystem } from 'prismarine-viewer/viewer/lib/bedrock/particles/system.js'
import type { ParticleView } from '../shared/messages.ts'
import { blockColor } from './colors.ts'

/** Blocks whose pieces are kept ready. */
const KEPT = 12
/** Those of an effect that the game itself puts there, one by one. */
const MANUAL = /_manual$/

export class Particles {
  private readonly scene: THREE.Scene
  private assets: EntityAssets | null = null
  private system: ParticleSystem | undefined
  /** The pieces of a block have its texture, so each has a system of its own. */
  private readonly blocks = new Map<string, ParticleSystem>()

  constructor (scene: THREE.Scene) { this.scene = scene }

  use (assets: EntityAssets | null): ParticleSystem | undefined {
    this.clear()
    this.system?.dispose()
    this.assets = assets
    this.system = assets ? new ParticleSystem(this.scene, assets) : undefined
    return this.system
  }

  /** How many are in the picture. */
  get count (): number { return [this.system, ...this.blocks.values()].reduce((sum, system) => sum + (system?.count() ?? 0), 0) }

  show (all: ParticleView[]): void {
    for (const { name, position, block } of all) {
      if (block) this.of(block)?.spawn(name, { position })
      else if (MANUAL.test(name)) this.system?.emit(name, position, { count: 4 })
      else this.system?.spawn(name, { position })
    }
  }

  update (seconds: number, camera: THREE.Camera): void {
    this.system?.update(seconds, camera)
    for (const system of this.blocks.values()) system.update(seconds, camera)
  }

  clear (): void {
    this.system?.clear()
    for (const system of this.blocks.values()) system.dispose()
    this.blocks.clear()
  }

  private of (block: string): ParticleSystem | undefined {
    const { assets } = this, known = this.blocks.get(block)
    if (known || !assets) return known
    for (const [name, system] of this.blocks) if (this.blocks.size >= KEPT && !system.count()) { system.dispose(); this.blocks.delete(name) }
    const made = new ParticleSystem(this.scene, assets, { atlases: { 'atlas.terrain': assets.texture(`blocks/${block}`) ?? plain(block) } })
    this.blocks.set(block, made)
    return made
  }
}

/** For a block that has no texture of its name. */
function plain (block: string): THREE.Texture {
  const texture = new THREE.DataTexture(new Uint8Array([...blockColor(block), 255]), 1, 1, THREE.RGBAFormat)
  texture.needsUpdate = true
  return texture
}
