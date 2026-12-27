// @vitest-environment node
import { it, expect } from 'vitest'
import { futureDb } from './future-db.mjs'
it('enforces consent, age, reciprocal gaps, private ranking, mutual chat and deletion', async () => {
  const { db, call } = await futureDb()
  try {
    const a = crypto.randomUUID(),
      b = crypto.randomUUID(),
      c = crypto.randomUUID()
    const profile = {
      gender: '여성',
      younger: 2,
      older: 5,
      same: true,
      name: '달빛',
      word: '',
      title: '촛불',
      stem: 3,
      counts: [0, 2, 2, 1, 1],
      traits: [0, 0, 0, 0, 0, 0],
      ideal: [0, 0, 0, 0, 0, 0],
      hobbies: [1, 2],
    }
    const save = (id, birth, changes = {}, consent = true) =>
      call(id, 'save', { birth, profile: { ...profile, ...changes }, consent })
    await expect(save(a, '2020-01-01')).rejects.toThrow('adult')
    await expect(save(a, '1995-01-01', {}, false)).rejects.toThrow('invalid')
    await expect(save(a, '1995-01-01', { same: false, younger: 0, older: 0 })).rejects.toThrow(
      'invalid',
    )
    await save(a, '1995-01-01')
    const man = { gender: '남성', name: '솔잎', younger: 4 }
    expect((await save(b, '1990-01-01', man)).people).toEqual([])
    const peer = (await save(b, '1990-01-01', { ...man, younger: 5 })).people[0]
    await save(c, '1997-02-01', { ...man, name: '바람', traits: [1, 1, 1, 1, 1, 1] })
    const list = (await call(a, 'load')).people
    expect(list.map((x) => x.name)).toEqual(['솔잎', '바람'])
    expect(Object.keys(list[0]).sort()).toEqual([
      'element',
      'hobbies',
      'liked',
      'lines',
      'name',
      'relation',
      'title',
      'token',
      'word',
    ])
    const token = list[0].token
    await call(a, 'like', { token })
    await expect(call(a, 'send', { token, body: 'hi' })).rejects.toThrow('closed')
    await call(b, 'like', { token: peer.token })
    await call(a, 'send', { token, body: '안녕' })
    expect((await call(b, 'load')).people[0].lines).toEqual([{ mine: false, body: '안녕' }])
    await call(a, 'pause')
    expect((await call(b, 'load')).people).toEqual([])
    await call(a, 'resume')
    await call(a, 'report', { token })
    expect((await db.query('select * from xauna_private.reports')).rows).toHaveLength(1)
    expect((await call(b, 'load')).people).toEqual([])
    await call(a, 'delete')
    expect(await call(a, 'load')).toBeNull()
    await save(a, '1995-01-01')
    expect((await call(b, 'load')).people).toEqual([])
    await db.exec('delete from auth.sessions')
    await expect(call(a, 'load')).rejects.toThrow('login')
  } finally {
    await db.close()
  }
}, 20000)

it('ranks day stems and the entire distribution independently, without leaking either', async () => {
  const { db, call } = await futureDb()
  try {
    const a = crypto.randomUUID(),
      b = crypto.randomUUID(),
      c = crypto.randomUUID()
    const base = {
      gender: '남성',
      name: '테스트',
      word: '',
      same: true,
      younger: 0,
      older: 0,
      traits: [0, 0, 0, 0, 0, 0],
      ideal: [0, 0, 0, 0, 0, 0],
      hobbies: [0],
      title: '가을',
      counts: [2, 1, 1, 1, 1],
    }
    const save = (id, changes) =>
      call(id, 'save', { birth: '1994-01-11', consent: true, profile: { ...base, ...changes } })
    await expect(save(a, { stem: 10 })).rejects.toThrow('invalid')
    await save(a, { gender: '여성', stem: 8, counts: [0, 3, 2, 0, 1] })
    await save(b, { name: '합', stem: 3 })
    await save(c, { name: '상극', stem: 2 })
    const load = async () => (await call(a, 'load')).people
    let list = await load()
    expect(list.map((v) => v.relation)).toEqual(['합', '상극'])
    expect(list[0].element).toBe(0)
    await save(b, { name: '불', stem: 3, counts: [0, 3, 2, 0, 1] })
    await save(c, { name: '금', stem: 3, counts: [0, 1, 1, 3, 1] })
    list = await load()
    expect(list.map((v) => v.name)).toEqual(['금', '불'])
    expect(list[0].element).toBe(3)
    expect(list[1].element).toBeNull()
  } finally {
    await db.close()
  }
}, 20000)

const profile = {
  name: '달빛', word: '', gender: '여성', title: '촛불', same: true, younger: 0, older: 0,
  hobbies: [], stem: 3, counts: [0, 2, 2, 1, 1],
  traits: [0, 0, 0, 0, 0, 0], ideal: [0, 0, 0, 0, 0, 0],
}

it('allows only the first new registration and preserves a paused profile until explicitly edited', async () => {
  const { db, call } = await futureDb()
  try {
    const id = crypto.randomUUID()
    const draft = { birth: '1995-01-01', consent: true, compact: true, profile }
    const register = (name) => call(id, 'save', {
      ...draft, createOnly: true, profile: { ...profile, name },
    })
    expect(await call(id, 'load')).toBeNull()
    const results = await Promise.all([register('첫째'), register('둘째')])
    expect(results.filter(result => result.exists)).toEqual([{ exists: true }])
    const saved = results.find(result => result.profile).profile
    await call(id, 'pause')
    await expect(register('새 이름')).resolves.toEqual({ exists: true })
    await expect(call(id, 'load')).resolves.toEqual({ paused: true, profile: saved })
    await expect(call(id, 'save', { ...draft, birth: '1996-01-01' })).rejects.toThrow('year')
    await expect(call(id, 'save', draft)).resolves.toEqual({ paused: true, profile })
  } finally {
    await db.close()
  }
}, 20000)

it('pages past 30 mutual pairs, keeps recommendations, returns only the chosen latest 10 lines', async () => {
  const { db, call } = await futureDb()
  try {
    const id = crypto.randomUUID()
    const request = (cmd, payload = {}) => call(id, cmd, { ...payload, compact: true })
    await request('save', { birth: '1995-01-01', consent: true, profile })
    const me = (await db.query('select token from xauna_private.future_profiles')).rows[0].token
    await db.exec(`
      with peers as (
        insert into auth.users(id) select gen_random_uuid() from generate_series(1,32) returning id
      )
      insert into xauna_private.future_profiles(owner,born,profile)
      select id,born,profile || '{"gender":"남성"}' from peers cross join xauna_private.future_profiles;
      with pairs as (
        select token from xauna_private.future_profiles where token<>'${me}' order by token limit 31
      )
      insert into xauna_private.future_votes
      select '${me}', token, 'like' from pairs union all select token, '${me}', 'like' from pairs;
      insert into xauna_private.future_lines(actor,peer,body)
      select actor,peer,'message-' || n from xauna_private.future_votes cross join generate_series(1,99) n
      where actor='${me}' order by n;
    `)
    const legacy = await call(id, 'load')
    const first = await request('load')
    expect(legacy.people).toHaveLength(30)
    expect(first.people.filter(p => p.paired)).toHaveLength(30)
    expect(first.people.at(-1).paired).toBe(false)
    expect(first.people.every(p => !Object.hasOwn(p, 'lines'))).toBe(true)
    expect(first.next).toBe(first.people[29].token)
    expect(JSON.stringify(first)).not.toContain('message-')
    const second = await request('matches', { after: first.next })
    expect(second.next).toBeNull()
    expect(second.people).toHaveLength(1)
    const token = second.people[0].token
    expect(first.people.some(p => p.token === token)).toBe(false)
    const chat = await request('chat', { token })
    expect(chat.total).toBe(99)
    expect(chat.lines.map(l => l.body)).toEqual(Array.from({ length: 10 }, (_, i) => 'message-' + (90+i)))
    const sizes = [legacy, first, chat].map(v => Buffer.byteLength(JSON.stringify(v)))
    if (process.env.XAUNA_BENCH) console.log('future legacy/list/chat bytes', sizes)
    expect(sizes[1]).toBeLessThan(sizes[0] / 5)
    const sent = await request('send', { token, body: 'last' })
    expect(sent.total).toBe(100)
    expect(sent.lines).toHaveLength(10)
    expect(sent.lines.at(-1)).toEqual({ mine: true, body: 'last' })
    await expect(request('send', { token, body: 'one more' })).rejects.toThrow('closed')
    await expect(request('chat', { token: first.people.at(-1).token })).rejects.toThrow('closed')
    await request('block', { token })
    await expect(request('chat', { token })).rejects.toThrow('closed')
    expect((await request('load')).next).toBeNull()
  } finally {
    await db.close()
  }
}, 20000)
