import type { Handler } from './handler.ts'

/** The server takes the camera, or gives it back; a fade or another field of view leaves it where it is. */
export const cameraInstruction: Handler<'camera_instruction'> = ({ player }, { instruction_set: set, clear }) => {
  if (set) player.cameraTurns.push(true)
  else if (clear) player.cameraTurns.push(false)
}
