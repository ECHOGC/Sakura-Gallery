import { useEffect, useRef, useState } from 'react'
import Markdown from 'react-markdown'
import { ArchiveRestore, Camera, Check, ChevronLeft, ChevronRight, Diamond, Download, Edit3, FolderPlus,
  Heart, LockKeyhole, LockKeyholeOpen, MapPin, Maximize, Minimize, Sparkles, Trash2, X } from 'lucide-react'
import { api } from './api.js'
import { cleanText, dateLabel, formatPoint, isVideo, locationOf } from './gallery.js'
import { previewJPEG } from './files.js'
import { Dialog, IconButton } from './ui.jsx'
import { LocationEditor } from './MapView.jsx'

const safeElements = ['p', 'strong', 'em', 'ul', 'ol', 'li', 'blockquote', 'code', 'br', 'h1', 'h2', 'h3', 'h4']

function Exif({ photo }) {
  const m = photo.meta
  const e = m.exif || {}
  const speed = Number(e.exposureTime)
  const rows = [
    ['相机', [cleanText(e.make), cleanText(e.model)].filter(Boolean).join(' ')],
    ['镜头', cleanText(e.lens)], ['光圈', e.fNumber ? 'ƒ/' + cleanText(e.fNumber) : ''],
    ['快门', speed > 0 && Number.isFinite(speed) ? (speed < 1 ? '1/' + Math.round(1 / speed) : speed) + ' s' : ''],
    ['感光度', e.iso ? 'ISO ' + cleanText(e.iso) : ''],
    ['文件格式', m.mimeType], ['拍摄时间', e.dateTimeOriginal && dateLabel(e.dateTimeOriginal, true)],
    ['入库时间', dateLabel(photo.timestamp, true)], ['删除时间', m.deletedAt && dateLabel(m.deletedAt, true)]
  ]
  return <section><h3><Camera/>文件与相机参数</h3>
    <dl className="mt-3 space-y-3 text-sm">{rows.filter(([, value]) => value).map(([label, value]) =>
      <div key={label} className="flex justify-between gap-4"><dt className="muted shrink-0">{label}</dt>
        <dd className="text-right break-words">{value}</dd></div>)}</dl>
  </section>
}

export default function Detail({ photo, change, busy, aiEnabled, albums, close, navigate, multiple, vault }) {
  const m = photo.meta
  const video = isVideo(photo)
  const media = useRef(null)
  const request = useRef(null)
  const [full, setFull] = useState(false)
  const [failed, setFailed] = useState(false)
  const [mode, setMode] = useState('')
  const [draft, setDraft] = useState(m.text)
  const [aiPending, setAiPending] = useState(false)
  const [error, setError] = useState('')
  const [albumMenu, setAlbumMenu] = useState(false)
  const pending = busy || aiPending
  const dirty = mode === 'edit' && draft !== m.text
  const editable = !pending && !mode
  function leave(next) {
    if (busy) return
    if (dirty && !window.confirm('放弃未保存的描述？')) return
    next()
  }
  function dismiss() {
    if (albumMenu) return setAlbumMenu(false)
    if (full) return setFull(false)
    leave(close)
  }

  useEffect(() => () => request.current?.abort(), [])
  useEffect(() => {
    function key(e) {
      if (e.target.closest('input, textarea, select, video') || pending || mode || albumMenu || !multiple) return
      if (e.key === 'ArrowLeft') navigate(-1)
      if (e.key === 'ArrowRight') navigate(1)
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [multiple, pending, mode, albumMenu, navigate])

  async function update(label, data, finish = false) {
    const ok = await change([photo.id], label, data && (() => data))
    if (ok) {
      setMode('')
      setError('')
      if (finish) close()
    } else if (data) setError('保存失败，请重试。')
    return ok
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
  return <Dialog title="影像详情" large onClose={dismiss}>
    <div className={'detail ' + (full ? 'fullscreen' : '')}>
      <div className="detail-tools">
        <IconButton label="关闭" icon={X} onClick={() => leave(close)} disabled={busy}/>
        <IconButton label={full ? '退出全屏' : '全屏看图'} icon={full ? Minimize : Maximize} onClick={() => setFull(!full)}/>
        <a className="icon-btn" href={photo.url} download title="下载原件" aria-label="下载原件"><Download/></a>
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
      <div className="stage" onClick={e => { if (e.currentTarget === e.target) dismiss() }}>
        {vault && <span className="vault-open-flash"/>}
        {failed ? <p className="p-7 text-center text-sm text-white/70">无法预览。请检查登录状态或下载原件查看。</p>
          : video ? <video controls playsInline src={photo.url} onError={() => setFailed(true)}/>
            : <img ref={media} alt="影像原图" src={photo.url} onError={() => setFailed(true)} onDoubleClick={() => setFull(!full)}/>}
        {multiple && !mode && <>
          <IconButton label="上一张" icon={ChevronLeft} className="prev" disabled={pending} onClick={() => navigate(-1)}/>
          <IconButton label="下一张" icon={ChevronRight} className="next" disabled={pending} onClick={() => navigate(1)}/>
        </>}
      </div>
      <aside className="info" hidden={full}>
        {error && <p role="alert" className="error">{error}</p>}
        <section>
          <h3><Sparkles/>图像档案特征<span className="grow"/>
            {!m.deletedAt && !mode && <IconButton label="编辑描述" icon={Edit3} disabled={pending} onClick={() => {
              setDraft(m.text); setMode('edit')
            }}/>}
          </h3>
          {mode === 'edit' ? <div className="mt-2 space-y-3">
            <textarea className="field min-h-40 w-full" aria-label="照片描述" value={draft} autoFocus disabled={busy}
              onChange={e => setDraft(e.target.value)} placeholder="写下拍摄时的故事，支持基础 Markdown 排版"/>
            <div className="flex justify-end gap-2">
              <button className="secondary" disabled={busy} onClick={() => setMode('')}>取消</button>
              <button className="primary" disabled={busy} onClick={() => update('保存描述', { text: draft })}>保存描述</button>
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
        <Exif photo={photo}/>
      </aside>
      {albumMenu && <Dialog title="添加到相册" onClose={() => setAlbumMenu(false)}>
        <div className="max-h-64 overflow-y-auto">{albums.map(a => <button key={a.id} type="button"
          disabled={busy} className="nav-item" aria-pressed={m.albums.includes(a.id)} onClick={() => toggleAlbum(a.id)}>
          <span className="truncate">{a.name}</span>{m.albums.includes(a.id) && <Check className="ml-auto text-accent"/>}
        </button>)}</div>
      </Dialog>}
    </div>
  </Dialog>
}
