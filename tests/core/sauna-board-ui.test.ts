import { act, fireEvent, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { openStoryBoard, requestStories } from '../../public/sauna/stories.js'
import { mountBoard } from '../../src/SaunaBoard'

const fetchStories = vi.fn()
const storage = { getItem: vi.fn(), setItem: vi.fn() }
let panel: HTMLDialogElement
beforeEach(() => {
  document.body.innerHTML = '<dialog open><div id="boardRoot"></div></dialog>'
  panel = document.querySelector('dialog')!
  vi.stubGlobal('localStorage', storage)
  vi.stubGlobal('fetch', fetchStories)
})
afterEach(async () => {
  await act(async () => { panel.dispatchEvent(new Event('close')) })
  document.body.replaceChildren()
  vi.resetAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

async function open(detail: object) {
  window.addEventListener('xauna-board', e => {
    mountBoard(panel.querySelector('div')!, panel, (e as CustomEvent).detail)
  }, { once: true })
  await act(async () => openStoryBoard(detail))
}
const respond = (stories: unknown[]) => fetchStories.mockResolvedValueOnce(Response.json({ stories }))

it('writes a browser key once across daily, room and exchange requests', async () => {
  const data = new Map<string, string>()
  storage.getItem.mockImplementation(key => data.get(key) ?? null)
  storage.setItem.mockImplementation((key, value) => data.set(key, value))
  respond([])
  await requestStories('daily')
  respond([])
  await open({ room: 0, name: '마음', hz: 396 })
  respond([])
  await act(async () => fireEvent.click(screen.getByRole('button', { name: '새로고침' })))
  respond([])
  await requestStories('exchange')
  expect(fetchStories.mock.calls.map(([url]) => url)).toEqual([
    '/api/stories', summaryUrl, summaryUrl, '/api/stories',
  ])
  const headers = fetchStories.mock.calls.map(([, req]) => req.headers)
  expect(headers.map(h => h['x-sauna-room'])).toEqual(['daily', '0', '0', 'exchange'])
  expect(new Set(headers.map(h => h['x-story-key'])).size).toBe(1)
  expect(storage.setItem).toHaveBeenCalledTimes(1)
})

it('keeps caller-specific errors and does not retry a timed-out write', async () => {
  vi.useFakeTimers()
  fetchStories.mockResolvedValueOnce(Response.json({ error: '이미 답변이 도착했어요.' }, { status: 409 }))
  await expect(requestStories('exchange', { action: 'comment' })).rejects.toThrow('이미 답변')
  fetchStories.mockImplementationOnce((_, { signal }) => new Promise((_, reject) => {
    signal.addEventListener('abort', () => reject(signal.reason))
  }))
  const check = expect(requestStories('daily', { action: 'write' })).rejects.toThrow('목록을 확인')
  await vi.advanceTimersByTimeAsync(12000)
  await check
  expect(fetchStories).toHaveBeenCalledTimes(2)
  expect(vi.getTimerCount()).toBe(0)
})

it('aborts the panel request on close and ignores late data', async () => {
  let finish!: (r: Response) => void
  fetchStories.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
  await open({ exchange: true })
  await act(async () => { panel.dispatchEvent(new Event('close')) })
  expect(fetchStories.mock.calls[0][1].signal.aborted).toBe(true)
  await act(async () => finish(Response.json({ stories: [] })))
  expect(panel.textContent).toBe('')
})

it('keeps anonymous posts usable across all three screens with storage blocked', async () => {
  storage.getItem.mockImplementation(() => { throw new DOMException('blocked') })
  storage.setItem.mockImplementation(() => { throw new DOMException('blocked') })
  respond([])
  await open({ exchange: true })
  respond([{ id: '1', mine: true, body: '한 줄 고민입니다', comments: [] }])
  fireEvent.change(screen.getByLabelText('나의 한 줄 고민'), { target: { value: '한 줄 고민입니다' } })
  await act(async () => fireEvent.click(screen.getByText('익명으로 고민 보내기')))
  screen.getByText('한 줄 고민입니다')
  respond([])
  await requestStories('daily')
  respond([])
  await requestStories(3)
  expect(fetchStories).toHaveBeenCalledTimes(4)
  expect(new Set(fetchStories.mock.calls.map(([, req]) => req.headers['x-story-key'])).size).toBe(1)
  expect(document.querySelectorAll('#storageNotice')).toHaveLength(1)
})

const summaryUrl = '/api/stories?view=summary'
const room = { room: 7, name: '노을', hz: 963 }
const makePost = (index: number) => ({
  id: crypto.randomUUID(), title: '게시물 ' + index, category: index % 2 ? '후기' : '자유게시판',
  mine: index === 3, author: '손님', created: Date.now(), body: '🌿'.repeat(80) + ' 전체 글 ' + index,
  comments: [{ id: crypto.randomUUID(), author: '둘째', body: '첫 댓글 ' + index, mine: false }],
  up: index, down: 0, vote: null as string | null,
})
type Post = ReturnType<typeof makePost>
const summary = ({ comments, ...row }: Post) => ({
  ...row, body: Array.from(row.body).slice(0, 80).join(''), commentCount: comments.length,
})
const reply = (posts: Post[], detail?: Post | null) =>
  fetchStories.mockResolvedValueOnce(Response.json({ stories: posts.map(summary), detail }))
const click = async (name: string | RegExp) => {
  await act(async () => { fireEvent.click(screen.getByRole('button', { name })) })
}
const lastRequest = () => fetchStories.mock.calls.at(-1)!
const expectDetail = (post: Post, method = 'GET') => {
  const [url, options] = lastRequest()
  expect(url).toBe(summaryUrl + '&detail=' + post.id)
  expect(options.method).toBe(method)
  expect(options.headers['x-sauna-room']).toBe('7')
}
async function openPost(post: Post) {
  reply([post])
  await open(room)
  reply([post], post)
  await click(/게시물/)
  expectDetail(post)
  screen.getByText(post.body)
}

it('pages, filters, and sorts summaries locally and returns to the same page after detail', async () => {
  const posts = Array.from({ length: 160 }, (_, i) => makePost(i))
  reply(posts)
  await open(room)
  expect(document.querySelectorAll('.plank')).toHaveLength(3)
  expect(document.querySelector('.turn')).toHaveTextContent('1 / 54')
  expect(panel.textContent).not.toMatch(/전체 글|첫 댓글/)
  await click('내 글')
  screen.getByText('게시물 3')
  expect(document.querySelectorAll('.plank')).toHaveLength(1)
  await click('전체')
  await click('추천순')
  expect(document.querySelector('.plank strong')).toHaveTextContent('게시물 159')
  await click('다음 페이지')
  expect(fetchStories).toHaveBeenCalledTimes(1)
  reply(posts, posts[156])
  await click(/게시물 156/)
  expectDetail(posts[156])
  screen.getByText('첫 댓글 156')
  await click('목록으로')
  expect(document.querySelector('.turn')).toHaveTextContent('2 / 54')
  expect(document.querySelector('.plank strong')).toHaveTextContent('게시물 156')
  expect(panel.textContent).not.toContain('전체 글')
  expect(fetchStories).toHaveBeenCalledTimes(2)
})

it('uses the write response directly and refreshes the chosen detail for votes and comments', async () => {
  const post = { ...makePost(3), comments: [] as Post['comments'] }
  reply([])
  await open(room)
  await click('후기 남기기')
  fireEvent.change(screen.getByLabelText('제목'), { target: { value: post.title } })
  fireEvent.change(screen.getByLabelText('내용'), { target: { value: post.body } })
  reply([post], post)
  await click('후기 등록')
  expect(fetchStories).toHaveBeenCalledTimes(2)
  expect(lastRequest()[0]).toBe(summaryUrl)
  expect(JSON.parse(lastRequest()[1].body)).toMatchObject({ action: 'write', category: '후기' })
  screen.getByText(post.body)
  const voted = { ...post, up: 4, vote: 'up' }
  reply([voted], voted)
  await click('추천 3')
  expectDetail(voted, 'POST')
  expect(screen.getByRole('button', { name: '추천 4' })).toHaveAttribute('aria-pressed', 'true')
  const commented = { ...voted, comments: [{ id: crypto.randomUUID(), body: '제 댓글', mine: true, author: '손님' }] }
  const comment = screen.getByLabelText('댓글', { selector: 'input' })
  fireEvent.change(comment, { target: { value: '제 댓글' } })
  reply([commented], commented)
  await click('등록')
  expectDetail(voted, 'POST')
  expect(JSON.parse(lastRequest()[1].body)).toEqual({ id: voted.id, action: 'comment', body: '제 댓글' })
  expect(comment).toHaveValue('')
  screen.getByText('제 댓글')
  await click('목록으로')
  expect(document.querySelector('.postMeta span')).toHaveTextContent('4 0 1')
  expect(screen.getByRole('button', { name: '후기' })).toHaveAttribute('aria-pressed', 'true')
})

it('cancels a pending read on back and ignores a late response after opening another post', async () => {
  const posts = [makePost(1), makePost(2)]
  reply(posts)
  await open(room)
  let finish!: (r: Response) => void
  fetchStories.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
  await click(/게시물 1/)
  screen.getByText('글을 불러오고 있어요…')
  const signal = lastRequest()[1].signal
  await click('목록으로')
  expect(signal.aborted).toBe(true)
  reply(posts, posts[1])
  await click(/게시물 2/)
  await act(async () => finish(Response.json({ stories: posts.map(summary), detail: posts[0] })))
  screen.getByText(posts[1].body)
  expect(panel.textContent).not.toContain(posts[0].body)
})

it.each(['missing', 'stale', 'different'])('retires an inaccessible or mismatched detail after refresh (%s)', async mode => {
  const post = makePost(1)
  await openPost(post)
  if (mode === 'missing') reply([], null)
  else if (mode === 'stale') reply([], post)
  else {
    const other = makePost(2)
    reply([other], other)
  }
  await click('새로고침')
  expectDetail(post)
  expect(panel.textContent).not.toMatch(/첫 댓글|전체 글/)
  screen.getByText('이 글은 더 이상 볼 수 없어요.')
  screen.getByRole('region', { name: '게시글 목록' })
})

it.each([1, 3])('updates only the affected detail on comment moderation, then returns to the list on post moderation (%s)', async index => {
  vi.stubGlobal('confirm', () => true)
  const post = makePost(index)
  post.comments[0].mine = !post.mine
  await openPost(post)
  const clean = { ...post, comments: [] }
  reply([clean], clean)
  await click(post.mine ? '신고' : '삭제')
  expectDetail(post, 'POST')
  expect(JSON.parse(lastRequest()[1].body).commentId).toBe(post.comments[0].id)
  screen.getByText('댓글 0')
  reply([])
  await click(post.mine ? '삭제' : '신고')
  expect(lastRequest()[0]).toBe(summaryUrl)
  expect(JSON.parse(lastRequest()[1].body)).toEqual({ id: post.id, action: post.mine ? 'remove' : 'report' })
  expect(panel.textContent).not.toContain(post.title)
  screen.getByRole('region', { name: '게시글 목록' })
})

it('allows a failed detail read to retry and leaves an unsent comment intact on error', async () => {
  const post = makePost(1)
  reply([post])
  await open(room)
  fetchStories.mockRejectedValueOnce(new Error('offline'))
  await click(/게시물 1/)
  expect(screen.getByRole('alert')).toHaveTextContent('연결하지 못했어요')
  reply([post], post)
  await click('새로고침')
  expectDetail(post)
  const comment = screen.getByLabelText('댓글', { selector: 'input' })
  fireEvent.change(comment, { target: { value: '유지할 입력' } })
  fetchStories.mockResolvedValueOnce(Response.json({ error: '댓글이 가득 찼어요.' }, { status: 409 }))
  await click('등록')
  expect(comment).toHaveValue('유지할 입력')
  expect(screen.getByRole('alert')).toHaveTextContent('댓글이 가득 찼어요.')
  expect(fetchStories).toHaveBeenCalledTimes(4)
})

it('derives summaries and the selected detail when a legacy server ignores the query', async () => {
  const posts = [makePost(1), makePost(2)]
  respond(posts)
  await open(room)
  expect(panel.textContent).not.toMatch(/전체 글|첫 댓글/)
  expect(document.querySelector('.plank>span')?.textContent).toBe('🌿'.repeat(80))
  respond(posts)
  await click(/게시물 2/)
  screen.getByText('첫 댓글 2')
  screen.getByText(posts[1].body)
})
