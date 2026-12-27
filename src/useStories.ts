import { useEffect, useRef, useState } from 'react'

type Room = number | 'exchange'
type Action = Record<string, string>
export type StoryRequest = <T>(room: Room, payload?: Action, signal?: AbortSignal) => Promise<T[]>

// The panel is unmounted on close. A late read must never restore old rows
// or unlock controls belonging to a later request.
export function useStories<T>(room: Room, request: StoryRequest, success: (rows: T[], action?: string) => void) {
  const [rows, setRows] = useState<T[]>([])
  const [busy, wait] = useState(true)
  const [error, warn] = useState('')
  const [message, notify] = useState('')
  const active = useRef<AbortController | null>(null)

  async function load(payload?: Action) {
    active.current?.abort()
    const controller = new AbortController()
    active.current = controller
    wait(true)
    warn('')
    notify('')
    try {
      const next = await request<T>(room, payload, controller.signal)
      if (controller.signal.aborted) return false
      setRows(next)
      success(next, payload?.action)
      return true
    } catch (cause) {
      if (!controller.signal.aborted) warn(cause instanceof Error ? cause.message : '다시 시도해 주세요.')
      return false
    } finally {
      if (!controller.signal.aborted) wait(false)
    }
  }

  useEffect(() => {
    void load()
    return () => active.current?.abort()
  }, [room, request])
  return { rows, busy, error, warn, message, notify, load }
}
