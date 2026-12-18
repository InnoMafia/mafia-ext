const muOrigins = new Set([
  'https://mafiauniverse.org',
  'https://www.mafiauniverse.org',
  'https://mafiaworld.org',
  'https://www.mafiaworld.org',
])

export const isMuOrigin = (origin) => muOrigins.has(origin)

// Chrome serializes this function for execution in the MU page. Keep its dependencies inside it.
export async function fillMafiaUniverse(protocol, editorUrl) {
  if (location.href !== editorUrl) {
    return 'Вкладка изменилась. Откройте нужную игру и запустите расширение снова.'
  }
  const rows = new Map()
  for (const position of document.querySelectorAll(
    'input[name$=".Position"]',
  )) {
    const index = position.name.match(/^GamePlayers\[(\d+)\]\.Position$/)?.[1]
    const row = position.closest('tr')
    if (index === undefined || !row) continue
    const name = row.querySelector('input.GamePlayers_Player_Name')
    const adjacent = name?.nextElementSibling
    const id =
      row.querySelector(
        'input[type="hidden"][name$=".PlayerId"], input[type="hidden"][name$=".Player.Id"]',
      ) ??
      (adjacent instanceof HTMLInputElement &&
      adjacent.type === 'hidden' &&
      adjacent !== position
        ? adjacent
        : undefined)
    const place = Number(position.value)
    if (!Number.isInteger(place) || place < 1 || place > 10) continue
    if (rows.has(place)) return 'В форме MU найдено несколько строк одного места.'
    rows.set(place, { index, name, id, row })
  }
  if (!rows.size) {
    return 'Откройте редактирование игры на MafiaUniverse.'
  }

  const norm = (name) => name.trim().replace(/\s+/g, ' ').toLowerCase()
  const isId = (id) => /^[1-9]\d*$/.test(String(id ?? ''))
  const initial = new Map(
    [...rows].map(([place, slot]) => [
      place,
      { name: slot.name?.value, id: slot.id?.value },
    ]),
  )
  const mismatches = protocol.seats.flatMap((seat) => {
    const slot = rows.get(seat.position)
    if (!slot) return ['Место ' + seat.position + ' отсутствует в редакторе MU']
    return slot.name?.value.trim() && norm(slot.name.value) !== norm(seat.name)
      ? [
          'Место ' +
            seat.position +
            ': в MU «' +
            slot.name.value +
            '», в протоколе «' +
            seat.name +
            '»',
        ]
      : []
  })
  if (mismatches.length && !confirm(mismatches.join('\n') + '\n\nЗаполнить протокол?')) {
    return 'Заполнение отменено.'
  }

  const known = new Map()
  for (const slot of rows.values()) {
    if (!slot.name?.value.trim() || !isId(slot.id?.value)) continue
    const key = norm(slot.name.value)
    const matches = known.get(key) ?? new Map()
    matches.set(slot.id.value, { name: slot.name.value, id: slot.id.value })
    known.set(key, matches)
  }

  const searches = new Map()
  for (const seat of protocol.seats) {
    const key = norm(seat.name)
    if (rows.get(seat.position)?.id && !known.has(key))
      searches.set(key, seat.name)
  }
  const queue = [...searches]
  async function lookup() {
    while (queue.length) {
      const search = queue.shift()
      if (!search) return
      const [key, name] = search
      const form = new URLSearchParams({ term: name })
      for (const [parameter, id] of [
        ['tournamentId', 'TournamentIdForFilter'],
        ['withJudges', 'WithJudges'],
      ]) {
        const field = document.getElementById(id)
        if (field?.value) form.set(parameter, field.value)
      }
      try {
        const response = await fetch(new URL('/Players/Search/', location.origin), {
          method: 'POST',
          headers: { 'X-Requested-With': 'XMLHttpRequest' },
          body: form,
          redirect: 'error',
          signal: AbortSignal.timeout(8000),
        })
        if (!response.ok) continue
        const candidates = await response.json()
        if (!Array.isArray(candidates)) continue
        const matches = new Map()
        for (const candidate of candidates) {
          if (
            typeof candidate?.label === 'string' &&
            norm(candidate.label) === key &&
            isId(candidate.id)
          ) {
            matches.set(String(candidate.id), {
              name: candidate.label,
              id: String(candidate.id),
            })
          }
        }
        known.set(key, matches)
      } catch {
        // Missing lookups are reported before any fields are applied.
      }
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(4, queue.length) }, () => lookup()),
  )

  const formChanged = [...rows].some(([place, slot]) => {
    const before = initial.get(place)
    return !slot.row.isConnected || slot.name?.value !== before.name || slot.id?.value !== before.id
  })
  if (formChanged || location.href !== editorUrl) {
    return 'Форма изменилась во время поиска. Запустите заполнение ещё раз.'
  }

  // Match game data by table position. Only identity fields require a unique MU profile.
  const seats = protocol.seats.filter(seat => rows.has(seat.position))
  if (!seats.length) return 'Места протокола не найдены в редакторе MU.'
  const issues = []
  const assignments = new Map()
  const duplicates = new Set()
  for (const seat of seats) {
    const slot = rows.get(seat.position)
    const key = norm(seat.name)
    const matches = known.get(key)
    const label = '№' + seat.position + ' · ' + seat.name
    if (!slot?.name || !slot.id) issues.push(label + ' · нет поля игрока')
    else if (!matches) issues.push(label + ' · поиск не ответил')
    else if (matches.size !== 1)
      issues.push(
        label +
          (matches.size
            ? ' · несколько точных совпадений'
            : ' · точное совпадение не найдено'),
      )
    else {
      const match = [...matches.values()][0]
      if (
        [...assignments.values()].some((assigned) => assigned.id === match.id)
      )
        duplicates.add(match.id)
      assignments.set(seat.position, match)
    }
  }
  for (const [place, match] of assignments) {
    if (duplicates.has(match.id)) {
      assignments.delete(place)
      issues.push('№' + place + ' · игрок указан на нескольких местах')
    }
  }

  let changed = true
  while (changed) {
    changed = false
    const occupied = new Set(
      [...rows].flatMap(([place, slot]) =>
        !assignments.has(place) && isId(slot.id?.value) ? [slot.id.value] : [],
      ),
    )
    for (const [place, match] of assignments) {
      if (occupied.has(match.id) && rows.get(place)?.id?.value !== match.id) {
        assignments.delete(place)
        issues.push('№' + place + ' · игрок остался на другом месте')
        changed = true
      }
    }
  }
  function field(place, key) {
    const slot = rows.get(place)
    return slot ? document.getElementById('GamePlayers_' + slot.index + '__' + key) : null
  }
  function change(element, value) {
    element.value = value
    const jquery = window.jQuery
    if (typeof jquery === 'function') jquery(element).trigger('change')
    else element.dispatchEvent(new Event('change', { bubbles: true }))
  }
  for (const [place, match] of assignments) {
    const slot = rows.get(place)
    if (slot?.name && slot.id) {
      slot.name.value = match.name
      slot.id.value = match.id
    }
  }

  const roleIds = {
    unassigned: '1',
    civilian: '1',
    sheriff: '2',
    mafia: '3',
    don: '4',
  }
  for (const seat of seats) {
    const role = field(seat.position, 'GameRoleId')
    if (role && role.value !== '1') change(role, '1')
  }
  const missing = new Set()
  for (const seat of seats) {
    const role = field(seat.position, 'GameRoleId')
    if (!role) missing.add('роль')
    if (role && roleIds[seat.role] !== '1') change(role, roleIds[seat.role])
    const foul = field(seat.position, 'Foul')
    if (!foul && seat.fouls) missing.add('фолы')
    if (foul) foul.value = String(seat.fouls)
    const count = rows.get(seat.position)?.row.querySelector('.hasfoul')
    if (count) count.textContent = seat.fouls ? String(seat.fouls) : ''
    const first = seat.position === protocol.first
    const killedFirst = field(seat.position, 'KilledFirst')
    if (killedFirst) killedFirst.value = first ? 'True' : 'False'
    else if (first) missing.add('первый отстрел')
    const bestMove = field(seat.position, 'BestMove')
    if (bestMove) {
      bestMove.value = seat.bestMove.join(',')
      bestMove.style.display = first || seat.bestMove.length ? '' : 'none'
    } else if (seat.bestMove.length) missing.add('ЛХ №' + seat.position)
    for (const [key, value, label] of [
      ['BonusScore', seat.bonus, 'допы'],
      ['PenaltyScore', seat.penalty, 'минусы'],
      ['TechPenaltyScore', seat.technical, 'технические штрафы'],
    ]) {
      const input = field(seat.position, key)
      if (input) change(input, value.toFixed(2).replace('.', ','))
      else if (value) missing.add(label)
    }
  }
  const winner = document.querySelector('#GameWinnerId')
  if (winner) change(winner, String(protocol.winner))
  else missing.add('победитель')
  const warnings = []
  if (issues.length === seats.length) {
    warnings.push('Ники не изменены. Укажите игроков вручную')
  } else if (issues.length > 3) {
    const skipped = seats.filter(seat => !assignments.has(seat.position))
    warnings.push('Проверьте ники на местах ' + skipped.map(seat => '№' + seat.position).join(', '))
  } else {
    warnings.push(...issues)
  }
  if (missing.size) warnings.push('Не найдены поля: ' + [...missing].join(', '))
  if (seats.some(s => s.bestMove.length && s.position !== protocol.first)) {
    warnings.push('Проверьте ЛХ без первого отстрела в MU')
  }
  return [
    `Заполнено мест: ${seats.length} из ${protocol.seats.length}. Найдено игроков: ${assignments.size} из ${seats.length}.`,
    ...warnings.map(warning => warning + '.'),
    'Проверьте поля и нажмите «Сохранить» в MU.',
  ].join(' ')
}
