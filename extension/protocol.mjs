const roles = new Set(['unassigned', 'civilian', 'sheriff', 'mafia', 'don'])
const isPosition = (value) => Number.isInteger(value) && value >= 1 && value <= 10

export function readProtocol(address) {
  // The app serializes the payload as the final JSON argument of its bookmarklet.
  // Read only that argument. Executing code from the source page is unnecessary.
  const prefix = 'javascript:'
  const separator = ')({"seats":'
  if (typeof address !== 'string' || !address.startsWith(prefix)) {
    throw new Error('В окне экспорта нет адреса закладки InnoMafia.')
  }

  try {
    const body = decodeURIComponent(address.slice(prefix.length))
    const start = body.lastIndexOf(separator)
    if (!/^void \(\s*(?:async\s+)?function\b/.test(body) || start < 0 || !body.endsWith('})')) {
      throw new Error('Unexpected bookmarklet format')
    }
    return validateProtocol(JSON.parse(body.slice(start + 2, -1)))
  } catch {
    throw new Error('Формат экспорта InnoMafia не распознан.')
  }
}

export function validateProtocol(protocol) {
  if (
    !protocol ||
    !Array.isArray(protocol.seats) ||
    !protocol.seats.length ||
    protocol.seats.length > 10 ||
    !Array.isArray(protocol.bestMove) ||
    protocol.bestMove.length > 3 ||
    !protocol.bestMove.every(isPosition) ||
    (protocol.first !== null && !isPosition(protocol.first)) ||
    ![null, 1, 2, 3].includes(protocol.winner) ||
    typeof protocol.notes !== 'string'
  ) {
    throw new Error('Некорректный протокол игры.')
  }

  const positions = new Set()
  const seats = protocol.seats.map((seat) => {
    if (
      !seat ||
      !isPosition(seat.position) ||
      positions.has(seat.position) ||
      typeof seat.name !== 'string' ||
      !seat.name.trim() ||
      !roles.has(seat.role) ||
      !Number.isInteger(seat.fouls) ||
      seat.fouls < 0 ||
      ![seat.bonus, seat.penalty, seat.technical].every(Number.isFinite)
    ) {
      throw new Error('Некорректный протокол игрока.')
    }
    positions.add(seat.position)
    const { position, name, role, fouls, bonus, penalty, technical } = seat
    return { position, name, role, fouls, bonus, penalty, technical }
  })

  const { first, bestMove, winner, notes } = protocol
  return { seats, first, bestMove, winner, notes }
}
