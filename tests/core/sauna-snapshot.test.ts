// @vitest-environment node
import { it, expect, vi } from 'vitest'
import { network } from '../../server/sauna-network'
import type { Event } from '../../server/sauna-relay'

it.each([10, 30, 96])('only forwards changes between heartbeats in a %i-guest snapshot', async (n) => {
  let receive!: (event: Event) => void
  let now = 500000
  const clock = vi.spyOn(Date, 'now').mockImplementation(() => now)
  const emit = vi.fn()
  const relay = network(
    async (onEvent, ready) => {
      receive = onEvent
      ready(true)
      return { send: async () => true, close() {} }
    },
    () => [],
    () => {},
    emit,
  )
  try {
    relay.open()
    await Promise.resolve()
    for (let seq = 0; seq <= 5; seq++) {
      receive({
        kind: 'snapshot',
        node: 'second',
        seq,
        at: now,
        guests: Array.from({ length: n }, (_, i) => ({
          id: String(i),
          scope: 9,
          a: [9, i ? 0 : seq, 0, 0, 0, 0, 0, 0],
        })),
      })
      now += 200
    }
    expect(emit).toHaveBeenCalledTimes(n + 5)
    now += 800
    receive({
      kind: 'snapshot',
      node: 'second',
      seq: 6,
      at: now,
      guests: [{ id: '1', scope: 9, a: [9, 0, 0, 0, 0, 0, 0, 0] }],
    })
    expect(emit).toHaveBeenCalledTimes(n + 5 + n)
    expect(emit).toHaveBeenCalledWith(9, { id: '0', gone: true })
    expect(emit.mock.calls.filter(([, packet]) => packet.id === '1' && packet.a)).toHaveLength(2)
  } finally {
    clock.mockRestore()
    relay.close()
  }
})
