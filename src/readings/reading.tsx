import { createRoot } from 'react-dom/client'
import { useLayoutEffect, useRef, type ReactNode } from 'react'
import './reading.css'

export type Birthday = { year: number; month: number; date: number }
export type ReadingTools = {
  back: () => void
  visitBirthday: () => { date: string; time: string } | undefined
  readDate: (input: string) => Birthday | undefined
  birthClock: (date: Birthday, time: string, region: string) => { kst: number }
}

export function attach(node: HTMLElement, content: ReactNode) {
  const root = createRoot(node)
  root.render(content)
  return () => root.unmount()
}

export function Sheet({ title, back, children }: { title: string; back: () => void; children: ReactNode }) {
  const heading = useRef<HTMLHeadingElement>(null)
  useLayoutEffect(() => {
    heading.current?.closest('dialog')?.scrollTo(0, 0)
    heading.current?.focus({ preventScroll: true })
  }, [title])
  return <>
    <h3 ref={heading} tabIndex={-1}>{title}</h3>
    {children}
    <small>재미로 읽는 풀이예요. 결과는 따로 저장하지 않아요.</small>
    <button className="return" onClick={back}>손목키로 돌아가기</button>
  </>
}
