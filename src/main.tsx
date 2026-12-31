const query = new URLSearchParams(location.search)
if (query.has('google') || query.has('code') || query.has('alertPayment')) {
  void import('./accountReturn').then(({ handleReturn }) => {
    if (!handleReturn()) location.replace('/')
  })
} else {
  // Loading sign-in renames the page for the letter service. Keep the game's own title.
  window.addEventListener('xauna-match', (event) => {
    const { title } = document
    ;(event as CustomEvent).detail.ready = import('./SaunaMatch').finally(() => {
      document.title = title
    })
  })
  const game = document.querySelector<HTMLTemplateElement>('#game')!
  const entry = document.createElement('script')
  entry.type = 'module'
  entry.src = '/sauna/main.js'
  document.body.replaceChildren(game.content, entry)
}
