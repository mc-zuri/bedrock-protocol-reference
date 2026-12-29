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
  import type { Object3D } from 'three'
  export interface Motion { position: { x: number, y: number, z: number }, yaw: number, headYaw: number, pitch: number, onGround?: boolean }
  /** The caller places its object and turns it; it faces -z. */
  export class BedrockEntity {
    readonly object: Object3D
    setState (state: { metadata?: Record<string, unknown>, name?: string }): void
    setMotion (motion: Motion): void
    setCamera (position: { x: number, y: number, z: number }): void
    update (seconds: number): void
    dispose (): void
  }
  export interface EntityAssets {
    has (identifier: string): boolean
    create (identifier: string): BedrockEntity
    player (): BedrockEntity
  }
  /** Null when the version has none. */
  export function loadEntityAssets (version: string): Promise<EntityAssets | null>
}

declare module 'prismarine-viewer/viewer/lib/version' {
  /** The version whose assets draw a version, or null. */
  export function getVersion (version: string): string | null
}
