const $ = (id) => document.getElementById(id)
export async function copy(value) {
  try {
    if (navigator.clipboard) {
      await navigator.clipboard.writeText(value)
      return true
    }
  } catch {
    /* Try selection on browsers that deny clipboard access. */
  }
  const field = document.createElement('textarea')
  field.value = value
  field.readOnly = true
  document.body.append(field)
  try {
    field.select()
    field.setSelectionRange(0, value.length)
    return document.execCommand('copy')
  } catch {
    return false
  } finally {
    field.remove()
  }
}

export function setupNotes(send, button) {
  const draft = $('draft'),
    editor = $('editor')
  $('compose').onclick = () => editor.showModal()
  $('discard').onclick = () => editor.close()
  draft.oninput = () => ($('submitNote').disabled = !draft.value.trim())
  $('note').onsubmit = (e) => {
    e.preventDefault()
    if (!draft.value.trim() || draft.value.length > 6000) return
    send({ kind: 'note', value: draft.value })
    draft.value = ''
    draft.oninput()
    editor.close()
    const trigger = $('compose')
    trigger.textContent = 'Sent!'
    setTimeout(() => (trigger.textContent = 'Send text or link'), 1500)
  }
  return (value) => {
    if (typeof value !== 'string' || value.length > 6000) return
    const el = document.createElement('div')
    el.className = 'item'
    const body = document.createElement('div')
    body.dir = 'auto'
    body.className = 'note'
    body.textContent = value
    const save = button('Copy', async () => {
      if (await copy(value)) {
        save.textContent = 'Copied!'
        setTimeout(() => (save.textContent = 'Copy'), 1500)
      } else {
        const range = document.createRange()
        range.selectNodeContents(body)
        const selection = window.getSelection()
        selection.removeAllRanges()
        selection.addRange(range)
        save.textContent = 'Copy selection'
      }
    })
    el.append(
      body,
      save,
      button('Dismiss', () => el.remove(), 'bare'),
    )
    const notes = $('transfers').querySelectorAll('.note')
    if (notes.length >= 50) throw Error('Too many undismissed notes')
    $('transfers').prepend(el)
    $('transfers').scrollTop = 0
  }
}
