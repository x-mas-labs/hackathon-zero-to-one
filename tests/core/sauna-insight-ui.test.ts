import { fireEvent, screen, waitFor } from '@testing-library/dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { elements, resetVisitChart, wristService } from '../../public/sauna/fortune.js'
import { conversation, Left } from '../../public/sauna/talk.js'
import { future } from '../../public/sauna/future.js'
import * as match from '../../src/SaunaMatch'

const google = vi.hoisted(() => ({
  currentGoogleUser: vi.fn(),
  requireGoogle: vi.fn(),
  onAccountChange: vi.fn(),
  cancelGoogle: vi.fn(),
  signOutGoogle: vi.fn(),
  client: null,
}))
vi.mock('../../src/christmas/google', () => google)
vi.mock('../../src/christmas/pairing', () => ({
  authorization: async (owner: string) => 'Bearer ' + owner,
}))

const storage = new Map<string, string>()
const request = vi.fn()
const futureRequest = vi.fn()
const privateLine = '둘만의 <strong>첫 마디</strong>를 골라 보세요.'
const attach = (event: Event) => {
  ;(event as CustomEvent).detail.ready = Promise.resolve({ ...match, futureRequest })
}
const click = async (name: string | RegExp) => (await screen.findByRole('button', { name })).click()
const visit = () => conversation(document.body.appendChild(document.createElement('div')))
const changeAccount = () => google.onAccountChange.mock.calls[0][0]('new-owner')
async function birthday(time = '') {
  fireEvent.input(await screen.findByLabelText('생년월일'), { target: { value: '19801016' } })
  if (time) fireEvent.input(screen.getByLabelText(/태어난 시간/), { target: { value: time } })
  screen.getByText('여성').click()
  await click('내 오행 보기')
}
async function openReading() {
  const done = elements(visit(), '손님')
  await birthday('11:30')
  await click(/상세 사주 지금 보기/)
  await click(/연애 풀이 더 보기/)
  return { done }
}
async function finishFallback() {
  await waitFor(() => expect(document.body).toHaveTextContent('기본 연애운을 들려드릴게요'))
  await click('다음')
  await click('대청 바로 입장')
}

beforeEach(() => {
  sessionStorage.clear()
  resetVisitChart()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
  })
  vi.stubGlobal('matchMedia', () => ({ matches: true }))
  vi.stubGlobal('fetch', request)
  google.currentGoogleUser.mockResolvedValue('owner')
  request.mockImplementation(async () => Response.json({ text: privateLine }))
  window.addEventListener('xauna-match', attach)
})
afterEach(() => {
  window.removeEventListener('xauna-match', attach)
  document.body.replaceChildren()
  storage.clear()
  vi.unstubAllGlobals()
  vi.resetAllMocks()
})

it.each([false, true])('allows guest entry without login or generation, detailed reading %s', async (detail) => {
  const done = elements(visit(), '손님')
  await birthday()
  if (detail) {
    await click(/상세 사주 지금 보기/)
    await click('대청 바로 입장')
  } else await click('오행만 보고 대청 입장')
  await done
  expect(google.currentGoogleUser).not.toHaveBeenCalled()
  expect(google.requireGoogle).not.toHaveBeenCalled()
  expect(request).not.toHaveBeenCalled()
})

it('keeps the reading on canceled login without generating or changing usage', async () => {
  google.currentGoogleUser.mockResolvedValue(null)
  google.requireGoogle.mockRejectedValue(Error('cancel'))
  const { done } = await openReading()
  const before = sessionStorage.getItem('xauna.readings.visit')
  await click('나의 연애 스타일')
  await click('Google로 로그인')
  await finishFallback()
  await done
  expect(request).not.toHaveBeenCalled()
  expect(sessionStorage.getItem('xauna.readings.visit')).toBe(before)
})

it('sends only derived facts on a double tap and hides the private text on account change', async () => {
  const { done } = await openReading()
  const button = await screen.findByRole('button', { name: '나의 연애 스타일' })
  button.click()
  button.click()
  await waitFor(() => expect(document.body).toHaveTextContent(privateLine))
  expect(document.querySelector('.talkLine strong')).toBeNull()
  expect(request).toHaveBeenCalledTimes(1)
  const [url, init] = request.mock.calls[0]
  expect(url).toBe('/api/sauna-insight')
  expect(init.method).toBe('POST')
  expect(init.headers.Authorization).toBe('Bearer owner')
  expect(JSON.parse(init.body)).toEqual({
    topic: 'style', facts: { kind: 'reading', stem: 8, season: 2, counts: [0, 3, 2, 2, 1] },
  })
  expect(JSON.stringify([...storage])).not.toContain(privateLine)
  changeAccount()
  await waitFor(() => expect(document.body).not.toHaveTextContent(privateLine))
  await click(/이전 대화/)
  expect(document.body).not.toHaveTextContent(privateLine)
  await click('지금 대화로')
  await finishSwitch()
  await done
})

async function finishSwitch() {
  await waitFor(() => expect(document.body).toHaveTextContent('생일을 다시 입력해 주세요'))
  await click('다음')
  await click('대청 바로 입장')
}

it('never sends a previous chart after switching accounts in the topic menu', async () => {
  const { done } = await openReading()
  await click('나의 연애 스타일')
  await waitFor(() => expect(document.body).toHaveTextContent(privateLine))
  await click('다음')
  await screen.findByRole('button', { name: '나에게 맞는 연애 속도' })
  google.currentGoogleUser.mockResolvedValue('new-owner')
  google.onAccountChange.mock.calls.at(-1)![0]('new-owner')
  await click('나에게 맞는 연애 속도')
  await finishSwitch()
  await done
  expect(request).toHaveBeenCalledTimes(1)
})

it('discards a late answer after an account switch', async () => {
  let answer!: (response: Response) => void
  request.mockImplementation(() => new Promise((resolve) => { answer = resolve }))
  const { done } = await openReading()
  await click('나에게 맞는 연애 속도')
  await waitFor(() => expect(request).toHaveBeenCalledTimes(1))
  changeAccount()
  answer(Response.json({ text: privateLine }))
  await finishSwitch()
  await done
  expect(document.body).not.toHaveTextContent(privateLine)
})

it.each([429, 503, 200, 'network'])('returns to the free rule reading on %s', async (failure) => {
  if (typeof failure === 'number') request.mockResolvedValue(Response.json({ text: '' }, { status: failure }))
  else request.mockRejectedValue(Error('offline'))
  const { done } = await openReading()
  const before = sessionStorage.getItem('xauna.readings.visit')
  await click('반복하기 쉬운 연애 패턴')
  await finishFallback()
  await done
  expect(sessionStorage.getItem('xauna.readings.visit')).toBe(before)
})

it('reopens from the wristband with unknown time and no second gender question', async () => {
  const entered = elements(visit(), '손님')
  await birthday()
  await click('오행만 보고 대청 입장')
  await entered
  const panel = document.body.appendChild(document.createElement('dialog'))
  panel.open = true
  panel.close = () => { panel.open = false }
  const done = wristService(panel, (_: string, html: string) => { panel.innerHTML = html }, '손님')
  await click(/연애 풀이 더 보기/)
  for (const [label, topic] of [['좋아하는 마음을 표현하는 방식', 'affection'], ['내가 편안함을 느끼는 연애', 'comfort']]) {
    await click(label)
    await waitFor(() => expect(document.body).toHaveTextContent(privateLine))
    const payload = JSON.parse(request.mock.calls.at(-1)![1].body)
    expect(payload.topic).toBe(topic)
    expect(payload.facts.counts.reduce((a: number, b: number) => a + b)).toBe(6)
    await click('다음')
  }
  await click('돌아가기')
  await click('대청으로')
  await done
  expect(storage.size).toBe(0)
})

it('replays a saved personal reading from the wristband without requesting the birthday again', async () => {
  const panel = document.body.appendChild(document.createElement('dialog'))
  panel.open = true
  panel.close = () => { panel.open = false }
  const done = wristService(panel, (_: string, html: string) => { panel.innerHTML = html }, '손님')
  await click(/지난 풀이 보관함/)
  await click('계정에 저장한 연애 풀이')
  await click('나의 연애 스타일')
  await waitFor(() => expect(document.body).toHaveTextContent(privateLine))
  expect(JSON.parse(request.mock.calls[0][1].body)).toEqual({ topic: 'style', replay: true })
  await click('다음')
  await click('돌아가기')
  await click('대청으로')
  await done
})

async function fillRegistration() {
  fireEvent.input(await screen.findByLabelText(/나를 한 단어/), { target: { value: '다정함' } })
  for (const pass of [1, 2]) {
    await screen.findByLabelText(/가까워지는 속도/)
    for (const select of screen.getAllByRole('combobox')) fireEvent.change(select, { target: { value: String(pass) } })
    await click('다음')
  }
  await screen.findByLabelText('동갑')
  expect(screen.queryByLabelText(/나의 성별/)).toBeNull()
  await click('등록 전에 확인하기')
  ;(await screen.findByLabelText(/만 19세 이상이며/)).click()
}

it('keeps registration available after a reading without asking for gender twice', async () => {
  futureRequest.mockResolvedValue(null)
  const { done } = await openReading()
  await click('나의 연애 스타일')
  await click('다음')
  await click('돌아가기')
  await click('내 오행과 어울리는 인연 찾기')
  await fillRegistration()
  await click('등록하기')
  expect(google.requireGoogle).not.toHaveBeenCalled()
  await click('다음')
  await done
  expect(futureRequest).toHaveBeenCalledWith('owner', 'save', expect.objectContaining({
    createOnly: true, profile: expect.objectContaining({ gender: '여성', word: '다정함' }),
  }))
})

const peer = {
  token: 'candidate', name: '이름', word: '비밀', title: '바다',
  hobbies: [1, 7], relation: '상생', element: null, lines: [],
}
const state = { profile: { hobbies: [1, 7], same: true }, people: [peer] }

const adultChart = () => ({
  birth: { year: 1980, month: 10, date: 16 }, gender: '여성',
  me: { title: '촛불', stem: 3 }, counts: [0, 2, 2, 1, 1],
})
const paused = { profile: { ...state.profile, name: '기존 이름' }, paused: true }

it('registers a new guest with one login after consent and one create-only save', async () => {
  google.currentGoogleUser.mockResolvedValue(null)
  google.requireGoogle.mockResolvedValue('owner')
  futureRequest.mockResolvedValueOnce(null).mockResolvedValueOnce(state)
  const done = future(visit(), '손님', adultChart)
  await click('처음 등록하기')
  await fillRegistration()
  expect(google.requireGoogle).not.toHaveBeenCalled()
  await click('로그인하고 등록')
  await click('다음')
  await done
  expect(google.requireGoogle).toHaveBeenCalledTimes(1)
  expect(futureRequest.mock.calls).toEqual([
    ['owner', 'load', { compact: true }],
    ['owner', 'save', expect.objectContaining({ createOnly: true, consent: true })],
  ])
})

it.each([false, true])('requires explicit replacement after a guest consents and logs in, replace %s', async replace => {
  google.currentGoogleUser.mockResolvedValue(null)
  google.requireGoogle.mockResolvedValue('owner')
  futureRequest.mockResolvedValue(paused)
  const done = future(visit(), '손님', adultChart)
  await click('처음 등록하기')
  await fillRegistration()
  expect(google.requireGoogle).not.toHaveBeenCalled()
  expect(futureRequest).not.toHaveBeenCalled()
  await click('로그인하고 등록')
  await screen.findByRole('button', { name: '기존 소개 유지' })
  expect(futureRequest.mock.calls).toEqual([['owner', 'load', { compact: true }]])
  await click(replace ? '방금 입력한 답변으로 수정' : '기존 소개 유지')
  await screen.findByRole('button', { name: '소개 재개' })
  await click('대청으로')
  await done
  expect(google.requireGoogle).toHaveBeenCalledTimes(1)
  expect(futureRequest).toHaveBeenCalledTimes(replace ? 2 : 1)
  if (replace) expect(futureRequest).toHaveBeenLastCalledWith('owner', 'save', {
    compact: true, birth: '1980-10-16', consent: true,
    profile: expect.objectContaining({ name: '손님', word: '다정함' }),
  })
})

it('reuses a sign-in completed during the optional reading before starting a new form', async () => {
  google.currentGoogleUser.mockResolvedValueOnce(null).mockResolvedValue('owner')
  futureRequest.mockResolvedValue(paused)
  const done = future(visit(), '손님', adultChart, async () => true)
  await click('처음 등록하기')
  await screen.findByRole('button', { name: '소개 재개' })
  await click('대청으로')
  await done
  expect(google.requireGoogle).not.toHaveBeenCalled()
  expect(futureRequest.mock.calls).toEqual([['owner', 'load', { compact: true }]])
})

it('reloads the winning profile after registration in another tab', async () => {
  futureRequest.mockResolvedValueOnce(null).mockResolvedValueOnce({ exists: true }).mockResolvedValueOnce(paused)
  const done = future(visit(), '손님', adultChart)
  await fillRegistration()
  await click('등록하기')
  await click('기존 소개 유지')
  await screen.findByRole('button', { name: '소개 재개' })
  await click('대청으로')
  await done
  expect(futureRequest.mock.calls.map(([, cmd]) => cmd)).toEqual(['load', 'save', 'load'])
  expect(futureRequest.mock.calls[1][2].createOnly).toBe(true)
})

it('drops an inaccessible recommendation and refreshes the list', async () => {
  futureRequest.mockResolvedValueOnce(state).mockResolvedValueOnce({ ...state, people: [] })
  request.mockResolvedValue(Response.json({ text: privateLine }, { status: 403 }))
  const done = future(visit(), '손님', vi.fn())
  await click(/이름 · 대화 가능/)
  await click('추천 이유 더 보기')
  await waitFor(() => expect(document.body).toHaveTextContent('아직 조건이 맞는 인연이 없어요'))
  expect(document.body).not.toHaveTextContent(privateLine)
  await click('대청으로')
  await done
})

it('requests a reason by candidate token only and keeps mutual chat accessible', async () => {
  futureRequest.mockResolvedValue(state)
  const done = future(visit(), '손님', vi.fn())
  await click(/이름 · 대화 가능/)
  await click('추천 이유 더 보기')
  await waitFor(() => expect(document.body).toHaveTextContent(privateLine))
  expect(JSON.parse(request.mock.calls[0][1].body)).toEqual({ topic: 'match', candidate: 'candidate' })
  await click('다음')
  await click(/대화 열기/)
  expect(await screen.findByLabelText('메시지')).toBeInTheDocument()
  await click('목록으로')
  await click('대청으로')
  await done
})

it('loads later conversations separately and erases the current chat and history after an account change', async () => {
  const { profile } = state
  const compact = { ...peer, paired: true, lines: undefined }
  futureRequest.mockResolvedValueOnce({ profile, people: [], next: 'cursor' })
    .mockResolvedValueOnce({ profile, people: [compact] })
    .mockResolvedValueOnce({ total: 99, lines: [{ mine: false, body: '비공개 메시지' }] })
  const done = future(visit(), '손님', vi.fn())
  await click('다음 대화 보기')
  await click(/이름 · 대화 가능/)
  await click(/대화 열기/)
  await screen.findByLabelText('메시지')
  expect(futureRequest).toHaveBeenLastCalledWith('owner', 'chat', { compact: true, token: 'candidate' })
  expect(document.body).toHaveTextContent('비공개 메시지')
  expect(document.body).toHaveTextContent('99/100')
  await click(/이전 대화/)
  changeAccount()
  await expect(done).rejects.toBeInstanceOf(Left)
  expect(document.body).not.toHaveTextContent('비공개 메시지')
  expect(document.body).not.toHaveTextContent('이름')
  expect(screen.queryByLabelText('메시지')).toBeNull()
})
