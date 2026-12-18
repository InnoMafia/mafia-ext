const roles = new Set(['unassigned', 'civilian', 'sheriff', 'mafia', 'don'])
const winners = new Map([['civilian', 1], ['mafia', 2], ['draw', 3]])
const isSeat = n => Number.isInteger(n) && n >= 1 && n <= 10
const isScore = n => Number.isFinite(n) && n >= 0
export const isGameId = id => typeof id === 'string' && /^[a-zA-Z0-9_-]+$/.test(id)

export function completedGames({ games = [] }) {
  if (!Array.isArray(games)) throw new Error('Неверный список игр InnoMafia.')
  return games
    .filter(g => isGameId(g.id) && Number.isInteger(g.number) && winners.has(g.outcome))
    .map(({ id, number, outcome, players = [] }) => ({
      id, number, outcome,
      preview: players.slice(0, 3).map(p => p.name).join(' · '),
    }))
    .sort((a, b) => b.number - a.number)
}

export function toProtocol(game, expectedId) {
  const state = game?.state
  if (!isGameId(expectedId) || game?.id !== expectedId || !winners.has(state?.outcome)) {
    throw new Error('Игра изменилась или ещё не завершена. Обновите список.')
  }
  const { players, playerViews, nights } = state
  if (!Array.isArray(players) || players.length !== 10 || !Array.isArray(nights)) {
    throw new Error('Неверный формат игры InnoMafia.')
  }

  // Player IDs stay fixed when the judge shuffles the seating.
  const places = new Map(players.map((p, index) => [p.seat, index + 1]))
  if (places.size !== 10) throw new Error('В рассадке повторяются игроки.')
  const seats = []
  for (const p of players) {
    const technical = playerViews?.[p.seat]?.technical
    if (!isSeat(p.seat) || typeof p.name !== 'string' || !roles.has(p.role) ||
        !Number.isInteger(p.fouls) || p.fouls < 0 || p.fouls > 4 ||
        ![p.bonus, p.penalty, technical].every(isScore) ||
        !Array.isArray(p.bestMove) || p.bestMove.length > 3 || !p.bestMove.every(isSeat)) {
      throw new Error('Проверьте данные игрока №' + places.get(p.seat) + '.')
    }
    if (!p.name.trim()) continue
    seats.push({
      position: places.get(p.seat), name: p.name.trim(), role: p.role,
      fouls: p.fouls, bonus: p.bonus, penalty: p.penalty, technical,
      bestMove: p.bestMove.map(id => places.get(id)),
    })
  }
  if (!seats.length) throw new Error('В игре нет участников.')
  const first = nights[0]?.shot
  if (first != null && !isSeat(first)) throw new Error('Неверный номер первого убитого.')
  return { seats, first: places.get(first) ?? null, winner: winners.get(state.outcome) }
}
