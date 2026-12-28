import { useState } from 'react'
import { Moon, Sun, Venus } from 'lucide-react'
import { attach, Sheet, type ReadingTools } from './reading'
import { chart, moment } from './sky'

const signs = [
  ['양자리', '마음을 곧장 말할 수 있을 때', '먼저 만나자고 말을 걸어요.', '가장 하고 싶은 일을 먼저 제안해 봐요.'],
  ['황소자리', '익숙한 자리에 나란히 앉을 때', '좋아하는 간식을 기억해 뒀다가 챙겨요.', '둘만의 작은 주말 습관을 만들어 봐요.'],
  ['쌍둥이자리', '시시한 농담도 잘 통할 때', '하루 중 웃겼던 장면을 들려줘요.', '오늘 새롭게 알게 된 걸 하나씩 나눠 봐요.'],
  ['게자리', '별일 없는 날에도 안부를 물어 줄 때', '지친 날에 조용히 곁을 내줘요.', '위로받고 싶은 방식을 말로 알려 줘요.'],
  ['사자자리', '내가 한 일을 알아봐 줄 때', '잘한 일을 사람들 앞에서도 칭찬해요.', '고마웠던 한 장면을 구체적으로 말해 봐요.'],
  ['처녀자리', '작은 약속도 지켜질 때', '상대의 번거로운 일을 하나 덜어 줘요.', '도와주기 전에 무엇이 필요한지 물어봐요.'],
  ['천칭자리', '내 의견도 같은 무게로 다뤄질 때', '둘이 함께 좋아할 만한 장소를 찾아요.', '양보하기 전에 내 취향도 하나 꺼내 봐요.'],
  ['전갈자리', '서두르지 않고 속얘기를 들어 줄 때', '둘만 아는 사소한 기억을 소중히 여겨요.', '짐작한 마음을 질문 하나로 확인해 봐요.'],
  ['사수자리', '혼자만의 시간도 응원받을 때', '새로운 경험에 같이 가자고 초대해요.', '늘 걷던 길에서 한 골목만 벗어나 봐요.'],
  ['염소자리', '다음 약속이 분명할 때', '바쁜 날에도 함께할 시간을 비워 둬요.', '계획 없이 쉴 시간도 함께 잡아 봐요.'],
  ['물병자리', '엉뚱한 생각도 편하게 꺼낼 때', '상대의 독특한 취향을 같이 탐험해요.', '혼자 즐기던 취미를 한 번 소개해 봐요.'],
  ['물고기자리', '말을 고를 때까지 기다려 줄 때', '느낌을 닮은 사진이나 글을 건네요.', '바라는 걸 한 문장으로 또렷하게 전해 봐요.'],
]
const stars = [
  '아슈비니', '바라니', '크리티카', '로히니', '므리가시라', '아르드라', '푸나르바수', '푸샤', '아슐레샤',
  '마가', '푸르바 팔구니', '웃타라 팔구니', '하스타', '치트라', '스와티', '비샤카', '아누라다', '제슈타',
  '물라', '푸르바 아샤다', '웃타라 아샤다', '슈라바나', '다니슈타', '샤타비샤', '푸르바 바드라파다', '웃타라 바드라파다', '레바티',
]

function Jyotish({ back, birthClock, readDate, visitBirthday }: ReadingTools) {
  const [saved] = useState(visitBirthday)
  const [date, setDate] = useState(saved?.date ?? '')
  const [time, setTime] = useState(saved?.time ?? '')
  const [error, setError] = useState('')
  const [result, setResult] = useState<ReturnType<typeof chart>>()
  if (!result) return <Sheet title="태어난 날의 달과 금성" back={back}>
    <p>달은 마음이 편해지는 순간을, 금성은 애정을 표현하는 방식을 들려줘요.</p>
    <form autoComplete="off" onSubmit={event => {
      event.preventDefault()
      const birth = readDate(date)
      if (!birth || (time && moment(birth, time, birthClock).getTime() > Date.now())) {
        setError('생년월일과 태어난 시간을 다시 확인해 주세요.')
        return
      }
      setError('')
      setResult(chart(birth, time, birthClock))
    }}>
      {saved && <small>이번 방문에 입력한 생일을 가져왔어요. 여기서 바꿔도 사주와 매칭에는 반영되지 않아요.</small>}
      <label>양력 생년월일<input inputMode="numeric" placeholder="예: 19980314" value={date} maxLength={12} onChange={e => setDate(e.target.value)} /></label>
      <label>태어난 시간 · 한국 시각<input type="time" value={time} onChange={e => setTime(e.target.value)} /></label>
      <small>시간을 모르면 비워 두세요. 한국에서 태어난 경우를 기준으로 계산해요.</small>
      {error && <p role="alert">{error}</p>}
      <button className="go">내 연애 별자리 보기</button>
    </form>
  </Sheet>
  const { moon, venus, sun, lunar } = result
  const names = (ids: number[]) => ids.map(i => signs[i][0]).join(' 또는 ')
  return <Sheet title="나의 연애 별자리" back={back}>
    <div className="starlight" aria-hidden="true"><span>✧</span><Moon size={36} /><span>✦</span></div>
    {[
      { Icon: Moon, label: '달 · 마음이 놓일 때', ids: moon, column: 1 },
      { Icon: Venus, label: '금성 · 좋아한다는 표현', ids: venus, column: 2 },
      { Icon: Sun, label: '태양 · 나를 위한 제안', ids: sun, column: 3 },
    ].map(({ Icon, label, ids, column }) =>
      <section key={label}><small><Icon size={15} /> {label}</small>
        <strong>{names(ids)}</strong>
        {ids.map(i => <p key={i}>{ids.length > 1 && signs[i][0] + ' · '}{signs[i][column]}{column === 1 && ' 마음이 풀려요.'}</p>)}
      </section>)}
    <p>{lunar ? '달의 나크샤트라 · ' + stars[lunar.star] + ' / ' + lunar.pada + '파다'
      : '출생 시간 미상 · 하루 동안 별자리가 바뀌면 두 해석을 함께 보여 줘요. 달의 세부 구간은 시간을 알 때만 표시해요.'}</p>
    <small>라히리 방식으로 근사한 인도 항성황도 기준이에요.{result.boundary && ' 구간 경계에 가까워 계산 방식에 따라 결과가 달라질 수 있어요.'}</small>
    <button className="go" onClick={() => setResult(undefined)}>생일과 시간 다시 입력</button>
  </Sheet>
}

export function mount(node: HTMLElement, tools: ReadingTools) {
  return attach(node, <Jyotish {...tools} />)
}
