import type { Handler } from './handler.ts'

/** Updates title, subtitle, action bar, and display timings from set_title packets. */
export const setTitle: Handler<'set_title'> = ({ chat: { title } }, packet) => {
  switch (packet.type) {
    case 'clear':
      title.title = undefined
      title.subtitle = undefined
      title.actionBar = undefined
      break
    case 'reset':
      title.title = undefined
      title.subtitle = undefined
      title.actionBar = undefined
      title.fadeIn = 0
      title.stay = 0
      title.fadeOut = 0
      break
    case 'set_title': case 'set_title_json': title.title = packet.text; break
    case 'set_subtitle': case 'set_subtitle_json': title.subtitle = packet.text; break
    case 'action_bar_message': case 'action_bar_message_json': title.actionBar = packet.text; break
    case 'set_durations':
      title.fadeIn = packet.fade_in_time
      title.stay = packet.stay_time
      title.fadeOut = packet.fade_out_time
      break
    default: break
  }
}
