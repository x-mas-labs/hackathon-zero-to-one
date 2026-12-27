import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { paymentReturn, pendingOrder, recoverOrder } from './alertCheckout'

vi.mock('./google', () => ({
  client: { auth: { getSession: async () => ({ data: { session: { user: { id: 'a' }, access_token: 'access' } } }) } },
}))
beforeEach(() => {
  const data: Record<string, string> = {}
  vi.stubGlobal('localStorage', {
    data,
    getItem: (key: string) => data[key] ?? null,
    setItem: (key: string, value: string) => { data[key] = value },
    removeItem: (key: string) => { delete data[key] },
  })
})
afterEach(() => {
  history.replaceState(null, '', '/')
  sessionStorage.clear()
  document.body.replaceChildren()
  vi.unstubAllGlobals()
})

it('recovers after reload with the same order and never persists a payment key', async () => {
  const request = vi.fn().mockRejectedValueOnce(Error('Lost response'))
    .mockResolvedValueOnce(Response.json({ paid: true }))
  vi.stubGlobal('fetch', request)
  document.body.innerHTML = '<div id="root"></div>'
  sessionStorage.setItem('merry.alert.order', JSON.stringify({ owner: 'a', orderId: 'old' }))
  history.replaceState(null, '', '/?alertPayment=success&paymentKey=secret&orderId=old&amount=990')
  paymentReturn()
  await vi.waitFor(() => expect(document.querySelector('button')).not.toBeNull())
  expect(location.search).toContain('alertPayment=recover')
  expect(location.search + JSON.stringify(localStorage) + JSON.stringify(sessionStorage)).not.toContain('secret')
  expect(pendingOrder('a')).toBe('old')
  expect(pendingOrder('b')).toBeNull()
  await expect(recoverOrder('b')).rejects.toThrow()
  paymentReturn()
  await vi.waitFor(() => expect(location.search).not.toContain('alertPayment'))
  expect(location.search).toContain('mailbox=inbox')
  expect(pendingOrder('a')).toBeNull()
  expect(JSON.parse(request.mock.calls[1][1].body)).toEqual({ owner: 'a', orderId: 'old', amount: 990, action: 'recover' })
})
