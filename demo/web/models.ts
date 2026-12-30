// The player and the other entities, with the models of their version.
import * as THREE from 'three'
import type { Viewer } from 'prismarine-viewer/viewer'
import type { BedrockEntity, EntityAssets } from 'prismarine-viewer/viewer/lib/bedrock/entity/assets.js'
import type { Body, Cloud, EntityView, Pose, Vec } from '../shared/messages.ts'
import { turnOf } from './projectiles.ts'
import { wrap } from './look.ts'

/** The server says where an entity is every few ticks: it slides there for this long. */
const SLIDE = 150
/** What has no model is a box. */
const BOX = 0.6
const BOAT = /(boat|raft)$/
/** A boat is turned by so many degrees from the way it goes. */
const BOAT_FRONT = -90
const between = (a: number, b: number, t: number): number => a + (b - a) * t

/** The game shows these without a model. */
const BARE = new Set(['area_effect_cloud', 'lightning_bolt'])

interface Entity { view: EntityView, from: EntityView, since: number, model?: BedrockEntity, box?: THREE.Object3D }

export class Models {
  private readonly viewer: Viewer
  private assets: EntityAssets | null = null
  private readonly entities = new Map<string, Entity>()
  private player: BedrockEntity | undefined
  private last = performance.now()
  /** Where the effects of the models show. */
  private particles: unknown
  /** From the hand of the player to its fishing hook. */
  private readonly line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineBasicMaterial({ color: 0x202020 }))

  constructor (viewer: Viewer) {
    this.viewer = viewer
    this.line.frustumCulled = false
    this.line.visible = false
    viewer.scene.add(this.line)
  }

  use (assets: EntityAssets | null, particles?: unknown): void {
    this.particles = particles
    this.dropPlayer()
    for (const entity of this.entities.values()) this.drop(entity)
    this.assets = assets
  }

  /** The clouds that are there now. */
  clouds (): Array<{ cloud: Cloud, position: Vec }> { return [...this.entities.values()].flatMap(({ view: { cloud, position } }) => cloud ? [{ cloud, position }] : []) }

  /** Where the head of an entity is, and where it points. */
  headOf (id: string): { position: Vec, direction: Vec } | undefined {
    const head = this.entities.get(id)?.model?.findBone('head')?.group
    if (!head) return undefined
    const position = new THREE.Vector3().setFromMatrixPosition(head.matrixWorld)
    return { position, direction: new THREE.Vector3(0, 0, -1).transformDirection(head.matrixWorld) }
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
      this.player.particles = this.particles
      this.viewer.scene.add(this.player.object)
    }
    if (this.player) {
      this.player.object.visible = isVisible
      dress(this.player, pose, pose.vehicle?.type)
      // who sits in a boat turns the head and not the body
      const bodyYaw = pose.vehicle && BOAT.test(pose.vehicle.type) ? pose.vehicle.yaw + BOAT_FRONT : undefined
      this.move(this.player, { position: pose.position, ...look, headYaw: look.yaw, bodyYaw, onGround: pose.onGround, inWater: pose.inWater }, seconds, pose.flags.includes('gliding'))
    }
    this.line.visible = false
    for (const entity of this.entities.values()) {
      if (entity.view.item || BARE.has(entity.view.type)) continue
      const { type, position, yaw, headYaw, pitch } = viewAt(entity, now), name = `minecraft:${type}`
      if (!entity.model && !entity.box) {
        if (this.assets?.has(name)) entity.model = type === 'player' ? this.assets.player() : this.assets.create(name)
        else entity.box = new THREE.Mesh(new THREE.BoxGeometry(BOX, BOX, BOX).translate(0, BOX / 2, 0), new THREE.MeshBasicMaterial({ color: 0x9aa0a6 }))
        if (entity.model) entity.model.particles = this.particles
        this.viewer.scene.add(entity.model?.object ?? entity.box!)
      }
      if (entity.model) dress(entity.model, entity.view)
      if (entity.view.hooked) this.drawLine(pose, look, isVisible, position)
      const turn = turnOf(type, { yaw, pitch })
      if (entity.model && turn) {
        this.move(entity.model, { position, ...turn }, seconds)
        entity.model.object.rotation.set(turn.x, turn.y, 0, 'YXZ')
      } else if (entity.model) this.move(entity.model, { position, yaw, headYaw, pitch }, seconds)
      else entity.box?.position.set(position.x, position.y, position.z)
    }
  }

  /** From the tip of the rod: before the eyes, or at the hand of the model. */
  private drawLine ({ position: { x, y, z }, eyes }: Pose, { yaw }: { yaw: number }, isOutside: boolean, hook: Vec): void {
    const turn = yaw * Math.PI / 180, [ahead, right, up] = isOutside ? [0.9, 0.4, eyes - 0.1] : [0.7, 0.35, eyes - 0.15]
    const points = this.line.geometry.getAttribute('position') as THREE.BufferAttribute
    points.setXYZ(0, x - Math.sin(turn) * ahead - Math.cos(turn) * right, y + up, z + Math.cos(turn) * ahead - Math.sin(turn) * right)
    points.setXYZ(1, hook.x, hook.y + 0.15, hook.z)
    points.needsUpdate = true
    this.line.visible = true
  }

  private move (model: BedrockEntity, motion: { position: Vec, yaw: number, headYaw: number, pitch: number, bodyYaw?: number | undefined, onGround?: boolean, inWater?: boolean }, seconds: number, isGliding = false): void {
    const { position: { x, y, z }, yaw } = motion
    model.object.position.set(x, y, z)
    model.object.rotation.y = Math.PI - yaw * Math.PI / 180
    // the legs hardly move in the air: they go by how far it gets
    model.setMotion({ ...motion, ...(isGliding && { position: { x: 0, y: 0, z: 0 } }) })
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

/** What it holds and wears, and how it moves. */
function dress (model: BedrockEntity, { flags, held, offhand, armor }: Body, vehicle?: string): void {
  model.setState({ metadata: { flags: Object.fromEntries(flags.map(flag => [flag, true])) }, held, offhand, vehicle, equipment: { ...(held && { mainhand: held }), ...(offhand && { offhand }), ...armor } })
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
