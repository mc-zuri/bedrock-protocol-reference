// Around the block that the crosshair is on: its outline, and the cracks while it breaks.
import * as THREE from 'three'
import type { Aim } from '../shared/messages.ts'

const STAGES = 10
/** A bit larger than the block: else the two shine through each other. */
const GROW = 0.004
const CUBE = new THREE.BoxGeometry(1, 1, 1), EDGES = new THREE.EdgesGeometry(CUBE)

export class Outline {
  private readonly group = new THREE.Group()
  private readonly line = new THREE.LineBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.6 })
  private readonly cracks = new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.MultiplyBlending, premultipliedAlpha: true, alphaTest: 0.5, depthWrite: false })
  private stages: THREE.Texture[] | undefined
  /** The boxes that are drawn. */
  private drawn = ''

  constructor (scene: THREE.Scene) { scene.add(this.group) }

  set visible (visible: boolean) { this.group.visible = visible }

  show (aim: Aim | null): void {
    const { block, broken } = aim ?? {}, boxes = JSON.stringify(block?.boxes ?? [])
    if (boxes !== this.drawn) {
      this.drawn = boxes
      this.group.remove(...this.group.children)
      for (const [x0 = 0, y0 = 0, z0 = 0, x1 = 1, y1 = 1, z1 = 1] of block?.boxes ?? []) {
        for (const one of [new THREE.LineSegments(EDGES, this.line), new THREE.Mesh(CUBE, this.cracks)]) {
          one.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)
          one.scale.set(x1 - x0 + GROW, y1 - y0 + GROW, z1 - z0 + GROW)
          one.renderOrder = 1
          this.group.add(one)
        }
      }
    }
    if (block) this.group.position.set(block.at.x, block.at.y, block.at.z)
    this.cracks.visible = broken !== undefined
    if (broken === undefined) return
    const stage = this.textures()[Math.min(STAGES - 1, Math.floor(broken * STAGES))]!
    if (this.cracks.map === stage) return
    this.cracks.map = stage
    this.cracks.needsUpdate = true
  }

  private textures (): THREE.Texture[] {
    return this.stages ??= Array.from({ length: STAGES }, (_, i) => {
      const map = new THREE.TextureLoader().load(`textures/1.16.4/blocks/destroy_stage_${i}.png`)
      map.magFilter = map.minFilter = THREE.NearestFilter
      return map
    })
  }
}
