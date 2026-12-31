import { resetVisitChart, visitReading } from './fortune.js'
import { rooms } from './catalog.js'
import { welcome } from './intro.js'
import { openMatch } from './match.js'

const asset = '/sauna/desk/'

export function wrist(number) {
  return `<span class="wrist"><img alt="" src="${asset}band.svg"><img alt="" src="${asset}face.svg"><b>${number}</b></span>`
}

export async function checkIn(renderer, load) {
  const { counter } = await import('./counter.js')
  const number = String(1 + (crypto.getRandomValues(new Uint32Array(1))[0] % 999)).padStart(3, '0')
  const stage = counter(renderer, number)
  const desk = document.createElement('main')
  desk.id = 'reception'
  const hud = document.querySelector('#hud')
  hud.hidden = true
  document.body.append(desk)
  document.getElementById('load').hidden = true
  const { room, result } = await welcome(desk, { ...stage, number }, load)
  stage.close()
  desk.remove()
  hud.hidden = false
  return { number, room, result }
}

export function visitPanel(panel, number, show, room, checkout = false) {
  const name = rooms[room][0]
  show(
    '손목키',
    `<div id="visitPanel"><section class="keyTicket">
    <header><span role="img" aria-label="X-AUNA"></span>${name} 찜질방</header>
    <h2>${checkout ? '찜질방을 나갈까요?' : Number(number) + '번 손목키'}</h2>
    ${wrist(number)}
    ${
      checkout
        ? '<p>다음 입장 때 다시 사주를 봐요. 등록한 마음은 그대로 남아요.</p><button class="keyAction">퇴장하고 처음으로</button><button class="keyLink">계속 쉬기</button>'
        : '<button id="fortuneEntry">내 사주 다시 보기</button><button id="matchEntry">마음 보관함 · ' +
          name +
          '</button><button class="keyLink">퇴장하기</button>'
    }
  </section></div>`,
  )
  const ticket = panel.querySelector('#visitPanel')
  if (checkout) {
    ticket.querySelector('.keyLink').onclick = () => panel.close()
    ticket.querySelector('.keyAction').onclick = () => {
      resetVisitChart()
      history.replaceState(null, '', '/')
      location.reload()
    }
  } else {
    ticket.querySelector('#fortuneEntry').onclick = () => visitReading(panel, show, room)
    ticket.querySelector('#matchEntry').onclick = () => openMatch(panel, room)
    ticket.querySelector('.keyLink').onclick = () => visitPanel(panel, number, show, room, true)
  }
}
