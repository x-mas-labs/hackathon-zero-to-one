import { useState } from 'react'
import {
  Backpack, WandSparkles, BookOpen, Flower2, Castle, KeyRound, Heart, Compass, PawPrint, Lamp,
  Orbit, Scale, Hourglass, Leaf, Droplets, Link, Zap, Star, Moon, Sun, Bell, Globe2,
} from 'lucide-react'
import { attach, Sheet, type ReadingTools } from './reading'
import { questions, shuffle } from './deck'

const symbols = [Backpack, WandSparkles, BookOpen, Flower2, Castle, KeyRound, Heart, Compass, PawPrint, Lamp,
  Orbit, Scale, Hourglass, Leaf, Droplets, Link, Zap, Star, Moon, Sun, Bell, Globe2]

function Tarot({ back }: Pick<ReadingTools, 'back'>) {
  const [question, setQuestion] = useState<typeof questions[number]>()
  const [deck, setDeck] = useState<ReturnType<typeof shuffle>>([])
  const [picked, setPicked] = useState<number[]>([])
  const [revealed, reveal] = useState(false)
  function start(topic?: typeof questions[number]) {
    setDeck(topic ? shuffle() : [])
    setPicked([])
    reveal(false)
    setQuestion(topic)
  }
  if (!question) return <Sheet title="어떤 마음으로 왔어요?" back={back}>
    <div className="fan" aria-hidden="true">{[Moon, Heart, Star].map((Icon, i) =>
      <span key={i}><Icon size={25} /></span>)}</div>
    <p>마음에 걸리는 질문을 하나 떠올려 봐요. 양머리가 카드 스물두 장을 잘 섞어 둘게요.</p>
    {questions.map(topic => <button key={topic.title} className="topic" onClick={() => start(topic)}>
      <strong>{topic.title}</strong>{topic.prompt}
    </button>)}
  </Sheet>
  if (!revealed) return <Sheet title={question.title + ' · 세 장을 골라요'} back={back}>
    <p aria-live="polite">{picked.length === 3 ? '세 장을 골랐어요. 다시 누르면 선택을 풀 수 있어요.' :
      (picked.length + 1) + '번째 카드 · ' + question.places[picked.length]}</p>
    <div className="tarotDeck">{deck.map((_, i) => {
      const rank = picked.indexOf(i)
      return <button key={i} aria-pressed={rank !== -1} aria-label={(i + 1) + '번 카드' + (rank < 0 ? '' : ' · ' + (rank + 1) + '번째 선택')}
        disabled={rank === -1 && picked.length === 3}
        onClick={() => setPicked(rank < 0 ? [...picked, i] : picked.filter(index => index !== i))}>
        {rank < 0 ? <img src="/sauna/mascot.svg" alt="" /> : rank + 1}
      </button>
    })}</div>
    <button className="go" disabled={picked.length !== 3} onClick={() => reveal(true)}>카드 펼치기 · {picked.length}/3</button>
    <button onClick={() => start()}>질문 다시 고르기</button>
  </Sheet>
  return <Sheet title={question.title + ' · 마음에 남은 세 장'} back={back}>
    {picked.map((index, rank) => {
      const card = deck[index]
      const Icon = symbols[card.index]
      return <section className="turned" key={index}>
        <div className="face" aria-hidden="true"><b>{card.index}</b>
          <Icon size={27} style={{ transform: card.reversed ? 'rotate(180deg)' : undefined }} /><span>✧</span>
        </div>
        <div><small>{rank + 1}. {question.places[rank]}</small>
          <strong>{card.name} · {card.reversed ? '역방향' : '정방향'}</strong>
          <p>{card.reading}</p>
        </div>
      </section>
    })}
    <p>{question.action}</p>
    <button className="go" onClick={() => start()}>새로 섞고 질문 고르기</button>
  </Sheet>
}

export function mount(node: HTMLElement, { back }: ReadingTools) {
  return attach(node, <Tarot back={back} />)
}
