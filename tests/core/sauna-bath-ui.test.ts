import { expect, it, vi } from 'vitest'
import { bathRooms } from '../../public/sauna/bathRooms.js'

it('unlocks the admission form after timeout and rejects late approvals', () => {
  vi.useFakeTimers()
  const panel = document.createElement('dialog')
  const enter = vi.fn()
  const reconnect = vi.fn()
  const send = vi.fn(() => true)
  const rooms = bathRooms({
    panel,
    enter,
    send,
    reconnect,
    icon: () => '',
    resume: () => {},
    show: (_: string, html: string) => {
      panel.innerHTML = html
      panel.open = true
    },
  })
  try {
    rooms.open()
    rooms.receive({ rooms: [{ id: 'one', topic: '연애', count: 2, number: 1 }] })
    const join = panel.querySelector<HTMLButtonElement>('#bathList button')!
    join.click()
    expect(join.disabled).toBe(true)
    vi.advanceTimersByTime(10001)
    expect(join.disabled).toBe(false)
    expect(reconnect).toHaveBeenCalledOnce()
    rooms.receive({ joined: { id: 'one' }, seat: 2 })
    expect(send).toHaveBeenLastCalledWith({ type: 'bath', op: 'leave' })
    expect(enter).not.toHaveBeenCalled()
  } finally {
    vi.useRealTimers()
  }
})
