import { useEffect, useRef, useState } from 'react'

type Room = number | 'exchange'
type Action = Record<string, string>
export type StoryRequest = <T, D = T>(
  room: Room, payload?: Action, signal?: AbortSignal, detailId?: string,
) => Promise<T[] | { stories: T[]; detail?: D | null }>

// The panel is unmounted on close. A late read must never restore old rows
// or unlock controls belonging to a later request.
export function useStories<T, D = T>(
  room: Room, request: StoryRequest,
  success: (rows: T[], action?: string, detail?: D | null, requestedId?: string) => void,
) {
  const [rows, setRows] = useState<T[]>([])
  const [pending, wait] = useState<'read' | 'write' | null>('read')
  const [error, warn] = useState('')
  const [message, notify] = useState('')
  const active = useRef<AbortController | null>(null)

  function cancelRead() {
    if (pending === 'read') {
      active.current?.abort()
      wait(null)
    }
  }

  async function load(payload?: Action, detailId?: string) {
    active.current?.abort()
    const controller = new AbortController()
    active.current = controller
    wait(payload ? 'write' : 'read')
    warn('')
    notify('')
    try {
      const result = await request<T, D>(room, payload, controller.signal, detailId)
      if (controller.signal.aborted) return false
      const next = Array.isArray(result) ? { stories: result } : result
      setRows(next.stories)
      success(next.stories, payload?.action, next.detail, detailId)
      return true
    } catch (cause) {
      if (!controller.signal.aborted) warn(cause instanceof Error ? cause.message : '다시 시도해 주세요.')
      return false
    } finally {
      if (!controller.signal.aborted) wait(null)
    }
  }

  useEffect(() => {
    void load()
    return () => active.current?.abort()
  }, [room, request])
  return {
    rows, busy: pending !== null, writing: pending === 'write', error, warn,
    message, notify, load, cancelRead,
  }
}
