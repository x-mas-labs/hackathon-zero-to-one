import { localStore } from './safe-storage.js'

const boardKey = 'xauna.boardKey'
const valid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i

// All three views use one browser identity, including the in-memory fallback.
// The public game and the lazy React panel have separate module graphs.
export function openStoryBoard(detail) {
  window.dispatchEvent(new CustomEvent('xauna-board', { detail: { ...detail, requestStories } }))
}

export async function requestStories(room, payload, signal) {
  let key = localStore.getItem(boardKey)
  if (!valid.test(key)) {
    key = crypto.randomUUID()
    localStore.setItem(boardKey, key)
  }
  const controller = new AbortController()
  const abort = () => controller.abort()
  signal?.throwIfAborted()
  signal?.addEventListener('abort', abort, { once: true })
  const timer = setTimeout(abort, 12000)
  let response, data
  try {
    response = await fetch('/api/stories', {
      method: payload ? 'POST' : 'GET',
      signal: controller.signal,
      headers: {
        'x-story-key': key,
        'x-sauna-room': String(room),
        'Content-Type': 'application/json',
      },
      body: payload && JSON.stringify(payload),
    })
    data = await response.json()
    controller.signal.throwIfAborted()
  } catch {
    throw Error(payload
      ? '처리 결과를 확인하지 못했어요. 다시 보내기 전에 목록을 확인해 주세요.'
      : '게시판에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.')
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', abort)
  }
  if (!response.ok || !Array.isArray(data?.stories)) throw Error(data?.error || '다시 시도해 주세요.')
  return data.stories
}
