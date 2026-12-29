// The map: all of the view, or small in its corner. Each block is lighter or darker than the one north of it, by their heights.
import type { MapColumn, Pose, Route, Vec } from '../shared/messages.ts'
import { blockColor } from './colors.ts'

const SMALLEST = 1, LARGEST = 32
/** How much darker a step down is. */
const SHADE = 0.12
interface Drawn { column: MapColumn, image: HTMLCanvasElement }

export class WorldMap {
  /** Pixels of a block. */
  scale = 4
  /** Where it has been dragged to; else the player is in its middle. */
  center: { x: number, z: number } | undefined
  private readonly columns = new Map<string, Drawn>()

  add (column: MapColumn): void {
    this.columns.set(`${column.x} ${column.z}`, { column, image: this.paint(column) })
    const south = this.columns.get(`${column.x} ${column.z + 1}`)
    if (south) south.image = this.paint(south.column)
  }

  remove ({ x, z }: { x: number, z: number }): void { this.columns.delete(`${x} ${z}`) }
  clear (): void { this.columns.clear() }
  zoom (factor: number): void { this.scale = Math.max(SMALLEST, Math.min(LARGEST, this.scale * factor)) }

  /** The highest block at a place. */
  top (x: number, z: number): (Vec & { name: string }) | undefined {
    const column = this.columns.get(`${x >> 4} ${z >> 4}`)?.column, i = (x & 15) | (z & 15) << 4, name = column?.names[column.tops[i]!]
    return column && name !== undefined ? { x, y: column.heights[i]!, z, name } : undefined
  }

  /** The place under a point of the canvas, in its pixels. */
  placeAt (canvas: HTMLCanvasElement, pose: Pose, px: number, py: number): { x: number, z: number } {
    const { x, z } = this.center ?? pose.position
    return { x: Math.floor(x + (px - canvas.width / 2) / this.scale / devicePixelRatio), z: Math.floor(z + (py - canvas.height / 2) / this.scale / devicePixelRatio) }
  }

  draw (canvas: HTMLCanvasElement, pose: Pose, yaw: number, route: Route | undefined, { scale, center }: { scale: number, center: { x: number, z: number } }): void {
    const width = Math.round(canvas.clientWidth * devicePixelRatio), height = Math.round(canvas.clientHeight * devicePixelRatio), context = canvas.getContext('2d')
    if (!width || !height || !context) return
    if (canvas.width !== width || canvas.height !== height) Object.assign(canvas, { width, height })
    const left = center.x - width / 2 / scale, top = center.z - height / 2 / scale
    const at = (x: number, z: number): [number, number] => [(x - left) * scale, (z - top) * scale]
    context.clearRect(0, 0, width, height)
    context.imageSmoothingEnabled = false
    for (const { column: { x, z }, image } of this.columns.values()) {
      // whole pixels, or there are lines between them
      const [x1, y1] = at(x * 16, z * 16).map(Math.round) as [number, number], [x2, y2] = at(x * 16 + 16, z * 16 + 16).map(Math.round) as [number, number]
      if (x2 >= 0 && y2 >= 0 && x1 <= width && y1 <= height) context.drawImage(image, x1, y1, x2 - x1, y2 - y1)
    }
    if (route?.path.length) {
      context.beginPath()
      context.moveTo(...at(pose.position.x, pose.position.z))
      for (const { x, z } of route.path) context.lineTo(...at(x, z))
      Object.assign(context, { strokeStyle: route.complete ? '#69f7ff' : '#ffc14d', lineWidth: 2 })
      context.stroke()
    }
    context.save()
    context.translate(...at(pose.position.x, pose.position.z))
    // yaw 0 is to the south, which is down
    context.rotate(yaw * Math.PI / 180)
    context.beginPath()
    for (const [x, y] of [[0, 9], [6, -6], [0, -2], [-6, -6]] as const) context.lineTo(x, y)
    context.closePath()
    Object.assign(context, { fillStyle: '#ff3b30', strokeStyle: '#fff', lineWidth: 1.5 })
    context.fill()
    context.stroke()
    context.restore()
  }

  private paint ({ x, z, names, tops, heights }: MapColumn): HTMLCanvasElement {
    const image = document.createElement('canvas')
    image.width = image.height = 16
    const context = image.getContext('2d')!, pixels = context.createImageData(16, 16), north = this.columns.get(`${x} ${z - 1}`)?.column
    for (let i = 0; i < 256; i++) {
      const name = names[tops[i]!]
      if (name === undefined) continue
      const height = heights[i]!, before = (i >= 16 ? heights[i - 16] : north?.heights[i + 240]) ?? height
      const shade = 1 + Math.max(-1, Math.min(1, height - before)) * SHADE
      pixels.data.set([...blockColor(name).map(part => part * shade), 255], i * 4)
    }
    context.putImageData(pixels, 0, 0)
    return image
  }
}
