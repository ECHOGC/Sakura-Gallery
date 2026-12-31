import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ArrowUp, CalendarDays } from 'lucide-react'
import { IconButton } from './ui.jsx'
import { groupDates, measureRows, moveIndex, rowAt, visibleRows } from './timeline.js'

export default function Timeline({ photos, order, vault, gridSize, search, opened, selecting, cover, renderCard }) {
  const viewport = useRef(null)
  const canvas = useRef(null)
  const previous = useRef(null)
  const pending = useRef(null)
  const [cursor, setCursor] = useState(0)
  const [box, setBox] = useState({ width: 0, height: 0, top: 0, offset: 0, narrow: false })
  const days = useMemo(() => groupDates(photos, order, vault), [photos, order, vault])
  const layout = useMemo(() => measureRows(days, box.width || 960, gridSize, box.narrow, vault),
    [days, box.width, gridSize, box.narrow, vault])
  const { rows, months, columns, height, gap, total } = layout
  const relative = box.top - box.offset
  const visible = box.width ? visibleRows(rows, relative, box.height) : []
  const first = rows[rowAt(rows, relative)]
  const tab = visible.some(r => cursor >= r.start && cursor < r.end && r.bottom > relative && r.imageTop < relative + box.height)
    ? cursor : first?.start
  const hasCover = !!cover

  const read = useCallback(() => {
    const area = viewport.current, content = canvas.current
    if (!area || !content) return
    const next = { width: content.clientWidth, height: area.clientHeight, top: area.scrollTop,
      offset: content.offsetTop, narrow: window.matchMedia('(max-width: 767px)').matches }
    setBox(prev => Object.keys(next).some(k => prev[k] !== next[k]) ? next : prev)
  }, [])

  useLayoutEffect(() => {
    const area = viewport.current
    const observer = new ResizeObserver(read)
    observer.observe(area)
    observer.observe(canvas.current)
    if (hasCover) observer.observe(area.querySelector('.spotlight'))
    window.addEventListener('resize', read)
    read()
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', read)
    }
  }, [read, hasCover])

  function focusPhoto(index) {
    const area = viewport.current, row = rows[rowAt(rows, index, 'start')]
    if (!row) return
    pending.current = index
    const y = canvas.current.offsetTop + row.imageTop
    if (y < area.scrollTop || y + height > area.scrollTop + area.clientHeight) {
      area.scrollTop = y - Math.max(0, (area.clientHeight - height) / 2)
    }
    read()
    setCursor(index)
  }

  useLayoutEffect(() => {
    if (!box.width || !rows.length) return
    const prev = previous.current
    const area = viewport.current
    if (prev) {
      if (prev.search !== search || prev.order !== order) {
        area.scrollTop = 0
        setCursor(0)
        pending.current = null
        read()
      } else if (prev.opened && !opened) {
        const index = photos.findIndex(p => p.id === prev.opened)
        if (index >= 0 && !area.querySelector('.cover:focus')) focusPhoto(index)
      } else if ((prev.layout !== layout || prev.offset !== box.offset) && prev.relative > 0) {
        // Keep the first visible photo in place on resize, density change
        // and when toggling selection removes the cover above the grid.
        const old = prev.layout.rows[rowAt(prev.layout.rows, prev.relative)]
        const id = prev.photos[old.start].id
        const index = photos[old.start]?.id === id ? old.start : photos.findIndex(p => p.id === id)
        const current = rows[rowAt(rows, index < 0 ? old.start : index, 'start')]
        area.scrollTop = box.offset + current.imageTop +
          (prev.relative - old.imageTop) * height / prev.layout.height
        read()
      }
    }
    previous.current = { layout, offset: box.offset, relative, photos, order, search, opened }
    if (pending.current !== null) {
      const el = canvas.current.querySelector('[data-position="' + pending.current + '"]')
      if (el) { pending.current = null; el.focus({ preventScroll: true }) }
    }
  })

  function key(e) {
    const item = e.target.closest('[data-position]')
    if (!item || e.metaKey || e.altKey || e.ctrlKey || e.isComposing) return
    const next = moveIndex(e.key, +item.dataset.position, rows)
    if (next == null) return
    e.preventDefault()
    focusPhoto(next)
  }

  return <>
    <div className={'scroll-area timeline grid-' + gridSize} ref={viewport} onScroll={read} onKeyDown={key}>
      {cover}
      <div className={'timeline-sheet' + (vault ? ' vault-sheet' : '')} ref={canvas}
        style={{ height: total, '--cols': columns, '--gap': gap + 'px' }}>
        {visible.map(row => <div className="timeline-row" key={photos[row.start].id} style={{ top: row.top }}>
          {row.heading && <h3 className="date-heading">{row.heading.title}<span>{row.heading.count} 项</span></h3>}
          <div className={vault ? 'vault-grid' : 'photo-grid'} style={{ height }}>
            {photos.slice(row.start, row.end).map((photo, i) => renderCard(photo, {
              position: row.start + i, tabStop: row.start + i === tab, onFocus: setCursor
            }))}
          </div>
        </div>)}
      </div>
    </div>
    {!selecting && total > box.height * 2 && box.width > 0 && (months.length > 1 || box.top > box.height) &&
      <div className="timeline-jump surface">
        {months.length > 1 && <label><CalendarDays/>
          <select aria-label="跳至月份" value={first?.monthIndex ?? 0} onChange={e => {
            viewport.current.scrollTop = months[+e.target.value].top + box.offset
            read()
          }}>{months.map((m, i) => <option key={i} value={i}>{m.name}</option>)}</select>
        </label>}
        <IconButton label="回到顶部" icon={ArrowUp} onClick={() => {
          viewport.current.scrollTo({ top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' })
        }}/>
      </div>}
  </>
}
