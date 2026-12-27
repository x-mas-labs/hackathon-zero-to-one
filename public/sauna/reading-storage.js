// The guest shelf lasts for this tab's current visit. Persistent shelves are
// opt-in, per verified account and never implicitly import an old device shelf.
import { sessionStore } from './safe-storage.js'

const visit = 'xauna.readings.visit'
const legacy = 'xauna.readings.v1'
let shelf
let unsubscribe
let revision = 0

export const accountShelf = () => !!shelf
export const readingRevision = () => revision

function read(value) {
  const rows = JSON.parse(value || '[]')
  if (!Array.isArray(rows)) throw Error('Invalid reading history')
  return rows.filter(r => r && typeof r.code === 'string' && typeof r.id === 'string')
}
export function historyRows() {
  try {
    return read(shelf ? localStorage.getItem(shelf) : sessionStore.getItem(visit))
  } catch {
    return []
  }
}
export function writeRows(rows) {
  if (shelf) localStorage.setItem(shelf, JSON.stringify(rows))
  else sessionStore.setItem(visit, JSON.stringify(rows))
}
export function clearVisitReadings() {
  revision++
  unsubscribe?.()
  unsubscribe = shelf = undefined
  sessionStore.removeItem(visit)
}
export function removeRows() {
  if (shelf) localStorage.removeItem(shelf)
  else sessionStore.removeItem(visit)
  revision++
}
export function legacyReading(code) {
  try {
    return read(localStorage.getItem(legacy)).find(row => row.code === code)
  } catch {
    return undefined
  }
}
export function removeLegacy() {
  localStorage.removeItem(legacy)
}

export async function enableShelf(api, owner, changed) {
  const before = revision
  const name = 'xauna.readings.user.' + owner
  if (!owner || shelf) throw Error('Account changed')
  let switched = false
  const stop = api.onAccountChange(next => {
    if (next === owner) return
    switched = true
    if (shelf === name) {
      clearVisitReadings()
      changed()
    }
  })
  try {
    if (await api.currentGoogleUser() !== owner || switched || before !== revision) throw Error('Account changed')
    const previous = read(localStorage.getItem(name))
    const codes = new Set(previous.map(r => r.code))
    const rows = [...previous, ...historyRows().filter(r => !codes.has(r.code))]
    localStorage.setItem(name, JSON.stringify(rows))
    clearVisitReadings()
    shelf = name
    unsubscribe = stop
  } catch (error) {
    stop?.()
    throw error
  }
}
