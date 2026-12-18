import assert from 'node:assert/strict'
import test from 'node:test'
import { completedGames, toProtocol } from '../extension/protocol.mjs'
import { listGames, loadProtocol, localOrigin } from '../extension/source.mjs'

const origin = 'http://localhost:8787'
const selected = { id: 'a1', number: 12, outcome: 'mafia', origin }

function fixture() {
  const players = [5, 2, 1, 4, 3, 6, 7, 8, 9, 10].map(seat => ({
    seat, name: 'Игрок ' + seat, role: seat === 1 ? 'don' : 'civilian',
    fouls: 0, bonus: 0, penalty: 0, bestMove: [], technical: 0,
  }))
  const playerViews = Object.fromEntries(players.map(p => [p.seat, { technical: 0 }]))
  playerViews[5].technical = 1.5
  return {
    id: 'a1', number: 12, revision: 42,
    state: {
      players, playerViews, outcome: 'mafia', nights: [{ shot: 5 }],
      notes: 'Личные заметки', reports: [{ notes: 'Протокол судьи' }],
    },
  }
}

test('lists only completed games, newest number first', () => {
  const games = [
    { ...selected, players: [{ name: 'Ник' }] },
    { ...selected, id: 'unfinished', number: 15, outcome: '' },
    { ...selected, id: 'other', number: 14, outcome: 'draw' },
  ]
  const list = completedGames({ games })
  assert.deepEqual(list.map(g => g.number), [14, 12])
  assert.equal(list[1].preview, 'Ник')
  assert.deepEqual(completedGames({}), [])
})

test('uses current seating, raw adjustments and computed technical penalties, excludes private text', () => {
  const game = fixture()
  Object.assign(game.state.players[0], { bestMove: [1, 2, 3], bonus: 0.4, penalty: 0.1, fouls: 2 })
  const protocol = toProtocol(game, 'a1')
  assert.equal(protocol.first, 1)
  assert.equal(protocol.winner, 2)
  assert.deepEqual(protocol.seats[0], {
    position: 1, name: 'Игрок 5', role: 'civilian',
    fouls: 2, bonus: 0.4, penalty: 0.1, technical: 1.5, bestMove: [3, 2, 5],
  })
  assert.equal(protocol.seats[2].role, 'don')
  assert.doesNotMatch(JSON.stringify(protocol), /заметки|судьи|reports|notes/)
})

test('preserves both best moves without inventing a first kill or renumbering empty seats', () => {
  const game = fixture()
  game.state.nights = [{ shot: null }, { shot: 1 }]
  game.state.players[0].name = ' '
  game.state.players[1].bestMove = [3]
  game.state.players[2].bestMove = [4, 10]
  const { first, seats } = toProtocol(game, 'a1')
  assert.equal(first, null)
  assert.equal(seats[0].position, 2)
  assert.deepEqual(seats[0].bestMove, [5])
  assert.deepEqual(seats[1].bestMove, [4, 10])
})

test('rejects unfinished games, duplicate IDs and invalid results', () => {
  const game = fixture()
  assert.throws(() => toProtocol(game, 'other'))
  game.state.outcome = null
  assert.throws(() => toProtocol(game, 'a1'))
  game.state.outcome = 'draw'
  assert.equal(toProtocol(game, 'a1').winner, 3)
  game.state.playerViews[1].technical = NaN
  assert.throws(() => toProtocol(game, 'a1'))
  game.state.playerViews[1].technical = 0
  game.state.players[0].seat = 1
  assert.throws(() => toProtocol(game, 'a1'))
})

test('reads details again at transfer time and rejects changed results', async t => {
  const game = fixture()
  const request = t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(options.cache, 'no-store')
    assert.equal(options.redirect, 'error')
    if (url === origin + '/api/v1/games') return Response.json({ games: [selected] })
    assert.equal(url, origin + '/api/v1/games/a1')
    return Response.json({ game })
  })
  const { games } = await listGames()
  assert.equal(games[0].id, selected.id)
  game.state.players[1].bonus = 0.5
  assert.equal((await loadProtocol(origin, selected)).seats[1].bonus, 0.5)
  game.state.outcome = 'civilian'
  await assert.rejects(loadProtocol(origin, selected), /изменился/)
  assert.equal(request.mock.callCount(), 3)
})

test('restricts requests to the configured loopback server and game endpoint', async t => {
  const request = t.mock.method(globalThis, 'fetch', () => { throw new Error('unexpected request') })
  assert.equal(localOrigin(), origin)
  assert.equal(localOrigin('http://127.0.0.1:8788/'), 'http://127.0.0.1:8788')
  for (const address of ['http://example.org','http://localhost:8787/foo','http://foo@localhost:8787']) {
    assert.throws(() => localOrigin(address))
  }
  await assert.rejects(loadProtocol(origin, { ...selected, id: '../status' }))
  await assert.rejects(loadProtocol('http://localhost:8788', selected))
  assert.equal(request.mock.callCount(), 0)
})
