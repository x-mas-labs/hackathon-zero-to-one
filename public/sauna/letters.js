import { postcardRequests } from './postcard-requests.js'
import { localStore as localStorage } from './safe-storage.js'
const topics = ['재회', '짝사랑', '연락', '마음 정리', '그 밖의 이야기']
const moods = [
  '다시 만났어요',
  '연락이 닿았어요',
  '기다리는 중이에요',
  '조금 편해졌어요',
  '응원이 필요해요',
]
const stamps = [
  '🌸',
  '💌',
  '🍀',
  '🌙',
  '🍊',
  '<img class="sheepStamp" src="/sauna/mascot.svg" alt="양머리">',
]
const stampLabels = ['벚꽃', '편지', '네잎클로버', '달', '귤', '양머리']
const draftKey = 'xauna.draft'
function saved(name) {
  try {
    return JSON.parse(localStorage.getItem(name) || 'null')
  } catch {
    return null
  }
}
export function createLetters({ show, panel, send, solo, celebrate }) {
  const $ = (q) => panel.querySelector(q)
  const stored = localStorage.getItem('xauna.owner')
  const key = /^[0-9a-f]{32}$/.test(stored)
    ? stored
    : Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) =>
        n.toString(16).padStart(2, '0'),
      ).join('')
  if (stored !== key) localStorage.setItem('xauna.owner', key)
  const storedIDs = saved('xauna.hidden')
  const hidden = new Set(Array.isArray(storedIDs) ? storedIDs : [])
  const transport = postcardRequests(send, key)
  const { request } = transport
  let filter = 'all'
  let refreshTimer
  function cancelRefresh() {
    clearTimeout(refreshTimer)
    refreshTimer = undefined
  }
  function disconnect() {
    cancelRefresh()
    transport.disconnect()
  }
  function receive(p) {
    if (p.type === 'postcard') return transport.receive(p)
    if (p.type !== 'refreshCards' || refreshTimer || !panel.open) return
    const list = $('#inbox')
    if (!list) return
    refreshTimer = setTimeout(() => {
      refreshTimer = undefined
      if (!panel.open || list !== $('#inbox')) return
      // Do not replace earlier pages or interrupt an in-flight read.
      if (list.dataset.older || list.getAttribute('aria-busy') === 'true' || panel.scrollTop > 0) {
        $('#refreshInbox').hidden = false
      } else load()
    }, 300)
  }
  function options(values) {
    return values.map((t, i) => '<option value="' + i + '">' + t + '</option>').join('')
  }
  function paper(card) {
    $('.stamp').innerHTML = stamps[card.sticker]
    $('.subject').textContent = topics[card.topic] + '  ·  ' + moods[card.mood]
    $('.note').textContent = card.message
    $('.date').textContent =
      new Date(card.created || Date.now()).toLocaleDateString('ko-KR') +
      '   /   ' +
      (card.mine ? '내 엽서' : '익명')
  }
  const stationery =
    '<article class="paper"><span class="stamp"></span><strong class="subject"></strong><div class="note"></div><small class="date"></small></article>'
  function read() {
    show(
      '익명 엽서',
      '<div class="mailbar"><select aria-label="주제"><option value="all">전체 엽서</option><option value="mine">내 엽서</option>' +
        options(topics) +
        '</select><button id="compose">엽서 쓰기</button></div><button id="refreshInbox" hidden>새 소식이 있어요 · 목록 갱신</button><div id="inbox"></div>',
    )
    $('select').value = filter
    $('select').onchange = (e) => {
      filter = e.target.value
      load()
    }
    $('#compose').onclick = write
    $('#refreshInbox').onclick = () => load()
    load()
  }
  let generation = 0
  async function load(before) {
    const list = $('#inbox'),
      current = ++generation
    cancelRefresh()
    if (before == null) {
      list.replaceChildren()
      delete list.dataset.older
      $('#refreshInbox').hidden = true
    } else list.dataset.older = 'true'
    list.setAttribute('aria-busy', 'true')
    const more = document.createElement('button')
    more.textContent = '불러오는 중…'
    more.disabled = true
    list.append(more)
    const { rows, error } = await request('list', { before, filter })
    if (!panel.open || list !== $('#inbox') || current !== generation) return
    list.setAttribute('aria-busy', 'false')
    more.remove()
    if (error) {
      more.textContent = error + ' · 다시 불러오기'
      more.disabled = false
      more.onclick = () => {
        more.remove()
        load(before)
      }
      list.append(more)
      return
    }
    for (const c of rows) {
      if (hidden.has(c.id)) continue
      const b = document.createElement('button')
      b.innerHTML = '<span></span><div><small></small><div></div></div>'
      b.firstChild.innerHTML = stamps[c.sticker]
      b.querySelector('small').textContent =
        topics[c.topic] + ' · ' + moods[c.mood] + (c.mine ? ' · 내 엽서' : '')
      b.lastChild.lastChild.textContent = c.message
      b.onclick = () => detail(c)
      list.append(b)
    }
    if (rows.length === 20) {
      more.disabled = false
      more.textContent = '이전 엽서 더 보기'
      more.onclick = () => {
        more.remove()
        load(rows.at(-1).id)
      }
      list.append(more)
    } else if (!list.children.length)
      list.innerHTML = '<p>아직 엽서가 없어요.<br>오늘 마음에 남은 장면을 한 줄 적어볼까요?</p>'
  }
  function detail(c) {
    show(
      '도착한 엽서',
      stationery +
        '<div class="mailbar"><button id="back">목록</button><button id="hide">숨기기</button><button id="manage">' +
        (c.mine ? '삭제' : '신고') +
        '</button></div><p role="status"></p><button id="cheer" class="primary">응원 등불 띄우기</button>',
    )
    paper(c)
    $('#back').onclick = read
    $('#cheer').onclick = () => {
      panel.close()
      celebrate()
    }
    $('#hide').onclick = () => {
      hidden.add(c.id)
      localStorage.setItem('xauna.hidden', JSON.stringify([...hidden]))
      read()
    }
    $('#manage').disabled = solo()
    $('#manage').onclick = async (e) => {
      const b = e.currentTarget
      if (!b.dataset.confirm) {
        b.dataset.confirm = 'yes'
        b.textContent = c.mine ? '삭제 확정' : '신고 확정'
        return
      }
      b.disabled = true
      const r = await request(c.mine ? 'delete' : 'report', { id: c.id })
      if (!panel.open || !b.isConnected) return
      if (r.error) {
        b.disabled = false
        $('[role=status]').textContent = r.error
        return
      }
      if (r.reported) $('#hide').click()
      else read()
    }
  }
  function draft() {
    const d = saved(draftKey)
    if (
      typeof d?.message === 'string' &&
      Number.isInteger(d.topic) &&
      topics[d.topic] &&
      Number.isInteger(d.mood) &&
      moods[d.mood] &&
      Number.isInteger(d.sticker) &&
      stamps[d.sticker]
    )
      return d
    return { topic: 0, mood: 0, sticker: 0, message: '' }
  }
  function write() {
    const d = draft()
    show(
      '엽서 쓰기',
      '<div class="mailbar"><select aria-label="주제">' +
        options(topics) +
        '</select><select aria-label="마음">' +
        options(moods) +
        '</select></div><div class="paper"><div class="stamps">' +
        stamps
          .map((s, i) => '<button aria-label="' + stampLabels[i] + ' 우표">' + s + '</button>')
          .join('') +
        '</div><textarea maxlength="280" aria-label="엽서 내용" placeholder="오늘 어떤 일이 있었나요?"></textarea><small></small></div><p>초안은 이 브라우저에만 자동 저장돼요.</p><div class="row"><button id="discard">비우기</button><button id="preview">미리보기</button></div>',
    )
    const text = $('textarea'),
      [topic, mood] = panel.querySelectorAll('select')
    topic.value = d.topic
    mood.value = d.mood
    text.value = d.message
    const stampButtons = panel.querySelectorAll('.stamps button')
    const count = $('.paper small')
    const previewButton = $('#preview')
    function updateText() {
      count.textContent = d.message.length + ' / 280'
      previewButton.disabled = !d.message.trim()
    }
    function save() {
      localStorage.setItem(draftKey, JSON.stringify(d))
    }
    stampButtons.forEach((button, i) => {
      button.setAttribute('aria-pressed', i === d.sticker)
      button.onclick = () => {
        if (d.sticker === i) return
        stampButtons[d.sticker].setAttribute('aria-pressed', 'false')
        d.sticker = i
        button.setAttribute('aria-pressed', 'true')
        save()
      }
    })
    text.oninput = () => {
      d.message = text.value
      updateText()
      save()
    }
    topic.onchange = mood.onchange = () => {
      d.topic = +topic.value
      d.mood = +mood.value
      save()
    }
    updateText()
    $('#preview').onclick = () => preview(d)
    $('#discard').onclick = () => {
      localStorage.removeItem(draftKey)
      write()
    }
  }
  function preview(d) {
    show(
      '엽서 미리보기',
      stationery +
        '<p role="status">' +
        (solo()
          ? '공개하려면 지도에서 함께 쉬기로 바꿔 주세요.'
          : '이름과 연락처는 지워 주세요. 누구나 읽을 수 있어요. 이 브라우저의 내 엽서에서 삭제할 수 있어요.') +
        '</p><div class="row"><button id="edit">수정</button><button id="publish">30일간 익명 게시</button></div>',
    )
    paper(d)
    $('#edit').onclick = write
    $('#publish').disabled = solo()
    $('#publish').onclick = async (e) => {
      const b = e.currentTarget
      b.disabled = true
      $('[role=status]').textContent = '엽서를 보내고 있어요. 잠시만 기다려 주세요.'
      const result = await request('publish', {
        topic: d.topic,
        mood: d.mood,
        sticker: d.sticker,
        message: d.message,
      })
      if (result.changed && localStorage.getItem(draftKey) === JSON.stringify(d))
        localStorage.removeItem(draftKey)
      if (!panel.open || !b.isConnected) return
      if (result.error) {
        b.disabled = false
        $('[role=status]').textContent = result.error
        return
      }
      panel.close()
      celebrate('엽서를 익명으로 올렸어요')
    }
  }
  return {
    read,
    write,
    outbox() {
      const d = draft()
      if (d.message.trim()) preview(d)
      else write()
    },
    receive,
    disconnect,
  }
}
