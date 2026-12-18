import { completedGames, isGameId, toProtocol } from './protocol.mjs'

export function localOrigin(address = 'http://localhost:8787') {
  const url = URL.canParse(address) ? new URL(address) : null
  if (!url || url.protocol !== 'http:' || !['localhost', '127.0.0.1'].includes(url.hostname)
      || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('Укажите локальный адрес, например http://localhost:8787.')
  }
  return url.origin
}

async function request(origin, path) {
  let response
  try {
    response = await fetch(origin + '/api/v1/games' + path, {
      cache: 'no-store', credentials: 'omit', redirect: 'error',
      signal: AbortSignal.timeout(7000),
    })
  } catch {
    throw new Error('Нет связи с ' + origin + '. Проверьте сервер и адрес в расширении.')
  }
  if (!response.ok) throw new Error('InnoMafia вернула ошибку ' + response.status + '. Обновите список.')
  try {
    return await response.json()
  } catch {
    throw new Error('Проверьте адрес InnoMafia в настройках расширения.')
  }
}

export async function listGames(address) {
  const origin = localOrigin(address)
  return { origin, games: completedGames(await request(origin, '')) }
}

export async function loadProtocol(address, selected) {
  const origin = localOrigin(address)
  if (origin !== selected?.origin || !isGameId(selected.id)) {
    throw new Error('Источник изменился. Обновите список игр.')
  }
  const { game } = await request(origin, '/' + selected.id)
  if (game?.number !== selected.number || game?.state?.outcome !== selected.outcome) {
    throw new Error('Результат игры изменился. Обновите список игр.')
  }
  return toProtocol(game, selected.id)
}
