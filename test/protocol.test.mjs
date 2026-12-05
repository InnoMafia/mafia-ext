import assert from 'node:assert/strict'
import test from 'node:test'
import { readProtocol } from '../extension/protocol.mjs'

const seat = {
  position: 4, name: 'Шериф «№4»', role: 'sheriff', fouls: 2,
  bonus: 0.25, penalty: 0, technical: 0,
}
const protocol = {
  seats: [seat], first: 4, bestMove: [2, 6, 9], winner: 1,
  notes: 'Голосования:\nДень 1: 2 (6)\n)({"seats":',
}

function bookmarklet(value) {
  const source = `void (async function fill() { throw new Error('must never run') })(${JSON.stringify(value)})`
  return 'javascript:' + encodeURIComponent(source)
}

test('reads the InnoMafia payload as data, including Unicode and JSON-like notes', () => {
  assert.deepEqual(readProtocol(bookmarklet(protocol)), protocol)
})

test('rejects duplicate seats, invalid scores, and other bookmarklet formats', () => {
  assert.throws(() => readProtocol(bookmarklet({ ...protocol, seats: [seat, seat] })), /Формат/)
  assert.throws(() => readProtocol(bookmarklet({ ...protocol, seats: [{ ...seat, bonus: '0.25' }] })), /Формат/)
  assert.throws(() => readProtocol('javascript:alert(1)'), /Формат/)
})
