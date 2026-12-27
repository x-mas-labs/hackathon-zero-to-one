import { createHash } from 'node:crypto'
import { BlobPreconditionFailedError } from '@vercel/blob'
import { type Card, page, pageSize, lifetime, MissingPage, postcardStore } from './sauna-card-store.js'

type Request = {
  key: string
  op: string
  before?: number
  filter?: string
  id?: number
  topic: number
  mood: number
  sticker: number
  message: string
}
const valid = (n: number, max: number) => Number.isInteger(n) && n >= 0 && n <= max

export function postcards() {
  const store = postcardStore()

  async function handle(m: Request, canWrite: boolean) {
    if (typeof m.key !== 'string' || !/^[0-9a-f]{32}$/.test(m.key))
      return { error: '저장소를 확인해 주세요.' }
    const owner = createHash('sha256').update(m.key).digest('hex')
    if (m.op !== 'list' && !canWrite) return { error: '익명 엽서로 이동한 뒤 작성해 주세요.' }
    const snapshot = await store.open(m.op === 'list')
    const now = Date.now()
    const cutoff = now - lifetime
    const pages = snapshot.pages.filter((p) => p.newest > cutoff)
    const tag = owner.slice(0, 4)
    async function active(index: number) {
      return (await store.rows(pages[index])).filter((c) => c.created > cutoff)
    }

    if (m.op === 'list') {
      const topic = Number(m.filter)
      const before = Number.isSafeInteger(m.before) ? Number(m.before) : Infinity
      const byTopic = valid(topic, 4)
      const mine = m.filter === 'mine'
      const rows = []
      for (const [i, p] of pages.entries()) {
        if (
          p.low >= before ||
          (byTopic && !(p.topics & (1 << topic))) ||
          (mine && !p.owners.includes(tag))
        )
          continue
        for (const c of await active(i)) {
          if (c.id >= before || (byTopic && c.topic !== topic) || (mine && c.owner !== owner)) continue
          rows.push({
            id: c.id,
            created: c.created,
            mine: c.owner === owner,
            message: c.message,
            topic: c.topic,
            mood: c.mood,
            sticker: c.sticker,
          })
          if (rows.length === 20) return { rows }
        }
      }
      return { rows }
    }
    // Purge mixed-age pages on every committed write, even a report on another page.
    for (const [i, p] of pages.entries()) {
      if (p.oldest <= cutoff) pages[i] = page(await active(i))
    }
    if (m.op === 'publish') {
      if (
        !valid(m.topic, 4) ||
        !valid(m.mood, 4) ||
        !valid(m.sticker, 5) ||
        typeof m.message !== 'string' ||
        !m.message.trim() ||
        m.message.length > 280
      )
        return { error: '엽서 내용을 확인해 주세요.' }
      let count = 0
      let head: Card[] | undefined
      for (const [i, p] of pages.entries()) {
        const recent = now - p.newest < 5000 && p.owners.includes(tag)
        if (!recent && (i > 0 || p.count === pageSize)) {
          count += p.count
          continue
        }
        const rows = await active(i)
        if (rows.some((c) => c.owner === owner && now - c.created < 5000))
          return { error: '5초 뒤에 다시 시도해 주세요.' }
        count += rows.length
        if (i === 0 && rows.length < pageSize) head = rows
      }
      if (count >= 5000) return { error: '지금은 우체통이 가득 찼어요.' }
      const card = {
        id: Math.max(now, (snapshot.pages[0]?.high ?? 0) + 1),
        created: now,
        owner,
        topic: m.topic,
        mood: m.mood,
        sticker: m.sticker,
        message: m.message.trim(),
        flags: [],
      }
      if (head) pages[0] = page([card, ...head])
      else pages.unshift(page([card]))
    } else {
      const i = pages.findIndex((p) => m.id !== undefined && p.low <= m.id && p.high >= m.id)
      if (i < 0) return { error: '이미 삭제된 엽서예요.' }
      const rows = await active(i)
      const index = rows.findIndex((c) => c.id === m.id)
      if (index < 0) return { error: '이미 삭제된 엽서예요.' }
      const card = rows[index]
      if (m.op === 'delete' && card.owner === owner) {
        rows.splice(index, 1)
        // Coalesce sparse neighbors without changing ids or the cursor boundary.
        if (!rows.length) pages.splice(i, 1)
        else {
          const neighbor = [i + 1, i - 1].find((j) => pages[j]?.count + rows.length <= pageSize)
          if (neighbor === undefined) pages[i] = page(rows)
          else {
            const extra = await active(neighbor)
            pages.splice(
              Math.min(i, neighbor),
              2,
              page(i < neighbor ? [...rows, ...extra] : [...extra, ...rows]),
            )
          }
        }
      } else if (m.op === 'report') {
        if (card.flags.includes(owner) || card.flags.length >= 50) return { reported: true }
        rows[index] = { ...card, flags: [...card.flags, owner] }
        pages[i] = page(rows)
      } else return { error: '엽서를 수정할 수 없어요.' }
    }
    await store.save(snapshot, pages)
    return m.op === 'report' ? { reported: true } : { changed: true }
  }

  return Object.assign(
    async (m: Request, canWrite: boolean) => {
      for (let n = 0; ; n++) {
        try {
          return await handle(m, canWrite)
        } catch (e) {
          if (n >= 2 || !(e instanceof BlobPreconditionFailedError || e instanceof MissingPage)) throw e
          // A removed page may belong to the previous index. Never treat it as empty.
          store.invalidate()
        }
      }
    },
    { invalidate: store.invalidate },
  )
}
