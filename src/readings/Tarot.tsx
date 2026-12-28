import { useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight, ZoomIn } from 'lucide-react'
import { attach, Sheet, type ReadingTools } from './reading'
import { questions, shuffle } from './deck'
import { illustrations } from './tarot-art'
import './tarot.css'

type Card = ReturnType<typeof shuffle>[number]
const direction = (card: Card) => card.reversed ? '역방향' : '정방향'

function CardBack() {
  return <span className="tarotBack" aria-hidden="true"><img src="/sauna/mascot.svg" alt="" /></span>
}

function CardFace({ card, expanded }: { card: Card; expanded: boolean }) {
  const [failed, setFailed] = useState(false)
  // Retry a failed print when its viewer changes, never in a loop.
  useEffect(() => { setFailed(false) }, [expanded])
  if (failed) return <span className="tarotFallback">{card.name}<small>그림을 불러오지 못했어요.</small></span>
  return <img className="tarotPrint" src={illustrations[card.index].url}
    alt={card.name + ' · ' + direction(card)} data-reversed={card.reversed}
    onError={() => setFailed(true)} />
}

function Spread({ cards, question, back, restart }: {
  cards: Card[]
  question: typeof questions[number]
  back: () => void
  restart: () => void
}) {
  const [zoom, setZoom] = useState<number | null>(null)
  const focused = zoom === null ? undefined : cards[zoom]
  const title = focused ? focused.name + ' · ' + direction(focused) : question.title + ' · 마음에 남은 세 장'
  return <Sheet title={title} back={back}>
    {/* Keep the same three images mounted, including when browsing with caching disabled. */}
    <div className={zoom === null ? 'tarotSpread' : 'tarotGallery'}>
      {zoom !== null && <button aria-label="이전 카드" onClick={() => setZoom((zoom + cards.length - 1) % cards.length)}><ChevronLeft /></button>}
      {cards.map((card, i) => <button key={card.index} className="tarotCard"
        hidden={zoom !== null && zoom !== i}
        onClick={() => setZoom(zoom === null ? i : null)}
        aria-label={card.name + (zoom === null ? ' 그림 크게 보기' : ' 그림 축소')}>
        <CardFace card={card} expanded={zoom === i} />
      </button>)}
      {zoom !== null && <button aria-label="다음 카드" onClick={() => setZoom((zoom + 1) % cards.length)}><ChevronRight /></button>}
    </div>
    {zoom !== null && focused ? <>
      <small>{zoom + 1} / {cards.length} · {question.places[zoom]}</small>
      <p>{illustrations[focused.index].caption}</p>
      <section><strong>{focused.name}의 한마디</strong><p>{focused.reading}</p></section>
      <button className="go" onClick={() => setZoom(null)}>세 장 함께 보기</button>
    </> : <>
      <small className="tarotHint"><ZoomIn size={15} /> 카드를 누르면 그림과 상징을 크게 볼 수 있어요.</small>
      <div className="tarotNotes">{cards.map((card, i) =>
        <section key={card.index}>
          <small>{i + 1}. {question.places[i]}</small>
          <strong>{card.name} · {direction(card)}</strong>
          <p>{card.reading}</p>
        </section>)}</div>
      <p>{question.action}</p>
      <button className="go" onClick={restart}>새로 섞고 질문 고르기</button>
    </>}
  </Sheet>
}

function Tarot({ back }: Pick<ReadingTools, 'back'>) {
  const [question, setQuestion] = useState<typeof questions[number]>()
  const [deck, setDeck] = useState<Card[]>([])
  const [picked, setPicked] = useState<number[]>([])
  const [revealed, reveal] = useState(false)
  function start(topic?: typeof questions[number]) {
    setDeck(topic ? shuffle() : [])
    setPicked([])
    reveal(false)
    setQuestion(topic)
  }
  if (!question) return <Sheet title="어떤 마음으로 왔어요?" back={back}>
    <div className="tarotFan"><CardBack /><CardBack /><CardBack /></div>
    <p>마음에 걸리는 질문을 하나 떠올려 봐요. 양머리가 카드 스물두 장을 잘 섞어 둘게요.</p>
    {questions.map(topic => <button key={topic.title} className="topic" onClick={() => start(topic)}>
      <strong>{topic.title}</strong>{topic.prompt}
    </button>)}
  </Sheet>
  if (revealed) return <Spread cards={picked.map(index => deck[index])} question={question}
    back={back} restart={() => start()} />
  return <Sheet title={question.title + ' · 세 장을 골라요'} back={back}>
    <p aria-live="polite">{picked.length === 3 ? '세 장을 골랐어요. 다시 누르면 선택을 풀 수 있어요.' :
      (picked.length + 1) + '번째 카드 · ' + question.places[picked.length]}</p>
    <div className="tarotDeck">{deck.map((_, i) => {
      const rank = picked.indexOf(i)
      return <button key={i} aria-pressed={rank !== -1} aria-label={(i + 1) + '번 카드' + (rank < 0 ? '' : ' · ' + (rank + 1) + '번째 선택')}
        disabled={rank === -1 && picked.length === 3}
        onClick={() => setPicked(rank < 0 ? [...picked, i] : picked.filter(index => index !== i))}>
        <CardBack />
        {rank >= 0 && <b>{rank + 1}</b>}
      </button>
    })}</div>
    <button className="go" disabled={picked.length !== 3} onClick={() => reveal(true)}>카드 펼치기 · {picked.length}/3</button>
    <button onClick={() => start()}>질문 다시 고르기</button>
  </Sheet>
}

export function mount(node: HTMLElement, { back }: ReadingTools) {
  return attach(node, <Tarot back={back} />)
}
