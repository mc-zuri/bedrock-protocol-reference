// The player and the other entities, with the models of their version.
import * as THREE from 'three'
import type { Viewer } from 'prismarine-viewer/viewer'
import type { BedrockEntity, EntityAssets } from 'prismarine-viewer/viewer/lib/bedrock/entity/assets.js'
import type { EntityView, Pose, Vec } from '../shared/messages.ts'
import { wrap } from './look.ts'

/** The server says where an entity is every few ticks: it slides there for this long. */
const SLIDE = 150
/** What has no model is a box. */
const BOX = 0.6
const between = (a: number, b: number, t: number): number => a + (b - a) * t

interface Entity { view: EntityView, from: EntityView, since: number, model?: BedrockEntity, box?: THREE.Object3D }

export class Models {
  private readonly viewer: Viewer
  private assets: EntityAssets | null = null
  private readonly entities = new Map<string, Entity>()
  private player: BedrockEntity | undefined
  private last = performance.now()

  constructor (viewer: Viewer) { this.viewer = viewer }

  use (assets: EntityAssets | null): void {
    this.dropPlayer()
    for (const entity of this.entities.values()) this.drop(entity)
    this.assets = assets
  }

  clear (): void { this.change([], [...this.entities.keys()]) }

  change (changed: EntityView[], gone: string[]): void {
    const now = performance.now()
    for (const view of changed) {
      const known = this.entities.get(view.id)
      this.entities.set(view.id, { ...known, view, from: known ? viewAt(known, now) : view, since: now })
      if (view.item) this.viewer.updateEntity({ id: view.id, name: 'item', pos: view.position, width: 0.25, height: 0.25, itemName: view.item })
    }
    for (const id of gone) {
      const entity = this.entities.get(id)
      if (entity) this.drop(entity)
      this.entities.delete(id)
    }
  }

  /** Puts all of them where they are now. */
  place (now: number, pose: Pose, look: { yaw: number, pitch: number }, isVisible: boolean): void {
    const seconds = Math.min(0.1, (now - this.last) / 1000)
    this.last = now
    if (!this.player && this.assets?.has('minecraft:player')) {
      this.player = this.assets.player()
      this.viewer.scene.add(this.player.object)
    }
    if (this.player) {
      this.player.object.visible = isVisible
      this.player.setState({ metadata: { flags: { sneaking: pose.sneaking, sprinting: pose.sprinting } } })
      this.move(this.player, { position: pose.position, ...look, headYaw: look.yaw, onGround: pose.onGround }, seconds)
    }
    for (const entity of this.entities.values()) {
      if (entity.view.item) continue
      const { type, position, yaw, headYaw, pitch } = viewAt(entity, now), name = `minecraft:${type}`
      if (!entity.model && !entity.box) {
        if (this.assets?.has(name)) entity.model = type === 'player' ? this.assets.player() : this.assets.create(name)
        else entity.box = new THREE.Mesh(new THREE.BoxGeometry(BOX, BOX, BOX).translate(0, BOX / 2, 0), new THREE.MeshBasicMaterial({ color: 0x9aa0a6 }))
        this.viewer.scene.add(entity.model?.object ?? entity.box!)
      }
      if (entity.model) this.move(entity.model, { position, yaw, headYaw, pitch }, seconds)
      else entity.box?.position.set(position.x, position.y, position.z)
    }
  }

  private move (model: BedrockEntity, motion: { position: Vec, yaw: number, headYaw: number, pitch: number, onGround?: boolean }, seconds: number): void {
    const { position: { x, y, z }, yaw } = motion
    model.object.position.set(x, y, z)
    model.object.rotation.y = Math.PI - yaw * Math.PI / 180
    model.setMotion(motion)
    model.setCamera(this.viewer.camera.position)
    model.update(seconds)
  }

  private dropPlayer (): void {
    if (this.player) this.viewer.scene.remove(this.player.object)
    this.player?.dispose()
    this.player = undefined
  }

  private drop (entity: Entity): void {
    if (entity.view.item) this.viewer.updateEntity({ id: entity.view.id, delete: true })
    if (entity.model) this.viewer.scene.remove(entity.model.object)
    if (entity.box) this.viewer.scene.remove(entity.box)
    entity.model?.dispose()
    delete entity.model
    delete entity.box
  }
}

function viewAt ({ view, from, since }: Entity, now: number): EntityView {
  const t = Math.min(1, (now - since) / SLIDE), turned = (a: number, b: number) => a + wrap(b - a) * t
  return {
    ...view,
    position: { x: between(from.position.x, view.position.x, t), y: between(from.position.y, view.position.y, t), z: between(from.position.z, view.position.z, t) },
    yaw: turned(from.yaw, view.yaw),
    headYaw: turned(from.headYaw, view.headYaw),
    pitch: between(from.pitch, view.pitch, t)
  }
}
