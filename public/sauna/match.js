// Google sign-in and matching live in the app bundle. src/main.tsx answers this event.
export async function loadMatch() {
  const request = {}
  window.dispatchEvent(new CustomEvent('xauna-match', { detail: request }))
  if (!request.ready) throw Error('Matching is unavailable')
  return request.ready
}

export async function openMatch(panel, room, api) {
  panel.setAttribute('aria-label', '마음 보관함')
  panel.innerHTML = `<div class="row"><h2>마음 보관함</h2>
    <button class="close" aria-label="닫기">×</button></div>
    <div id="matchRoot" role="status">보관함을 여는 중이에요.</div>`
  panel.querySelector('.close').onclick = () => panel.close()
  const root = panel.querySelector('#matchRoot')
  if (!panel.open) panel.showModal()
  const closed = new Promise((resolve) => panel.addEventListener('close', resolve, { once: true }))
  try {
    const { mountMatch } = api ?? (await loadMatch())
    if (!root.isConnected || !panel.open) return
    root.removeAttribute('role')
    mountMatch(root, panel, room)
  } catch {
    root.textContent = '보관함을 열지 못했어요. 닫고 다시 열어 주세요.'
  }
  await closed
}
