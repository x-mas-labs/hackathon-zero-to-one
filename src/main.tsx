const query = new URLSearchParams(location.search)
if (query.has('google') || query.has('code') || query.has('alertPayment')) {
  void import('./accountReturn').then(({ handleReturn }) => {
    if (!handleReturn()) location.replace('/')
  })
} else {
  window.addEventListener('xauna-board', async (event) => {
    const container = document.getElementById('boardRoot')
    const panel = container?.closest('dialog')
    if (!container || !panel) return
    try {
      const { mountBoard } = await import('./SaunaBoard')
      if (container.isConnected && panel.open)
        mountBoard(container, panel, (event as CustomEvent).detail)
    } catch {
      container.textContent = '게시판을 열지 못했어요. 닫고 다시 열어 주세요.'
    }
  })
  // Loading sign-in renames the page for the letter service. Keep the game's own title.
  window.addEventListener('xauna-match', (event) => {
    const { title } = document
    ;(event as CustomEvent).detail.ready = import('./SaunaMatch').finally(() => {
      document.title = title
    })
  })
  const game = document.querySelector<HTMLTemplateElement>('#game')!
  document.body.replaceChildren(game.content)
  // Only prefetch the game on the game route, never on sign-in/payment callbacks.
  for (const file of ['three.js', 'counter.js']) {
    const preload = document.createElement('link')
    preload.rel = 'modulepreload'
    preload.href = '/sauna/' + file
    document.head.append(preload)
  }
  const entry = '/sauna/main.js'
  // Dynamic import catches module resolution and top-level WebGL/check-in failures.
  void import(/* @vite-ignore */ entry).then(({ registerWristReading }) => {
    // Build-time gates keep disabled readings and their dependencies out of dist.
    if (import.meta.env.VITE_XAUNA_JYOTISH === '1')
      registerWristReading('인도 점성술', () => import('./readings/Jyotish'))
    if (import.meta.env.VITE_XAUNA_TAROT === '1')
      registerWristReading('연애 타로', () => import('./readings/Tarot'))
  }).catch(() => {
    const load = document.getElementById('load') ?? document.createElement('main')
    load.id = 'load'
    load.hidden = false
    const hint = document.createElement('span')
    hint.setAttribute('role', 'alert')
    hint.textContent = '싸우나를 열지 못했어요. 인터넷 연결을 확인하거나 WebGL 2를 지원하는 브라우저로 다시 열어 주세요.'
    const retry = document.createElement('button')
    retry.textContent = '다시 시도'
    retry.onclick = () => location.reload()
    document.getElementById('panel')?.closest('dialog')?.close()
    load.replaceChildren(hint, retry)
    document.body.append(load)
    retry.focus()
  })
}
