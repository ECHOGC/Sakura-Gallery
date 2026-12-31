import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import Markdown from 'react-markdown'
import { ArchiveRestore, Camera, Check, ChevronLeft, ChevronRight, Diamond, Download, Edit3, FolderPlus,
  Heart, LockKeyhole, LockKeyholeOpen, MapPin, Maximize, Minimize, Minus, Plus, Scan, Sparkles, Trash2, X } from 'lucide-react'
import { api } from './api.js'
import { captured, cleanText, dateLabel, formatPoint, isVideo, locationOf } from './gallery.js'
import { constrain, fit, maxScale, refocus, swipeDirection } from './photoView.js'
import { previewJPEG } from './files.js'
import { Dialog, IconButton } from './ui.jsx'
import { LocationEditor } from './MapView.jsx'
import Filmstrip from './Filmstrip.jsx'
import './detail.css'

const safeElements = ['p', 'strong', 'em', 'ul', 'ol', 'li', 'blockquote', 'code', 'br', 'h1', 'h2', 'h3', 'h4']

function Exif({ photo, resolution }) {
  const m = photo.meta
  const e = m.exif || {}
  const speed = Number(e.exposureTime)
  const rows = [
    ['相机', [cleanText(e.make), cleanText(e.model)].filter(Boolean).join(' ')],
    ['镜头', cleanText(e.lens)], ['光圈', e.fNumber ? 'ƒ/' + cleanText(e.fNumber) : ''],
    ['快门', speed > 0 && Number.isFinite(speed) ? (speed < 1 ? '1/' + Math.round(1 / speed) : speed) + ' s' : ''],
    ['感光度', e.iso ? 'ISO ' + cleanText(e.iso) : ''],
    ['分辨率', resolution], ['文件格式', m.mimeType], ['拍摄时间', e.dateTimeOriginal && dateLabel(e.dateTimeOriginal, true)],
    ['入库时间', dateLabel(photo.timestamp, true)], ['删除时间', m.deletedAt && dateLabel(m.deletedAt, true)]
  ]
  return <section><h3><Camera/>文件与相机参数</h3>
    <dl className="mt-3 space-y-3 text-sm">{rows.filter(([, value]) => value).map(([label, value]) =>
      <div key={label} className="flex justify-between gap-4"><dt className="muted shrink-0">{label}</dt>
        <dd className="text-right break-words">{value}</dd></div>)}</dl>
  </section>
}

function PhotoStage({ photo, media, video, full, setFull, vault, index, total, navigate, togglePlay, stop,
  canNavigate, multiple, editable, failed, setFailed, resolution, setResolution }) {
  const [view, setView] = useState(fit)
  const [moving, setMoving] = useState(false)
  const [idle, setIdle] = useState(false)
  const timer = useRef(null)
  const plane = useRef(null)
  const touches = useRef(new Map())
  const swipe = useRef(null)
  const zoomable = !video && !failed && !!resolution
  const zoomed = view.scale > 1

  function wake() {
    if (!full) return
    clearTimeout(timer.current)
    setIdle(false)
    timer.current = setTimeout(() => setIdle(true), 2800)
  }
  useEffect(() => {
    if (full) wake()
    else setIdle(false)
    return () => clearTimeout(timer.current)
  }, [full])

  function zoom(factor) {
    stop()
    const frame = media.current
    setView(v => refocus(v, v.scale * factor, frame))
  }
  useEffect(() => {
    if (!zoomable) return
    const area = plane.current
    const frame = media.current
    const observer = new ResizeObserver(() => setView(v => constrain(v, frame)))
    observer.observe(area)
    function wheel(e) {
      if (e.ctrlKey || e.metaKey || !e.deltaY) return
      e.preventDefault()
      wake()
      const bounds = area.getBoundingClientRect()
      const point = { x: e.clientX - bounds.left - bounds.width / 2, y: e.clientY - bounds.top - bounds.height / 2 }
      const delta = e.deltaMode === 0 ? e.deltaY : e.deltaY * 32
      const ratio = Math.exp(-Math.max(-140, Math.min(140, delta)) * .0024)
      setView(v => refocus(v, v.scale * ratio, frame, point))
    }
    area.addEventListener('wheel', wheel, { passive: false })
    return () => {
      observer.disconnect()
      area.removeEventListener('wheel', wheel)
    }
  }, [zoomable, full])

  useEffect(() => {
    function key(e) {
      if (e.defaultPrevented || e.isComposing || e.metaKey || e.ctrlKey || e.altKey ||
        !editable || document.querySelector('.privacy-curtain[open]') ||
        e.target.closest?.('input, textarea, select, video, [contenteditable]')) return
      const direction = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]
      if (e.key.toLowerCase() === 'f') setFull(!full)
      else if (full && zoomable && togglePlay && e.key.toLowerCase() === 'p' && !e.repeat) togglePlay()
      else if (zoomable && ['+', '=', '-'].includes(e.key)) zoom(e.key === '-' ? 0.8 : 1.25)
      else if (zoomable && e.key === '0') setView(fit)
      else if (zoomed && e.shiftKey && direction) {
        const frame = media.current
        setView(v => constrain({ ...v, x: v.x - 65 * direction[0], y: v.y - 65 * direction[1] }, frame))
      } else if (canNavigate && !e.shiftKey && direction?.[0]) navigate(direction[0])
      else return
      e.preventDefault()
      wake()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [editable, canNavigate, navigate, full, zoomable, zoomed, togglePlay])

  function down(e) {
    if (e.button !== 0 || !zoomable) return
    const points = touches.current
    if (points.size >= 2) return
    const point = { x: e.clientX, y: e.clientY }
    e.currentTarget.setPointerCapture(e.pointerId)
    points.set(e.pointerId, point)
    swipe.current = !zoomed && points.size === 1 && e.pointerType !== 'mouse' ? point : null
    setMoving(true)
  }
  function move(e) {
    const points = touches.current
    const before = points.get(e.pointerId)
    if (!before) return
    const after = { x: e.clientX, y: e.clientY }
    points.set(e.pointerId, after)
    const frame = media.current
    if (points.size === 1) {
      if (zoomed) setView(v => refocus(v, v.scale, frame, before, after))
      return
    }
    const [a, b] = points.values()
    const other = a === after ? b : a
    const distance = p => Math.hypot(p.x - other.x, p.y - other.y)
    const ratio = distance(after) / Math.max(1, distance(before))
    const rect = e.currentTarget.getBoundingClientRect()
    const midpoint = p => ({
      x: (p.x + other.x - rect.width) / 2 - rect.left,
      y: (p.y + other.y - rect.height) / 2 - rect.top
    })
    setView(v => refocus(v, v.scale * ratio, frame, midpoint(before), midpoint(after)))
  }
  function end(e) {
    if (!touches.current.delete(e.pointerId)) return
    if (!touches.current.size) setMoving(false)
    const start = swipe.current
    swipe.current = null
    if (!start || e.type !== 'pointerup' || !canNavigate || zoomed) return
    const direction = swipeDirection(e.clientX - start.x, e.clientY - start.y)
    if (direction) navigate(direction)
  }

  return <div className={'stage' + (idle && !moving ? ' resting' : '')}
    onPointerDown={wake} onPointerMove={wake} onFocus={wake}>
    {vault && <span className="vault-open-flash"/>}
    {failed ? <p className="p-7 text-center text-sm text-white/70">无法预览。请检查登录状态或下载原件查看。</p>
      : video ? <video controls playsInline src={photo.url} onError={() => setFailed(true)}
          onLoadedMetadata={({ currentTarget: v }) => setResolution(v.videoWidth + ' × ' + v.videoHeight)}/>
      : <div ref={plane} aria-busy={!zoomable}
          className={'picture-plane' + (zoomed ? ' enlarged' : '') + (moving ? ' moving' : '')}
          onPointerDown={down} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end}
          onDoubleClick={() => { if (editable) setFull(!full) }}>
          {!zoomable && <>
            {photo.thumbnail && <img className="photo-placeholder" src={photo.thumbnail} alt="" onError={e => { e.currentTarget.hidden = true }}/>}
            <span className="photo-loading" role="status">正在读取原图…</span>
          </>}
          <img ref={media} alt="影像原图" src={photo.url} draggable={false} decoding="async" onError={() => setFailed(true)}
            onLoad={({ currentTarget: img }) => setResolution(img.naturalWidth + ' × ' + img.naturalHeight)}
            style={{ transform: 'translate3d(' + view.x + 'px,' + view.y + 'px,0) scale(' + view.scale + ')' }}/>
        </div>}
    {multiple && <>
      <IconButton label="上一张" icon={ChevronLeft} className="prev" title="上一张 (←)" aria-keyshortcuts="ArrowLeft"
        disabled={!canNavigate} onClick={() => navigate(-1)}/>
      <IconButton label="下一张" icon={ChevronRight} className="next" title="下一张 (→)" aria-keyshortcuts="ArrowRight"
        disabled={!canNavigate} onClick={() => navigate(1)}/>
    </>}
    <div className={'photo-controls' + (video || failed ? ' counter-only' : '')}>
      <span className="photo-counter" aria-live="polite" aria-atomic="true">
        <strong>{index + 1}</strong> <span>/</span> {total}
      </span>
      {!video && !failed && <>
        <IconButton label="缩小" icon={Minus} aria-keyshortcuts="-" title="缩小 (-)" onClick={() => zoom(0.8)} disabled={!zoomed}/>
        <output className="photo-scale" aria-label="缩放倍率"
          title={zoomed ? '拖动照片或按 Shift + 方向键平移' : '滚轮或双指缩放'}>{+view.scale.toFixed(2)}×</output>
        <IconButton label="放大" icon={Plus} aria-keyshortcuts="+" title="放大 (+)"
          onClick={() => zoom(1.25)} disabled={!zoomable || view.scale >= maxScale}/>
        <IconButton label="适应窗口" icon={Scan} aria-keyshortcuts="0" title="复位缩放 (0)" disabled={!zoomed} onClick={() => setView(fit)}/>
      </>}
    </div>
  </div>
}

// Keep the native modal and filmstrip mounted during navigation. Only the
// photo-specific draft, zoom, request and gesture state belong to the key.
export default function Detail(props) {
  const { photo, photos, index = 0, full, multiple, busy, navigate, close } = props
  const dismiss = useRef(close)
  const focus = useRef(null)
  const [ready, setReady] = useState(null)
  const [playing, setPlaying] = useState(false)
  const [seconds, setSeconds] = useState(5)
  const stop = () => setPlaying(false)
  const canPlay = full && multiple && photos && !isVideo(photo) && !photo.meta.isPrivate && !photo.meta.deletedAt
  const togglePlay = canPlay ? () => setPlaying(v => !v) : null
  const go = offset => {
    stop()
    const el = document.activeElement
    focus.current = el?.matches('.next') ? '.next' : el?.matches('.prev') ? '.prev' : null
    navigate(offset)
  }
  return <Dialog title="影像详情" large onClose={() => dismiss.current?.()}>
    <div className="lightbox">
      <DetailBody key={photo.id} {...props} navigate={go} {...{ dismissRef: dismiss, focus, setReady, stop, togglePlay }}/>
      {full && multiple && photos && <Filmstrip {...{ photos, index, navigate, seconds, setSeconds, busy,
        playing, stop, togglePlay }} loaded={ready === photo.id} jump={go}/>}
    </div>
  </Dialog>
}

function DetailBody({ photo, change, busy, aiEnabled, albums, close, navigate, multiple, vault,
  full = false, setFull, index = 0, total = 1, dismissRef, focus, setReady, stop, togglePlay }) {
  const m = photo.meta
  const video = isVideo(photo)
  const media = useRef(null)
  const request = useRef(null)
  const [resolution, setResolution] = useState('')
  const [failed, setFailed] = useState(false)
  const [mode, setMode] = useState('')
  const [draft, setDraft] = useState(m.text)
  const [aiPending, setAiPending] = useState(false)
  const [error, setError] = useState('')
  const [conflict, setConflict] = useState(false)
  const [copied, setCopied] = useState(false)
  const [albumMenu, setAlbumMenu] = useState(false)
  const pending = busy || aiPending
  const dirty = mode === 'edit' && draft !== m.text
  const editable = !pending && !mode
  function leave(next) {
    if (busy) return
    if (dirty && !window.confirm('放弃未保存的描述？')) return
    if (mode === 'location' && !window.confirm('退出位置编辑？未保存的坐标将丢失。')) return
    next()
  }
  function dismiss() {
    if (albumMenu) return setAlbumMenu(false)
    if (full) return setFull(false)
    leave(close)
  }

  useLayoutEffect(() => { dismissRef.current = dismiss })
  useLayoutEffect(() => {
    if (focus.current) document.querySelector('.viewer .stage ' + focus.current)?.focus({ preventScroll: true })
    focus.current = null
    setReady(null)
  }, [])
  useEffect(() => {
    if (resolution && !failed) setReady(photo.id)
    if (!full || failed || albumMenu || busy) stop()
  }, [resolution, failed, full, albumMenu, busy])
  useEffect(() => () => request.current?.abort(), [])

  async function update(label, data, finish = false) {
    const ok = await change([photo.id], label, data && (() => data), e => {
      setError(e.message)
      setConflict(e.status === 412)
    })
    if (ok) {
      setMode('')
      setError('')
      if (finish) close()
    }
    return ok
  }
  async function copyDraft() {
    try {
      await navigator.clipboard.writeText(draft)
      setCopied(true)
    } catch {
      document.querySelector('.viewer textarea')?.select()
      setError('草稿已选中，请手动复制后再刷新图库。')
    }
  }
  async function describe() {
    const ac = request.current = new AbortController()
    setAiPending(true)
    setError('')
    try {
      const image = await previewJPEG(media.current)
      if (ac.signal.aborted) return
      const text = await api.describe(image, ac.signal)
      if (ac.signal.aborted) return
      setDraft(text)
      setMode('edit')
    } catch (e) { if (!ac.signal.aborted) setError(e.message) }
    finally { if (!ac.signal.aborted) setAiPending(false) }
  }
  function toggleAlbum(id) {
    const next = m.albums.includes(id) ? m.albums.filter(v => v !== id) : [...m.albums, id]
    update('更新相册', { albums: next })
  }
  const movePrivate = m.isPrivate ? '移回图库' : '移入隐私空间'
  return <div className={'detail ' + (full ? 'fullscreen' : '')} onPointerDownCapture={stop} onWheelCapture={stop}>
      <div className="detail-tools">
        <IconButton label="关闭" icon={X} onClick={() => leave(close)} disabled={busy}/>
        <IconButton label={full ? '退出全屏' : '全屏看图'} icon={full ? Minimize : Maximize}
          disabled={!editable} onClick={() => setFull(!full)} aria-keyshortcuts="F" title={full ? '退出全屏 (F)' : '全屏看图 (F)'}/>
        <a className="icon-btn" href={photo.url} download title="下载原件" aria-label="下载原件"><Download/></a>
        <div className="grow"/>
        <div className="viewer-date">
          <span>{dateLabel(captured(photo))}</span>
          {resolution && <span>{resolution}</span>}
        </div>
        <div className="grow"/>
        {m.deletedAt ? <>
          <button className="link" disabled={pending} onClick={() => update('恢复', { deletedAt: null }, true)}><ArchiveRestore/>恢复</button>
          <button className="link danger" disabled={pending} onClick={() => update('永久删除', null, true)}><Trash2/>永久删除</button>
        </> : <>
          <IconButton label="加入或移出相册" icon={FolderPlus} disabled={!editable} onClick={() => setAlbumMenu(true)}/>
          <IconButton label={m.inVault ? '移出典藏' : '加入典藏'} icon={Diamond} active={m.inVault}
            disabled={!editable} onClick={() => update('更新典藏', { inVault: !m.inVault })}/>
          <IconButton label={m.isFavorite ? '取消收藏' : '收藏'} icon={Heart} active={m.isFavorite}
            disabled={!editable} onClick={() => update('更新收藏', { isFavorite: !m.isFavorite })}/>
          <IconButton label={movePrivate} icon={m.isPrivate ? LockKeyholeOpen : LockKeyhole} disabled={!editable}
            onClick={() => update(movePrivate, { isPrivate: !m.isPrivate }, true)}/>
          <IconButton label="移入最近删除" icon={Trash2} disabled={!editable}
            onClick={() => update('移至最近删除', { deletedAt: Date.now() }, true)}/>
        </>}
      </div>
      {error && full && <p role="alert" className="viewer-error">{error}</p>}
      <PhotoStage {...{ photo, media, video, full, setFull, vault, index, total, navigate, multiple,
        resolution, setResolution, failed, setFailed, togglePlay, stop }} editable={editable && !albumMenu}
        canNavigate={multiple && editable && !albumMenu}/>
      <aside className="info" hidden={full}>
        {error && <p role="alert" className="error">{error}</p>}
        <section>
          <h3><Sparkles/>影像故事<span className="grow"/>
            {!m.deletedAt && !mode && <IconButton label="编辑描述" icon={Edit3} disabled={pending} onClick={() => {
              setDraft(m.text); setMode('edit')
            }}/>}
          </h3>
          {mode === 'edit' ? <div className="mt-2 space-y-3">
            <textarea className="field min-h-40 w-full" aria-label="照片描述" value={draft} autoFocus disabled={busy}
              onChange={e => { setDraft(e.target.value); setCopied(false) }} placeholder="写下拍摄时的故事，支持基础 Markdown 排版"/>
            {conflict && <p className="muted text-sm">当前草稿仍在这里。请先复制，再关闭并刷新图库。</p>}
            <div className="flex justify-end gap-2">
              <button className="secondary" disabled={busy} onClick={() => leave(() => setMode(''))}>取消</button>
              {conflict ? <button className="primary" onClick={copyDraft}>{copied ? '已复制' : '复制草稿'}</button>
                : <button className="primary" disabled={busy} onClick={() => update('保存描述', { text: draft })}>保存描述</button>}
            </div>
          </div> : <>
            {m.text ? <div className="markdown-body"><Markdown allowedElements={safeElements} unwrapDisallowed skipHtml>{m.text}</Markdown></div>
              : <p className="muted my-2 text-sm">还没有描述</p>}
            {!video && !m.deletedAt && aiEnabled && !failed && (mode === 'ai' ?
              <div className="mt-4 space-y-3 rounded-xl border border-line p-3">
                <p className="text-sm leading-6">图库服务器将把这张照片的 JPEG 缩略图发送给配置的 AI 提供商。已移除 EXIF，但人物、文字和地点仍可能从画面中识别。生成结果会先作为草稿供你确认。</p>
                <div className="flex justify-end gap-2">
                  <button className="secondary" onClick={() => {
                    request.current?.abort(); setMode(''); setAiPending(false); setError('')
                  }}>{aiPending ? '停止等待' : '取消'}</button>
                  <button className="primary" disabled={aiPending} onClick={describe}>{aiPending ? '生成中…' : '同意发送并生成'}</button>
                </div>
              </div>
              : <button className="link mt-3 text-accent!" disabled={!editable} onClick={() => setMode('ai')}><Sparkles/>AI 生成描述</button>)}
          </>}
        </section>
        <section>
          <h3><MapPin/>地理足迹<span className="grow"/>
            {!m.deletedAt && !mode && <IconButton label="编辑位置" icon={Edit3} disabled={pending} onClick={() => setMode('location')}/>}
          </h3>
          {mode === 'location' ? <LocationEditor meta={m} cancel={() => setMode('')} busy={pending}
            save={pos => update('保存位置', { manualLat: pos?.[0] ?? null, manualLng: pos?.[1] ?? null })}/>
            : <div className="muted mt-2 text-sm tabular-nums">{formatPoint(locationOf(m))}</div>}
        </section>
        <Exif photo={photo} resolution={resolution}/>
      </aside>
      {albumMenu && <Dialog title="添加到相册" onClose={() => setAlbumMenu(false)}>
        <div className="max-h-64 overflow-y-auto">{albums.map(a => <button key={a.id} type="button"
          disabled={busy} className="nav-item" aria-pressed={m.albums.includes(a.id)} onClick={() => toggleAlbum(a.id)}>
          <span className="truncate">{a.name}</span>{m.albums.includes(a.id) && <Check className="ml-auto text-accent"/>}
        </button>)}</div>
      </Dialog>}
    </div>
}
