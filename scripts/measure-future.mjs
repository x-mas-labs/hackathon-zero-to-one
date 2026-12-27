// Offline fixture using the same disposable PGlite setup as the DB tests.
import { openDatabase } from '../tests/supabase/xauna-db.ts'
const t = await openDatabase()
try {
  const a = await t.person()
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
  const rpc = (cmd, x = {}) => a.call('xauna_future_x($1,$2::jsonb)', [cmd, JSON.stringify(x)])
  await rpc('save', { birth: '1995-01-01', profile, consent: true })
  const [{ token }] = await t.admin('select token from xauna_private.future_profiles')
  for (let i = 1; i <= 31; i++) {
    const b = await t.person()
    await b.call('xauna_future_x($1,$2::jsonb)', [
      'save',
      JSON.stringify({
        birth: '1995-01-01',
        profile: { ...profile, gender: '남성', name: '사람' + i },
        consent: true,
      }),
    ])
    const [{ token: target }] = await t.admin(
      'select token from xauna_private.future_profiles where owner=$1',
      [b.id],
    )
    await rpc('like', { token: target })
    await b.call('xauna_future_x($1,$2::jsonb)', ['like', JSON.stringify({ token })])
    if ([1, 30, 31].includes(i)) {
      const data = await rpc('load')
      if (data.people.length !== Math.min(i, 30))
        throw Error('Review baseline changed. Check pagination.')
      console.log({
        pairs: i,
        visible: data.people.length,
        bytes: Buffer.byteLength(JSON.stringify(data)),
      })
    }
  }
  await t.admin(
    "insert into xauna_private.future_lines(actor,peer,body) select $1,token,repeat('가',100) from xauna_private.future_profiles cross join generate_series(1,100) where token<>$1",
    [token],
  )
  const result = await rpc('load')
  if (result.people.reduce((n, p) => n + p.lines.length, 0) !== 3000)
    throw Error('Review baseline changed. Check messages.')
  console.log({
    pairs: 31,
    lines: result.people.reduce((n, p) => n + p.lines.length, 0),
    bytes: Buffer.byteLength(JSON.stringify(result)),
  })
  const first = await rpc('load', { compact: true })
  const last = await rpc('matches', { compact: true, after: first.next })
  const chat = await rpc('chat', { compact: true, token: last.people[0].token })
  const all = [...first.people, ...last.people]
  if (
    new Set(all.map((p) => p.token)).size !== 31 ||
    last.next ||
    all.some((p) => 'lines' in p) ||
    chat.total !== 100 ||
    chat.lines.length !== 10
  )
    throw Error('Compact paging regression')
  console.log({
    first: first.people.length,
    next: last.people.length,
    lines: chat.lines.length,
    firstBytes: Buffer.byteLength(JSON.stringify(first)),
    nextBytes: Buffer.byteLength(JSON.stringify(last)),
    chatBytes: Buffer.byteLength(JSON.stringify(chat)),
  })
} finally {
  await t.close()
}
