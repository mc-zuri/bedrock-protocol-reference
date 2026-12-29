// The world in 3D: prismarine-viewer, fed with what the client has.
import * as THREE from 'three'
import { Vec3 } from 'vec3'
import { Viewer } from 'prismarine-viewer/viewer'
import { loadEntityAssets } from 'prismarine-viewer/viewer/lib/bedrock/entity/assets.js'
import { getVersion } from 'prismarine-viewer/viewer/lib/version'
import { Blocks, distanceOf, NEAR, placeOf, wayOf, type Mode } from './camera.ts'
import { look } from './look.ts'
import { Models } from './models.ts'
import { socket } from './page.ts'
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
  private version: string | undefined

  constructor (container: HTMLElement, say: (problem: string) => void) {
    // the models of the viewer take it from there
    Object.assign(globalThis, { THREE })
    const renderer = this.renderer = new THREE.WebGLRenderer({ antialias: true })
    renderer.setPixelRatio(devicePixelRatio)
    container.prepend(renderer.domElement)
    const viewer = this.viewer = new Viewer(renderer)
    viewer.camera.near = NEAR
    this.models = new Models(viewer)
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
      void loadEntityAssets(name).then(assets => { if (this.version === name) this.models.use(assets) })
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

  private clear (): void {
    this.viewer.resetAll()
    this.timeline.clear()
    this.blocks.clear()
    this.models.clear()
  }

  private draw (): void {
    const { viewer, viewer: { camera } } = this, now = performance.now(), pose = this.timeline.at(now)
    viewer.update()
    if (pose) {
      const { position: { x, y, z }, eyes: height } = pose, eyes = { x, y: y + height, z }, way = wayOf(look)
      const distance = distanceOf(this.mode, eyes, way, this.blocks), at = placeOf(eyes, way, distance), to = placeOf(eyes, way, -1)
      camera.position.set(at.x, at.y, at.z)
      camera.lookAt(to.x, to.y, to.z)
      this.models.place(now, pose, look, distance > IN_HEAD)
    }
    this.renderer.render(viewer.scene, camera)
  }
}
