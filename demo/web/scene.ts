// The world in 3D: prismarine-viewer, fed with what the client has.
import * as THREE from 'three'
import { Vec3 } from 'vec3'
import { Viewer } from 'prismarine-viewer/viewer'
import { loadEntityAssets } from 'prismarine-viewer/viewer/lib/bedrock/entity/assets.js'
import { getVersion } from 'prismarine-viewer/viewer/lib/version'
import type { Route, Vec } from '../shared/messages.ts'
import { Blocks, distanceOf, NEAR, orbit, placeOf, wayOf, type Mode } from './camera.ts'
import { look } from './look.ts'
import { Models } from './models.ts'
import { Outline } from './outline.ts'
import { Particles } from './particles.ts'
import { socket } from './page.ts'
import { shapesOf } from './route.ts'
import { Timeline } from './timeline.ts'

const SKIES = ['#8ab4f0', '#33100d', '#15101c']
/** Nearer than this, the camera is in the head of the player. */
const IN_HEAD = 0.6

export class View {
  mode: Mode = 'first'
  readonly timeline = new Timeline()
  readonly viewer: Viewer
  private readonly renderer: THREE.WebGLRenderer
  private readonly models: Models
  private readonly blocks = new Blocks()
  private readonly outline: Outline
  readonly particles: Particles
  private last = performance.now()
  private version: string | undefined
  route: Route | undefined
  /** What of it is in the picture: its line is not made again in each frame. */
  private drawn: { route: Route | undefined, steps: number, shapes: Set<string> } = { route: undefined, steps: 0, shapes: new Set() }
  private readonly container: HTMLElement

  constructor (container: HTMLElement, say: (problem: string) => void) {
    this.container = container
    // the models of the viewer take it from there
    Object.assign(globalThis, { THREE })
    const renderer = this.renderer = new THREE.WebGLRenderer({ antialias: true })
    renderer.setPixelRatio(devicePixelRatio)
    container.prepend(renderer.domElement)
    const viewer = this.viewer = new Viewer(renderer)
    viewer.camera.near = NEAR
    // the viewer does not tell what its workers fail at
    for (const worker of viewer.world.workers) {
      worker.addEventListener('message', ({ data }: MessageEvent<{ type: string, message?: string }>) => { if (data.type === 'error') say(`The viewer: ${data.message ?? ''}`) })
      worker.addEventListener('error', ({ message }) => { say(`The viewer: ${message}`) })
    }
    this.models = new Models(viewer)
    this.outline = new Outline(viewer.scene)
    this.particles = new Particles(viewer.scene)
    socket.on('particles', all => { this.particles.show(all) })
    socket.on('aim', aim => { this.outline.show(aim) })
    new ResizeObserver(() => {
      const { clientWidth: width, clientHeight: height } = container
      renderer.setSize(width, height)
      viewer.camera.aspect = width / Math.max(1, height)
      viewer.camera.updateProjectionMatrix()
    }).observe(container)

    socket.on('world', ({ version, hashes, dimension }) => {
      this.clear()
      viewer.scene.background = new THREE.Color(SKIES[dimension] ?? SKIES[0]!)
      const name = `bedrock_${version}`
      say(getVersion(name) ? '' : `prismarine-viewer cannot draw ${version}`)
      if (!getVersion(name)) return
      viewer.setVersion(name, { blockHashes: hashes })
      if (this.version === name) return
      this.version = name
      this.models.use(null)
      this.particles.use(null)
      void loadEntityAssets(name).then(assets => { if (this.version === name) this.models.use(assets, this.particles.use(assets)) })
    })
    socket.on('column', ({ x, z, blocks }) => { viewer.addColumn(x * 16, z * 16, blocks) })
    socket.on('columnGone', ({ x, z }) => { viewer.removeColumn(x * 16, z * 16) })
    socket.on('block', ({ x, y, z }, layers) => {
      for (const [layer, id] of layers.entries()) if (typeof id === 'number') viewer.setBlockStateId(new Vec3(x, y, z), id, layer)
    })
    socket.on('shapes', section => { this.blocks.add(section) })
    socket.on('pose', pose => { this.timeline.push(pose) })
    socket.on('entities', (changed, gone) => { this.models.change(changed, gone) })
    renderer.setAnimationLoop(() => { this.draw() })
  }

  /** Gets the models of the blocks into the cache of the browser: they are large, and the server has yet to start. */
  prepare (version: string): void {
    const assets = getVersion(`bedrock_${version}`)
    if (assets) void fetch(`blocksStates/${assets}.json`).then(response => response.arrayBuffer()).catch(() => {})
  }

  show (route: Route | undefined): void { this.route = route }

  /** The block under the cursor, and the way out of the side that is seen. */
  pick (x: number, y: number): { block: Vec, face: Vec } | undefined {
    const { left, top, width, height } = this.container.getBoundingClientRect(), ray = new THREE.Raycaster()
    ray.setFromCamera({ x: (x - left) / width * 2 - 1, y: 1 - (y - top) / height * 2 }, this.viewer.camera)
    const [hit] = ray.intersectObjects(Object.values(this.viewer.world.sectionMeshs))
    if (!hit?.face) return undefined
    const { point, face: { normal } } = hit, face = { x: Math.round(normal.x), y: Math.round(normal.y), z: Math.round(normal.z) }
    const inside = (at: number, out: number) => Math.floor(at - out * 0.01)
    return { block: { x: inside(point.x, face.x), y: inside(point.y, face.y), z: inside(point.z, face.z) }, face }
  }

  private drawRoute (): void {
    const { viewer, route } = this, steps = route?.path.length ?? 0
    if (this.drawn.route === route && this.drawn.steps === steps) return
    const shapes = route ? shapesOf(route) : [], now = new Set(shapes.map(({ id }) => id))
    for (const id of this.drawn.shapes) if (!now.has(id)) viewer.updatePrimitive({ id })
    for (const shape of shapes) viewer.updatePrimitive(shape)
    this.drawn = { route, steps, shapes: now }
  }

  private clear (): void {
    this.route = undefined
    this.drawn = { route: undefined, steps: 0, shapes: new Set() }
    this.viewer.resetAll()
    this.particles.clear()
    this.timeline.clear()
    this.blocks.clear()
    this.models.clear()
    this.outline.show(null)
  }

  private draw (): void {
    const { viewer, viewer: { camera } } = this, now = performance.now(), pose = this.timeline.at(now)
    viewer.update()
    if (pose) {
      const { position: { x, y, z }, eyes: height } = pose, eyes = { x, y: y + height, z }, way = wayOf(this.mode === 'walk' ? orbit : look)
      const distance = distanceOf(this.mode, eyes, way, this.blocks), at = placeOf(eyes, way, distance), to = placeOf(eyes, way, -1)
      camera.position.set(at.x, at.y, at.z)
      camera.lookAt(to.x, to.y, to.z)
      this.models.place(now, pose, look, distance > IN_HEAD)
      this.outline.visible = this.mode !== 'walk'
      this.drawRoute()
    }
    this.particles.update((now - this.last) / 1000, camera, { clouds: this.models.clouds(), headOf: id => this.models.headOf(id) })
    this.last = now
    this.renderer.render(viewer.scene, camera)
  }
}
