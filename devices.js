import { deviceLabel } from './device.js'
const $ = (id) => document.getElementById(id)
const defaultName = deviceLabel(navigator)
const clean = (value) =>
  String(value || '')
    .replace(/[\x00-\x1f\u202a-\u202e\u2066-\u2069]/g, '')
    .trim()
    .slice(0, 32)
function read() {
  try {
    return JSON.parse(localStorage.getItem('tossfox.devices')) || {}
  } catch {
    return {}
  }
}
export function devices({ send, notice, button, disconnect, forget }) {
  const settings = read()
  const saved = settings.saved || []
  let current,
    requested = false,
    asked = false,
    online = false
  const label = () => settings.name || defaultName
  function save() {
    try {
      localStorage.setItem(
        'tossfox.devices',
        JSON.stringify({ ...settings, saved }),
      )
      return true
    } catch {
      notice('Allow site storage to remember devices.')
      return false
    }
  }
  function known() {
    return current && saved.find((s) => s.secret === current.secret)
  }
  function render() {
    $('remember').hidden = !online || !!known() || requested || asked
    $('trust').hidden = !online || !asked
    $('pending').hidden = !online || !requested
    $('saved').replaceChildren()
    for (const record of saved) {
      const row = document.createElement('div')
      row.className = 'row'
      const name = document.createElement('strong')
      name.textContent = record.name
      row.append(
        name,
        button(
          'Forget',
          () => {
            const active = record.secret === current?.secret
            saved.splice(saved.indexOf(record), 1)
            save()
            forget(record.secret)
            render()
            if (active) {
              $('devices').close()
              if (online) send({ kind: 'forget' })
              disconnect()
            }
          },
          'bare',
        ),
      )
      $('saved').append(row)
    }
  }
  function rename(name) {
    current.name = clean(name) || 'Device'
    $('name').textContent = current.name + ' connected'
    if (known()) {
      known().name = current.name
      save()
    }
    $('trustName').textContent =
      'Remember ' + current.name + ' for automatic pairing?'
  }
  function remember() {
    if (known()) return true
    saved.push({ ...current })
    if (save()) return true
    saved.pop()
    return false
  }
  $('deviceSettings').onclick = () => {
    $('alias').value = settings.name || ''
    $('alias').placeholder = defaultName
    render()
    $('devices').showModal()
  }
  $('closeDevices').onclick = () => $('devices').close()
  $('naming').onsubmit = (e) => {
    e.preventDefault()
    settings.name = clean($('alias').value)
    save()
    if (online) send({ kind: 'rename', name: label() })
    $('devices').close()
  }
  $('remember').onclick = () => {
    notice()
    requested = true
    send({ kind: 'remember' })
    render()
  }
  function answer(yes) {
    asked = false
    send({ kind: 'answer', yes: yes && remember() })
    render()
  }
  $('allow').onclick = () => answer(true)
  $('deny').onclick = () => answer(false)
  render()
  return {
    label,
    saved,
    connected(name, record) {
      current = { ...record }
      online = true
      rename(name)
      render()
    },
    offline(final = false) {
      online = false
      if (final) {
        current = null
        requested = asked = false
      }
      render()
    },
    reset() {
      requested = asked = false
    },
    handle(msg) {
      if (!current) return
      switch (msg.kind) {
        case 'rename':
          rename(msg.name)
          break
        case 'remember':
          if (requested || known()) answer(true)
          else asked = true
          break
        case 'answer':
          if (!requested) return
          requested = false
          if (msg.yes) {
            if (!remember()) send({ kind: 'forget' })
          } else notice('Device was not saved.')
          break
        case 'forget':
          if (known()) {
            saved.splice(saved.indexOf(known()), 1)
            save()
          }
          break
        default:
          return
      }
      render()
    },
  }
}
