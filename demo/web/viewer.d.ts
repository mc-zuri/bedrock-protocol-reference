// The parts of prismarine-viewer that the page uses: the bundle takes it from the checkout.
declare module 'prismarine-viewer/viewer' {
  import type { Object3D, PerspectiveCamera, Scene, WebGLRenderer } from 'three'
  export class Viewer {
    constructor (renderer: WebGLRenderer)
    scene: Scene
    camera: PerspectiveCamera
    world: { workers: Worker[], sectionMeshs: Record<string, Object3D>, sectionsOutstanding: Set<string> }
    setVersion (version: string, options?: { blockHashes?: boolean }): boolean
    /** In blocks. */
    addColumn (x: number, z: number, chunk: string): void
    removeColumn (x: number, z: number): void
    setBlockStateId (position: unknown, stateId: number, layer?: number): void
    updateEntity (entity: { id: string, name?: string, pos?: { x: number, y: number, z: number }, width?: number, height?: number, itemName?: string, delete?: boolean }): void
    /** The id alone takes it away. */
    updatePrimitive (primitive: { id: string, type?: 'line' | 'points' | 'boxgrid', points?: Array<{ x: number, y: number, z: number }>, start?: object, end?: object, color?: number, size?: number }): void
    resetAll (): void
    update (): void
  }
}

declare module 'prismarine-viewer/viewer/lib/bedrock/entity/assets.js' {
  import type { Object3D, Texture } from 'three'
  export interface Motion { position: { x: number, y: number, z: number }, yaw: number, headYaw: number, pitch: number, bodyYaw?: number | undefined, onGround?: boolean, inWater?: boolean }
  /** The caller places its object and turns it; it faces -z. */
  export class BedrockEntity {
    readonly object: Object3D
    findBone (name: string): { group: Object3D } | null
    /** Where its effects show. */
    particles: unknown
    setState (state: { metadata?: Record<string, unknown>, equipment?: Record<string, string>, held?: string | undefined, offhand?: string | undefined, vehicle?: string | undefined, name?: string }): void
    setMotion (motion: Motion): void
    setCamera (position: { x: number, y: number, z: number }): void
    update (seconds: number): void
    dispose (): void
  }
  export interface EntityAssets {
    /** By its path in the packs: null when there is none. */
    texture (path: string): Texture | null
    has (identifier: string): boolean
    create (identifier: string): BedrockEntity
    player (): BedrockEntity
  }
  /** Null when the version has none. */
  export function loadEntityAssets (version: string): Promise<EntityAssets | null>
}

declare module 'prismarine-viewer/viewer/lib/bedrock/particles/system.js' {
  import type { Camera, Scene, Texture } from 'three'
  import type { EntityAssets } from 'prismarine-viewer/viewer/lib/bedrock/entity/assets.js'
  export class ParticleSystem {
    constructor (scene: Scene, assets: EntityAssets, options?: { atlases?: Record<string, Texture> })
    /** Does nothing for an effect that is not known. */
    spawn (name: string, options: { position: { x: number, y: number, z: number }, direction?: { x: number, y: number, z: number }, variables?: Record<string, number> }): unknown
    emit (name: string, position: { x: number, y: number, z: number }, options?: { count?: number }): boolean
    update (seconds: number, camera: Camera): void
    count (): number
    clear (): void
    dispose (): void
  }
}

declare module 'prismarine-viewer/viewer/lib/version' {
  /** The version whose assets draw a version, or null. */
  export function getVersion (version: string): string | null
}
