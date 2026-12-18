import assert from 'node:assert/strict'
import test from 'node:test'
import { runInNewContext } from 'node:vm'
import { fillMafiaUniverse } from '../extension/mu-editor.mjs'

// Like chrome.scripting.executeScript, run the editor function in a separate page context.
async function transfer(matches, existing = '') {
  const url = 'https://mafiauniverse.org/test'
  const name = { value: existing }
  const id = { value: existing ? '42' : '' }
  const row = {
    isConnected: true,
    querySelector: selector => selector === 'input.GamePlayers_Player_Name' ? name
      : selector.startsWith('input[type="hidden"]') ? id : null,
  }
  const fields = {}
  const document = {
    querySelectorAll: () => [{ name: 'GamePlayers[0].Position', value: '3', closest: () => row }],
    getElementById(key) {
      if (!key.startsWith('GamePlayers_0__')) return null
      const field = key.split('__')[1]
      return fields[field] ??= { style: {}, dispatchEvent() {} }
    },
    querySelector: () => null,
  }
  const fill = runInNewContext('(' + fillMafiaUniverse.toString() + ')', {
    document, location: new URL(url), window: {}, URL, URLSearchParams, AbortSignal, Event,
    fetch: async () => Response.json(matches),
    confirm: () => {
      assert.ok(existing, 'Empty seats must not require confirmation')
      return true
    },
  })
  await fill({
    seats: [{
      position: 3, name: 'Игрок', role: 'don', fouls: 2, bestMove: [1, 2, 4],
      bonus: 0.3, penalty: 0.1, technical: 0.6,
    }],
    first: 3, winner: 2,
  }, url)
  return { fields, name: name.value, id: id.value }
}

test('no exact match still transfers all game fields by position', async () => {
  const { fields, name, id } = await transfer([{ label: 'Игрок 2', id: 11 }])
  assert.equal(name, '')
  assert.equal(id, '')
  assert.equal(fields.GameRoleId.value, '4')
  assert.equal(fields.Foul.value, '2')
  assert.equal(fields.BestMove.value, '1,2,4')
  assert.equal(fields.KilledFirst.value, 'True')
  assert.equal(fields.BonusScore.value, '0,30')
  assert.equal(fields.PenaltyScore.value, '0,10')
  assert.equal(fields.TechPenaltyScore.value, '0,60')
})

test('ambiguous profiles preserve the existing MU identity after seating confirmation', async () => {
  const result = await transfer([{ label: 'Игрок', id: 11 }, { label: 'Игрок', id: 12 }], 'Старый ник')
  assert.equal(result.name, 'Старый ник')
  assert.equal(result.id, '42')
  assert.equal(result.fields.GameRoleId.value, '4')
})
