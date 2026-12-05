import { fillMafiaUniverse, isMuOrigin } from './mu-editor.mjs'
import { readProtocol, validateProtocol } from './protocol.mjs'

const status = document.getElementById('status')
const draft = document.getElementById('draft')
const capture = document.getElementById('capture')
const apply = document.getElementById('apply')
const clear = document.getElementById('clear')
let tab
let onMu = false
let protocol

function render() {
  capture.hidden = !tab || onMu
  apply.hidden = !onMu || !protocol
  clear.hidden = !protocol
  draft.hidden = !protocol
  if (protocol) {
    const players = protocol.seats.map(({ position, name }) => `${position}. ${name}`)
    draft.textContent = `В буфере: ${players.join(' · ')}`
  } else {
    draft.textContent = ''
  }
}

async function run(action) {
  for (const button of [capture, apply, clear]) button.disabled = true
  try {
    await action()
  } catch (error) {
    status.textContent = error instanceof Error ? error.message : 'Операцию не удалось выполнить.'
  } finally {
    render()
    for (const button of [capture, apply, clear]) button.disabled = false
  }
}

await run(async () => {
  const [active] = await chrome.tabs.query({ active: true, currentWindow: true })
  const url = active?.url ? new URL(active.url) : null
  if (active?.id !== undefined && ['http:', 'https:'].includes(url?.protocol)) {
    tab = active
    onMu = isMuOrigin(url.origin)
  }

  const saved = await chrome.storage.session.get('protocol')
  if (saved.protocol) protocol = validateProtocol(saved.protocol)

  if (onMu && protocol) {
    status.textContent = 'Откройте редактирование нужной игры. Проверьте рассадку перед заполнением.'
  } else if (protocol) {
    status.textContent = 'Откройте редактирование игры в MU и снова нажмите на расширение.'
  } else {
    status.textContent = 'В InnoMafia откройте игру и окно «Экспорт в MU», затем нажмите на расширение.'
  }
})

capture.addEventListener('click', () => run(async () => {
  const [{ result: address }] = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    func: () => document.querySelector('[role="dialog"] textarea[aria-label="Адрес закладки"]')?.value ?? null,
  })
  if (!address) throw new Error('В активной вкладке InnoMafia откройте окно «Экспорт в MU».')
  const next = readProtocol(address)
  await chrome.storage.session.set({ protocol: next })
  protocol = next
  status.textContent = 'Протокол получен. Откройте редактирование игры в MU и снова нажмите на расширение.'
}))

apply.addEventListener('click', () => run(async () => {
  const [{ result }] = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    world: 'MAIN',
    func: fillMafiaUniverse,
    args: [protocol, tab.url],
  })
  status.textContent = result ?? 'Редактор MU не ответил.'
}))

clear.addEventListener('click', () => run(async () => {
  await chrome.storage.session.remove('protocol')
  protocol = undefined
  status.textContent = 'Буфер очищен. Чтобы перенести другую игру, откройте её экспорт в InnoMafia.'
}))
