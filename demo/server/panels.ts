// Tells the page what is over the view: the HUD, the open screen, the lists of the actions panel and the debug panel.
import type { Client, Vec3 } from '../../src/index.ts'
import type { ToPage } from '../shared/messages.ts'
import { Desk } from './desk.ts'
import type { Tell } from './feed.ts'
import { formView, type PictureOf } from './forms.ts'
import { hudOf } from './hud.ts'
import { itemView, type IconOf } from './items.ts'
import type { Packets } from './packets.ts'

/** The speed is that of so many ticks, and the debug panel gets it as often. */
const EACH = 5
type Shown = 'hud' | 'screen' | 'form' | 'names'

export class Panels {
  readonly desk: Desk
  debugs = false
  private readonly client: Client
  private readonly tell: Tell
  private readonly icons: IconOf
  private readonly packets: Packets
  private readonly pictures: PictureOf
  private readonly told = new Map<Shown, string>()
  private crafts: { of: number, names: string[] } = { of: -1, names: [] }
  private from: { tick: number, position: Vec3 }
  private on = true

  constructor (client: Client, tell: Tell, icons: IconOf, packets: Packets, pictures: PictureOf) {
    this.client = client
    this.tell = tell
    this.icons = icons
    this.packets = packets
    this.pictures = pictures
    this.desk = new Desk(client, icons)
    this.from = this.here()
    client.addSystem(() => { if (this.on) this.tick() })
    this.all()
  }

  stop (): void {
    this.on = false
    this.tell('screen', null)
    this.tell('form', null)
  }

  /** Everything again, for a page that has come. */
  all (): void {
    const { client, icons } = this
    this.told.clear()
    this.tell('creative', client.state.globals.creative.map(({ id: entry, item }) => { const { label, icon } = itemView(client, icons, item)!; return { entry, label, icon } }))
    this.tick()
  }

  private here () { return { tick: Number(this.client.state.player.tick), position: this.client.player.position } }

  private tick (): void {
    const { client, client: { inventory, state: { globals: { recipes } } } } = this
    this.show('hud', hudOf(client, this.icons))
    this.show('screen', this.desk.view())
    this.show('form', formView(client, this.pictures))
    if (recipes.length !== this.crafts.of) this.crafts = { of: recipes.length, names: [...new Set(recipes.flatMap(({ station, results: [result] }) => station === 'crafting_table' && result ? [result.name] : []))].sort() }
    this.show('names', { crafts: this.crafts.names, has: [...new Set(inventory.items().map(({ item }) => item.name))].sort() })
    this.packets.tick = Number(client.state.player.tick)
    this.debug()
  }

  /** Only what is another than before. */
  private show<N extends Shown> (name: N, value: Parameters<ToPage[N]>[0]): void {
    const text = JSON.stringify(value)
    if (this.told.get(name) === text) return
    this.told.set(name, text)
    this.tell(name, ...[value] as unknown as Parameters<ToPage[N]>)
  }

  private debug (): void {
    const now = this.here(), { from, client: { state } } = this, ticks = now.tick - from.tick
    if (ticks < EACH) return
    this.from = now
    if (!this.debugs) return
    const { x, y, z } = now.position, seconds = ticks / 20
    this.tell('debug', {
      tick: now.tick,
      speed: Math.hypot(x - from.position.x, z - from.position.z) / seconds,
      rise: (y - from.position.y) / seconds,
      onGround: state.player.onGround,
      columns: state.world.columns.size,
      entities: state.entities.size,
      waiting: state.world.waiting.length,
      packets: this.packets.last
    })
  }
}
