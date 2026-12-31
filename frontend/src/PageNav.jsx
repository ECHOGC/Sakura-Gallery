import { useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { IconButton } from './ui.jsx'

export function usePage(total, size, afterMove) {
  const [number, setNumber] = useState(1)
  const pages = Math.max(1, Math.ceil(total / size))
  const current = Math.min(number, pages)
  function move(page) {
    if (!Number.isInteger(page) || page < 1 || page > pages) return
    setNumber(page)
    afterMove?.()
  }
  const start = (current - 1) * size
  return { current, pages, start, end: Math.min(total, start + size), move }
}

export default function PageNav({ page, label }) {
  const { pages, current, move } = page
  if (pages <= 1) return null
  return <nav className="page-nav" aria-label={label + '翻页'}>
    <IconButton icon={ChevronLeft} label="上一页" disabled={current === 1} onClick={() => move(current - 1)}/>
    <form onSubmit={e => {
      e.preventDefault()
      move(e.currentTarget.elements.page.valueAsNumber)
    }}>
      <input key={current} name="page" aria-label="页码" title="输入页码，按 Enter 跳转"
        type="number" min={1} max={pages} inputMode="numeric" required defaultValue={current}
        onBlur={e => { e.currentTarget.value = String(current) }}/>
      <span>/ {pages}</span>
    </form>
    <IconButton icon={ChevronRight} label="下一页" disabled={current === pages} onClick={() => move(current + 1)}/>
  </nav>
}
