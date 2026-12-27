import { clearVisitReadings } from './reading-storage.js'
import { openStoryBoard, requestStories } from './stories.js'
import { sessionStore } from './safe-storage.js'
import { readDate } from './saju.js'
import { birthClock } from './birth-clock.js'
import { visitBirthday, resetVisitChart, wristService } from './fortune.js'
import { rooms } from './catalog.js'
import { welcome, visitorName } from './intro.js'
import { openMatch } from './match.js'

const keyName = 'xauna.visit.key'
const noteName = 'xauna.visit.note'
const asset = '/sauna/desk/'

export function wrist(number) {
  return `<span class="wrist"><img alt="" src="${asset}band.svg"><img alt="" src="${asset}face.svg"><b>${number}</b></span>`
}

function ticket(label, content) {
  return `<section class="keyTicket"><header><span role="img" aria-label="X-AUNA"></span>${label}</header>${content}</section>`
}

// A number identifies the visit visually. It is never a credential or a lookup key.
export async function checkIn(renderer, onInteractive, fontsReady) {
  const current = sessionStore.getItem(keyName)
  if (/^[0-9]{3}$/.test(current)) return current
  clearVisitReadings()
  resetVisitChart()
  const painted = new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  const scenery = Promise.all([import('./counter.js'), fontsReady, painted])
  const number = String(1 + (crypto.getRandomValues(new Uint32Array(1))[0] % 999)).padStart(3, '0')
  let stage, issued = false, taken = false
  const desk = document.createElement('main')
  desk.id = 'reception'
  const hud = document.querySelector('#hud')
  hud.hidden = true
  document.body.append(desk)
  const load = document.getElementById('load')
  load.classList.add('greeting')
  const room = rooms.find(([, hz]) => '#' + hz === location.hash)
  const greeted = welcome(desk, {
    number,
    place: room && room[0] + ' 싸우나',
    issue() {
      issued = true
      stage?.issue()
    },
    take() {
      taken = true
      stage?.take()
    },
  })
  try {
    // Paint the interactive dialogue over the loading artwork first. If the
    // visitor immediately skips, never create a late counter behind the lobby.
    onInteractive?.()
    const closed = await Promise.race([greeted.then(() => true), scenery.then(() => false)])
    if (!closed) {
      const [{ counter }] = await scenery
      stage = counter(renderer, number)
      load.hidden = true
      if (issued) stage.issue()
      if (taken) stage.take()
      await greeted
    }
    sessionStore.setItem(keyName, number)
  } finally {
    stage?.close()
    load.classList.remove('greeting')
    desk.remove()
    hud.hidden = false
  }
  return number
}

function noteEditor(container, number, done, submitLabel) {
  container.innerHTML = ticket(
    number + '번 손목키',
    `
    <h2>내 메모</h2>
    <p>이 탭에서만 볼 수 있어요. 키를 반납하거나 탭을 닫으면 메모가 사라져요.</p>
    <form><textarea maxlength="280" aria-label="나만의 메모" placeholder="잠시 내려놓고 싶은 마음이 있나요?"></textarea>
    <button class="keyAction">${submitLabel}</button>
    <button type="button" class="keyLink">저장하지 않고 돌아가기</button></form>`,
  )
  const field = container.querySelector('textarea')
  field.value = sessionStore.getItem(noteName) || ''
  container.querySelector('form').onsubmit = (e) => {
    e.preventDefault()
    if (field.value.trim()) sessionStore.setItem(noteName, field.value.trim())
    else sessionStore.removeItem(noteName)
    done()
  }
  container.querySelector('.keyLink').onclick = done
  field.focus({ preventScroll: true })
}

function dailyList(target, back) {
  target.innerHTML = ticket(
    '하루 한 줄',
    '<h2>다녀간 사람들이 남긴 말</h2><p>손목키를 반납할 때 한 줄을 남길 수 있어요.</p><div id="dailyList"></div><p role="status"></p><button class="keyLink">손목키로 돌아가기</button>',
  )
  target.querySelector('.keyLink').onclick = back
  const list = target.querySelector('#dailyList'),
    status = target.querySelector('[role=status]')
  async function load(payload) {
    status.textContent = '불러오는 중이에요.'
    list.inert = true
    try {
      const rows = await requestStories('daily', payload)
      if (!list.isConnected) return
      list.replaceChildren()
      status.textContent =
        payload?.action === 'report'
          ? '신고를 접수했어요.'
          : rows.length
            ? ''
            : '아직 남겨진 한 줄이 없어요.'
      for (const row of rows) {
        const item = document.createElement('article'),
          button = document.createElement('button'),
          body = document.createElement('div')
        item.textContent = row.author + '번 키' + (row.mine ? ' · 나' : '')
        button.textContent = row.mine ? '삭제' : '신고'
        button.onclick = () => {
          if (
            confirm(row.mine ? '이 한 줄을 삭제할까요?' : '이 한 줄을 운영팀에 신고하고 숨길까요?')
          )
            load({ action: row.mine ? 'remove' : 'report', id: row.id })
        }
        body.textContent = row.body
        item.append(button, body)
        list.append(item)
      }
    } catch {
      status.textContent = '불러오지 못했어요. 잠시 후 다시 시도해 주세요.'
    } finally {
      list.inert = false
    }
  }
  load()
}
const extraReadings = new Map()
export function registerWristReading(title, load) {
  extraReadings.set(title, load)
}

async function openExtraReading(panel, show, number, title, load) {
  show(title, '<div id="wristReading" role="region" aria-label="풀이"><p role="status">준비하고 있어요…</p></div>')
  const root = panel.querySelector('#wristReading')
  const events = new AbortController()
  let unmount
  function dispose() {
    events.abort()
    unmount?.()
    root.replaceChildren()
  }
  function close() {
    if (root.isConnected && panel.open) panel.close()
    dispose()
  }
  function back() {
    if (!root.isConnected || !panel.open) return
    dispose()
    visitPanel(panel, number, show)
  }
  const options = { signal: events.signal }
  panel.addEventListener('close', dispose, options)
  window.addEventListener('xauna-shelf-closed', close, options)
  window.addEventListener('xauna-user-left', close, options)
  try {
    const { mount } = await load()
    if (events.signal.aborted || !root.isConnected || !panel.open) return
    unmount = mount(root, { back, visitBirthday, readDate, birthClock })
  } catch {
    if (events.signal.aborted || !root.isConnected || !panel.open) return
    root.textContent = '풀이를 열지 못했어요. 연결을 확인해 주세요.'
    const button = document.createElement('button')
    button.textContent = '손목키로 돌아가기'
    button.onclick = back
    root.append(button)
  }
}

export function visitPanel(panel, number, show, returning = false) {
  show('손목키', '<div id="visitPanel"></div>')
  const target = panel.querySelector('#visitPanel')
  function display(checkout) {
    target.innerHTML = ticket(
      checkout ? '퇴장 카운터' : '손목키 · 나의 싸우나',
      `
      <h2>${checkout ? '오늘은 조금 가벼워졌나요?' : Number(number) + '번 사물함'}</h2>
      ${wrist(number)}
      <p>${checkout ? '반납하면 이 키와 메모는 사라져요. 모아 둔 온기와 구매한 장식은 그대로 남아요.' : '오행과 연애운, 지난 풀이와 인연 찾기는 무료예요.'}</p>
      ${checkout ? '<label for="dailyLine">하루 한 줄 · 선택</label><input id="dailyLine" maxlength="80" placeholder="오늘도 여기까지 오느라 수고했어요."><small>적으면 키 번호와 함께 24시간 공개돼요. 실명과 연락처는 빼 주세요.</small><div role="status"></div>' : '<button id="fortuneEntry">나의 사주 · 지난 풀이</button><button id="futureEntry">미래의 X · 오행으로 인연 찾기</button><button id="dailyEntry">다녀간 사람들의 하루 한 줄</button>'}
      <button class="keyAction">${checkout ? '키 반납하고 나가기' : '내 메모 열기'}</button>
      ${checkout ? '' : '<button id="matchEntry">마음 보관함 · 재회와 썸</button><button id="exchangeEntry">익명 한 줄 고민 · 답변</button>'}
      <button class="keyLink">${checkout ? '더 쉬기' : '손목키 반납하기'}</button>`,
    )
    if (!checkout)
      target.querySelector('#dailyEntry').onclick = () => dailyList(target, () => display(false))
    if (!checkout) {
      for (const [title, load] of extraReadings) {
        const button = document.createElement('button')
        button.textContent = title
        button.onclick = () => openExtraReading(panel, show, number, title, load)
        target.querySelector('#futureEntry').before(button)
      }
      for (const id of ['fortuneEntry', 'futureEntry'])
        target.querySelector('#' + id).onclick = () =>
          wristService(panel, show, visitorName() || '손님', id === 'futureEntry')
    }
    if (!checkout) target.querySelector('#matchEntry').onclick = () => openMatch(panel, show)
    if (!checkout)
      target.querySelector('#exchangeEntry').onclick = () => {
        show('한 줄 고민', '<div id="boardRoot">한 줄 고민을 불러오는 중…</div>')
        openStoryBoard({ exchange: true })
      }
    target.querySelector('.keyAction').onclick = async () => {
      if (checkout) {
        const input = target.querySelector('#dailyLine')
        if (input.value.trim()) {
          const status = target.querySelector('[role=status]')
          target.inert = true
          status.textContent = '한 줄을 남기고 있어요.'
          try {
            await requestStories('daily', {
              action: 'write',
              category: '하루 한 줄',
              body: input.value.trim(),
              keyNumber: number,
            })
            // A closed or replaced panel no longer owns this visit.
            if (!panel.open || !input.isConnected) return
          } catch (error) {
            target.inert = false
            status.textContent =
              (error.message || '저장하지 못했어요.') + ' 문구를 지우면 바로 나갈 수 있어요.'
            return
          }
        }
        sessionStore.removeItem(noteName)
        clearVisitReadings()
        sessionStore.removeItem(keyName)
        // Reload even on a room hash; changing only the fragment would keep the visit alive.
        history.replaceState(null, '', '/')
        location.reload()
      } else noteEditor(target, number, () => panel.close(), '저장하고 돌아가기')
    }
    target.querySelector('.keyLink').onclick = () => (checkout ? panel.close() : display(true))
  }
  display(returning)
}
