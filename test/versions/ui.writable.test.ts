// Commands, chat, and UI form packets can be written and read back whole on every version.
import { suite, test } from 'node:test'
import { commandRequest } from '../../src/protocol/codecs/command_request.ts'
import { FormCancelReason, modalFormResponse } from '../../src/protocol/codecs/modal_form_response.ts'
import { chatMessage } from '../../src/protocol/codecs/text.ts'
import { versionInfo } from '../../src/protocol/version-info.ts'
import { Wire } from '../../src/protocol/wire.ts'
import { versions } from '../support/versions.ts'
import { assertWritable } from '../support/writable.ts'

const UUID = '00000000-0000-4000-8000-000000000001'

for (const version of versions) {
  suite(version, () => {
    const wire = new Wire(version), info = versionInfo(version)
    test('command_request', () => assertWritable(wire, {
      name: 'command_request',
      params: commandRequest({ player: { uniqueId: 5n }, globals: { version: info } }, { command: 'say hi', uuid: UUID })
    }))
    test('text chat', () => assertWritable(wire, {
      name: 'text',
      params: chatMessage({ version: info }, { message: 'hello', sourceName: 'Tester' })
    }))
    test('modal_form_response answer', () => assertWritable(wire, {
      name: 'modal_form_response',
      params: modalFormResponse({ version: info }, { formId: 7, data: '0\n' })
    }))
    test('modal_form_response cancel', () => assertWritable(wire, {
      name: 'modal_form_response',
      params: modalFormResponse({ version: info }, { formId: 7, cancelReason: FormCancelReason.Closed })
    }))
  })
}
