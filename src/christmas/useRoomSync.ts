import { useLayoutEffect, useRef } from 'react'

// Inbox and room never poll simultaneously. Pause when hidden or while confirming a decision.
export function useRoomSync(
  enabled: boolean,
  delay: number,
  check: (active: () => boolean) => Promise<void>,
) {
  // Match the listener and its callback to the committed inbox. A reconnect can
  // arrive after the DOM changes but before passive effects subscribe again.
  const latest = useRef(check)
  useLayoutEffect(() => {
    latest.current = check
  }, [check])
  useLayoutEffect(() => {
    if (!enabled) return
    let live = true
    let pending = false
    let timer = 0
    function schedule() {
      window.clearTimeout(timer)
      if (live && !document.hidden) timer = window.setTimeout(tick, delay)
    }
    async function tick() {
      if (!live || pending || document.hidden) return
      pending = true
      try {
        await latest.current(() => live)
      } finally {
        pending = false
        schedule()
      }
    }
    function visibility() {
      if (document.hidden) window.clearTimeout(timer)
      else void tick()
    }
    schedule()
    document.addEventListener('visibilitychange', visibility)
    window.addEventListener('online', visibility)
    return () => {
      live = false
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', visibility)
      window.removeEventListener('online', visibility)
    }
  }, [enabled, delay])
}
