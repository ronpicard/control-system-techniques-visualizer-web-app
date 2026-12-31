import { useEffect, useRef, useState } from 'react'
import { LESSONS } from '../content/lessons.jsx'
import { MODE } from '../sim/modes.js'
import { Icon } from './icons.jsx'

export function Lessons({ onTry }) {
  const [at, setAt] = useState(0)
  const list = useRef(null)
  const page = useRef(null)
  const l = LESSONS[at]
  useEffect(() => {
    page.current?.scrollTo?.({ top: 0 })
    const el = list.current?.children[at]
    const box = list.current
    if (el && box?.scrollTo) box.scrollTo({ left: el.offsetLeft - 60, top: el.offsetTop - box.clientHeight / 2, behavior: 'smooth' })
  }, [at])
  const keys = (e) => {
    const d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key]
    if (!d) return
    e.preventDefault()
    e.stopPropagation()
    const n = (at + d + LESSONS.length) % LESSONS.length
    setAt(n)
    list.current.children[n].focus()
  }
  return (
    <main className="lessons" id="panel-learn" role="tabpanel" aria-labelledby="btn-learn">
      <div className="lesson-list" role="tablist" aria-label="Lessons" ref={list} onKeyDown={keys}>
        {LESSONS.map((x, i) => (
          <button key={x.title} type="button" role="tab" id={`lesson-${i + 1}`} aria-selected={i === at} aria-controls="lesson-page" tabIndex={i === at ? 0 : -1} onClick={() => setAt(i)}>
            <i>{i + 1}</i><span className="long">{x.title}</span><span className="short">{x.tab}</span>
          </button>
        ))}
      </div>
      <article className="lesson" id="lesson-page" role="tabpanel" aria-labelledby={`lesson-${at + 1}`} ref={page} tabIndex={-1}>
        <div className="lesson-inner" key={at}>
          <h2><i>{at + 1}</i>{l.title}</h2>
          <p className="lead">{l.lead}</p>
          {l.body}
          <div className="row lesson-foot">
            <button type="button" className="primary" onClick={() => onTry(l.try)}>Try it live: {MODE[l.try].short}</button>
            {at > 0 && <button type="button" onClick={() => setAt(at - 1)}><Icon name="left" size={16} /> Back</button>}
            {at < LESSONS.length - 1 && <button type="button" onClick={() => setAt(at + 1)}>Next: {LESSONS[at + 1].tab} <Icon name="right" size={16} /></button>}
          </div>
        </div>
      </article>
    </main>
  )
}
