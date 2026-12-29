// The forms for the tests. "/scriptevent reference:<form>" shows one to the first player, and its answer is said in the chat.
import { system, world } from '@minecraft/server'
import * as ui from '@minecraft/server-ui'

const apple = { rawtext: [{ translate: 'item.apple.name' }] }
/** Only newer versions have headers, labels and lines. */
const add = (form, name, ...values) => form[name] ? form[name](...values) : form
const newFields = ui.ModalFormData.prototype.header !== undefined

const FORMS = {
  action: () => {
    const form = new ui.ActionFormData().title(apple).body({ rawtext: [{ text: '§lbody ' }, { translate: 'gui.yes' }] })
    add(add(form, 'header', 'header'), 'label', 'label')
    form.button('plain').button({ translate: 'gui.no' }, 'textures/items/apple')
    return add(form, 'divider').button('last')
  },
  message: () => new ui.MessageFormData().title('message').body('sure?').button1('first').button2('second'),
  modal: () => {
    const form = new ui.ModalFormData().title('modal')
    add(add(add(form, 'header', 'header'), 'label', 'label'), 'divider')
    if (newFields) form.textField('name', 'placeholder', { defaultValue: 'Steve', tooltip: 'tip' }).toggle('on', { defaultValue: true }).slider('size', 0, 10, { defaultValue: 5, valueStep: 1 }).dropdown('color', ['red', 'blue'], { defaultValueIndex: 1 })
    else form.textField('name', 'placeholder', 'Steve').toggle('on', true).slider('size', 0, 10, 1, 5).dropdown('color', ['red', 'blue'], 1)
    return add(form, 'submitButton', 'Send it')
  }
}

const say = (what, answer) => { world.sendMessage(`${what} ${JSON.stringify(answer)}`) }
system.afterEvents.scriptEventReceive.subscribe(({ id }) => {
  const name = id.replace('reference:', ''), player = world.getAllPlayers()[0]
  if (!player) return
  if (name === 'close') {
    ui.uiManager.closeAllForms(player)
    return
  }
  FORMS[name]?.().show(player).then(({ canceled, cancelationReason, selection, formValues }) => { say(name, canceled ? { canceled: cancelationReason } : { selection, formValues }) }, error => { say(name, { error: String(error) }) })
})
