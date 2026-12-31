import { xMatchingEnabled } from '../config/x-matching'
import type { Mailbox } from './demo'
import { client } from './google'
import { places, type Answers } from './Questions'
import { roomState, type Action } from './Room'

export type ReunionAnswers = {
  type: 'A'
  matchVersion: 3
  self: { name: string; birth: string }
  partner: { name: string; birth: string }
  startedAt: string
}

export type Season =
  | { state: 'disabled'; expires_at?: never }
  | { state: 'collecting' | 'sealed' | 'open' | 'expired'; expires_at: string; mail_enabled?: boolean }

export async function readSeason() {
  if (!client) throw new Error('Missing configuration')
  const { data, error } = await client.rpc('memory_config')
  if (error) throw error
  const season = data as Season | null
  if (season?.state === 'disabled') return season
  if (!season || !['collecting', 'sealed', 'open', 'expired'].includes(season.state)
    || !Number.isFinite(Date.parse(season.expires_at))) {
    throw new Error('Invalid schedule')
  }
  return season
}

// Pin RPCs to the account that opened this form, even if a different tab signs in.
export async function authorization(owner: string) {
  const session = (await client?.auth.getSession())?.data.session
  if (!session || session.user.id !== owner) throw new Error('Account changed')
  return 'Bearer ' + session.access_token
}

export async function readPaired(owner: string): Promise<Mailbox> {
  if (!client) throw new Error('Missing configuration')
  const { data, error } = await client.from('memory_letters')
    .select('owner_id,answers,sealed_at').eq('owner_id', owner).maybeSingle()
  if (error) throw error
  const box: Mailbox = { letters: {}, room: { state: 'unavailable' } }
  if (!data) return box
  const summary = data.answers as {
    matchVersion?: number; self: { name: string }; partner: { name: string }; meetingPlace?: { type: keyof typeof places }
  }
  const masked = /^(?:\*|.\*\*)$/u
  const place = summary?.meetingPlace?.type
  const reunion = summary?.matchVersion === 3
  if (data.owner_id !== owner || (reunion ? place !== undefined : !place || !Object.hasOwn(places, place))
    || !masked.test(summary.self?.name) || !masked.test(summary.partner?.name) || !Number.isFinite(Date.parse(data.sealed_at))) {
    throw new Error('Invalid letter')
  }
  box.letters.A = {
    matchVersion: summary.matchVersion, legacy: !reunion && summary.matchVersion !== 2,
    id: data.sealed_at, sealedAt: data.sealed_at,
    self: summary.self.name, partner: summary.partner.name, place,
  }
  // A failed status lookup must not be presented as a failed seal or an empty match.
  if (xMatchingEnabled) box.room = await requestPaired(owner).catch(() => null)
  return box
}

export async function sealPaired(owner: string, answers: Answers | ReunionAnswers) {
  if (!client) throw new Error('Missing configuration')
  const token = await authorization(owner)
  const operation = 'matchVersion' in answers ? 'xauna_reunion' : 'seal_memory'
  const { error } = await client.rpc(operation, {
    answers,
    adult: true, processing: true, reconnect: true,
  })
    .setHeader('Authorization', token)
  if (error && error.code !== '23505') throw error
  const box = await readPaired(owner)
  if (!box.letters.A) throw new Error('Letter unavailable')
  return { ...box, duplicate: !!error }
}

export async function deletePaired(owner: string, sealedAt: string): Promise<Mailbox> {
  if (!client) throw new Error('Missing configuration')
  const { error } = await client.from('memory_letters').delete()
    .eq('owner_id', owner).eq('sealed_at', sealedAt).select('sealed_at').single()
  if (error) throw error
  return { letters: {}, room: { state: 'unavailable' } }
}

export async function requestPaired(owner: string, action: Action | 'read' = 'read', preset?: string, expected?: string) {
  if (!client) throw new Error('Missing configuration')
  const token = await authorization(owner)
  const { data, error } = await client.rpc('memory_room', { action, expected, preset })
    .setHeader('Authorization', token)
  if (error) throw error
  return roomState(data, expected)
}
