(() => {
  const outcomes = { civilian: 'Мирные', mafia: 'Мафия', draw: 'Ничья' }
  let host
  let reload

  function attach() {
    if (host?.isConnected) return
    const table = document.querySelector('input[name^="GamePlayers["][name$=".Position"]')?.closest('table')
    if (!table) return
    host = document.createElement('div')
    host.id = 'innomafia-transfer'
    const root = host.attachShadow({ mode: 'closed' })
    root.innerHTML = `
      <style>
        :host { display:block; margin:12px 0; color-scheme:dark; }
        section { background:#171922; border:1px solid #353945; padding:12px;
          border-radius:12px; color:#f1f3fa; font:14px/1.45 system-ui,sans-serif; text-align:left }
        .controls { display:flex; flex-wrap:wrap; gap:8px; align-items:center }
        b { padding:0 6px; color:#8ed8ff; letter-spacing:.02em }
        button,select { color:inherit; font:inherit; padding:8px 10px; height:38px;
          border-radius:8px; background:#0e1118; border:1px solid #383d4b; cursor:pointer }
        select { flex:1 1 200px; min-width:0; max-width:100%; text-overflow:ellipsis }
        button:hover:enabled { border-color:#7dd3fc }
        button:disabled,select:disabled { opacity:.5; cursor:default }
        #apply { flex:auto; background:linear-gradient(110deg,#7dd3fc,#74adfc); color:#081320; font-weight:700 }
        #reload { font:22px/1 system-ui; padding:0; width:38px }
        output { display:block; margin:8px 4px 0; overflow-wrap:anywhere; color:#c2cde1 }
        output:empty { display:none }
        output.error { color:#ffb5a7 }
      </style>
      <section aria-label="Перенос из InnoMafia">
        <div class="controls">
          <b>InnoMafia</b>
          <select aria-label="Завершённая игра"></select>
          <button type="button" id="reload" title="Обновить список" aria-label="Обновить список">↻</button>
          <button type="button" id="apply">Перенести в MU</button>
        </div>
        <output role="status"></output>
      </section>`
    table.before(host)
    const games = root.querySelector('select')
    const status = root.querySelector('output')
    const refresh = root.querySelector('#reload')
    const apply = root.querySelector('#apply')
    let source
    let busy = false
    let manualSelection = false
    let transferred = false

    function show(message, error = false) {
      status.textContent = message
      status.classList.toggle('error', error)
    }

    async function run(message) {
      if (busy) return
      busy = true
      const loading = message.type === 'list'
      const previous = source
      const previousId = games.value
      if (loading) source = undefined
      refresh.disabled = games.disabled = apply.disabled = true
      show(loading ? 'Загружаем игры…' : 'Проверяем игроков и заполняем форму…')
      try {
        const { result, error } = await chrome.runtime.sendMessage(message)
        if (error) throw new Error(error)
        if (!loading) {
          transferred = true
          return show(result)
        }
        transferred = false
        source = result
        const options = result.games.map(game =>
          new Option('№' + game.number + ' · ' + outcomes[game.outcome] +
            (game.preview ? ' · ' + game.preview : ''), game.id))
        games.replaceChildren(...options)
        if (manualSelection && previous?.origin === result.origin && result.games.some(g => g.id === previousId)) {
          games.value = previousId
        } else {
          manualSelection = false
        }
        show(options.length ? '' : 'Завершённых игр пока нет.')
      } catch (error) {
        if (loading) games.replaceChildren()
        show(error.message, true)
      } finally {
        busy = false
        refresh.disabled = false
        games.disabled = apply.disabled = !source?.games.length
      }
    }

    games.addEventListener('change', () => { manualSelection = true; show('') })
    refresh.addEventListener('click', () => run({ type: 'list' }))
    apply.addEventListener('click', event => {
      if (!event.isTrusted || busy) return
      const game = source?.games.find(g => g.id === games.value)
      if (game) run({ type: 'transfer', selected: { ...game, origin: source.origin } })
    })
    reload = () => {
      if (!transferred && host.isConnected) run({ type: 'list' })
    }
    reload()
  }

  attach()
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) reload?.()
  })
  new MutationObserver(attach).observe(document.body, { childList: true, subtree: true })
})()
