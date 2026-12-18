import { localOrigin } from './source.mjs'

const address = document.querySelector('#address')
const status = document.querySelector('#status')
address.value = localOrigin((await chrome.storage.local.get('address')).address)

document.querySelector('form').addEventListener('submit', async event => {
  event.preventDefault()
  try {
    const origin = localOrigin(address.value.trim())
    await chrome.storage.local.set({ address: origin })
    address.value = origin
    status.textContent = 'Адрес сохранён. Обновите список игр в MU.'
  } catch (error) {
    status.textContent = error.message
  }
})
