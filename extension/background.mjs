import { fillMafiaUniverse, isMuOrigin } from './mu-editor.mjs'
import { listGames, loadProtocol } from './source.mjs'

async function handle(message, sender) {
  const { address } = await chrome.storage.local.get('address')
  if (message.type === 'list') return listGames(address)
  if (message.type !== 'transfer' || !sender.documentId) throw new Error('Обновите страницу MU.')
  const protocol = await loadProtocol(address, message.selected)
  const [response] = await chrome.scripting.executeScript({
    target: { tabId: sender.tab.id, documentIds: [sender.documentId] },
    world: 'MAIN',
    func: fillMafiaUniverse,
    args: [protocol, sender.url],
  })
  if (!response?.result) throw new Error('Редактор MU не ответил.')
  return response.result
}

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (sender.id !== chrome.runtime.id || !sender.tab || sender.frameId !== 0 ||
      !isMuOrigin(sender.origin) || !isMuOrigin(new URL(sender.url).origin)) return false
  handle(message, sender).then(
    result => reply({ result }),
    error => reply({ error: error.message }),
  )
  return true
})
