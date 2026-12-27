// WebSocket replies may arrive after the visitor has already changed panels.
// Read failures are retryable. A lost write reply has an unknown outcome.
export function postcardRequests(send, key) {
  const pending = new Map()
  let seq = 0
  const offline = '연결을 확인한 후 다시 시도해 주세요.'
  const unknown = '처리 결과를 확인하지 못했어요. 다시 보내기 전에 엽서함을 확인해 주세요.'
  function request(op, data = {}) {
    const id = ++seq
    const read = op === 'list'
    return new Promise(resolve => {
      function finish(reply) {
        clearTimeout(timer)
        pending.delete(id)
        resolve(reply ?? { error: read ? offline : unknown })
      }
      const timer = setTimeout(finish, read ? 12000 : 30000)
      pending.set(id, finish)
      try {
        if (!send({ type: 'postcard', request: id, key, op, ...data })) finish({ error: offline })
      } catch {
        finish()
      }
    })
  }
  return {
    request,
    receive(packet) { pending.get(packet.request)?.(packet) },
    disconnect() {
      for (const finish of pending.values()) finish()
    },
  }
}
