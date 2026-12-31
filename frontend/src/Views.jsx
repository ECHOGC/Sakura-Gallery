import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { CheckCircle2, ChevronLeft, ChevronRight, Circle, CloudUpload, Diamond, Film, Heart, Image, LockKeyhole, RefreshCw, Shuffle } from 'lucide-react'
import Timeline from './Timeline.jsx'
import PageNav, { usePage } from './PageNav.jsx'
import { captured, dateLabel, isVideo } from './gallery.js'
import { IconButton, Thumb } from './ui.jsx'

const compactTime = new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit' })
const hints = {
  favorites: '在照片详情中点亮爱心，喜欢的照片就会出现在这里。',
  vault: '在照片详情中选择钻石图标，把珍贵的照片收入典藏。',
  map: '上传带定位的照片，或在照片详情中手动填写坐标。',
  private: '在这里上传文件，或从图库移入。隐私空间只做界面隔离，原件未加密。',
  trash: '移至最近删除的文件可以在这里恢复，或手动永久删除。',
  privateTrash: '从隐私空间删除的文件单独显示在这里。'
}

export function Empty({ route, search, clear, album, upload, limit, first }) {
  const smart = route.startsWith('smart_')
  const title = search ? '没有匹配的影像' : route === 'map' ? '还没有地理足迹' : first && route === 'all' ? '从第一张照片开始' : '这里还没有内容'
  const note = search ? '试试其他关键词，也可以搜索镜头型号、相册名和日期。'
    : smart ? '根据照片描述中的关键词在本机分类。可以先手写描述，或在详情里选择 AI 生成。'
    : hints[route] || (album ? '直接上传到当前相册，或从图库选择照片加入。' : '把照片和视频拖到这里，按日期回看你的故事。')
  const canUpload = !search && !smart && !['trash', 'privateTrash', 'favorites', 'map', 'vault'].includes(route)
  return <div className="empty">
    <div className="prints" aria-hidden="true"><i/><i/><i><span/></i></div>
    <h2 className="mt-7 text-xl font-semibold tracking-wide">{title}</h2>
    <p className="muted mt-2 max-w-md text-sm leading-6">{note}</p>
    {canUpload && <>
      <button className="primary mt-6" onClick={upload}><CloudUpload/>选择照片或视频</button>
      <p className="muted mt-4 text-xs">原件及其 EXIF 会保存在图库服务器 · 单个文件上限 {limit} MiB</p>
    </>}
    {search && <button onClick={clear} className="secondary mt-5"><RefreshCw/>清除搜索</button>}
  </div>
}

const motions = new WeakMap()
function rest(event) {
  const el = event.currentTarget
  cancelAnimationFrame(motions.get(el))
  motions.delete(el)
  el.style.transform = ''
}

function tilt(event) {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const el = event.currentTarget
  const { clientX, clientY } = event
  cancelAnimationFrame(motions.get(el))
  motions.set(el, requestAnimationFrame(() => {
    if (!el.isConnected) return
    const r = el.getBoundingClientRect()
    const x = (clientX - r.left) / r.width - 0.5
    const y = (clientY - r.top) / r.height - 0.5
    el.style.transform = 'perspective(950px) rotateX(' + -20 * y + 'deg) rotateY(' + x * 20 + 'deg) scale(1.045)'
  }))
}

const Card = memo(function Card({ photo, onPick, selected, selecting, vault, position, tabStop, onFocus }) {
  const m = photo.meta
  return <button aria-label={(isVideo(photo) ? '视频 ' : '照片 ') + dateLabel(captured(photo), true)}
    aria-pressed={selecting ? selected : undefined} onClick={e => onPick(photo.id, e.shiftKey)}
    tabIndex={tabStop ? 0 : -1} onFocus={() => onFocus(position)} data-position={position}
    onMouseMove={vault && !selecting ? tilt : undefined}
    onMouseLeave={rest}
    className={'tile group ' + (vault ? 'vault-glow-wrap aspect-[3/4]' : 'aspect-square') + (selected ? ' selected' : '')}>
    <span className={vault ? 'vault-img-container' : 'absolute inset-0'}>
      <Thumb photo={photo}/>
      <span className="tile-fade"/>
      {!selecting && <span className="tile-caption">{vault ? dateLabel(captured(photo)) :
        (Number.isFinite(new Date(captured(photo)).valueOf()) ? compactTime.format(captured(photo)) : '')}</span>}
      <span className="absolute top-2 right-2 flex gap-1 drop-shadow-md">
        {!vault && m.inVault && <Diamond color="var(--vault-color)" fill="var(--vault-color)"/>}
        {m.isFavorite && <Heart color="#ff6384" fill="#ff6384"/>}
        {m.isPrivate && <LockKeyhole/>}
      </span>
      {isVideo(photo) && <Film className="absolute right-2 bottom-2 rounded bg-black/50 p-1" size={25}/>}
      {selecting && <span className="absolute top-2 left-2 drop-shadow-lg">
        {selected ? <CheckCircle2 fill="#347bfa" size={23}/> : <Circle size={23}/>}</span>}
    </span>
  </button>
})

function Spotlight({ photos, onPick }) {
  const [id, setId] = useState(null)
  const index = Math.max(0, photos.findIndex(p => p.id === id))
  const photo = photos[index]
  const date = dateLabel(captured(photo))
  const first = photo.meta.text.trim().split(/\r?\n/, 1)[0].replace(/[*_#~`]/g, '').trim()
  const title = first && first.length <= 28 && !/https?:|[<>\[\]]/i.test(first) ? first : date
  const step = n => setId(photos[(index + n + photos.length) % photos.length].id)
  return <section className="spotlight" aria-label="收藏回顾">
    <button className="cover" aria-label={'查看收藏 · ' + title} onClick={() => onPick(photo.id)}>
      <img key={photo.id} alt="" src={photo.cover || photo.url} decoding="async" fetchPriority="high"
        onError={e => { e.currentTarget.hidden = true }}/>
      <span className="cover-copy" aria-live="polite">
        <span><Heart size={15} fill="currentColor"/>收藏回顾</span>
        <strong>{title}</strong>
        {title !== date && <time>{date}</time>}
      </span>
    </button>
    {photos.length > 1 && <div className="cover-tools">
      <span>{index + 1} / {photos.length}</span>
      <IconButton icon={ChevronLeft} label="上一张收藏" onClick={() => step(-1)}/>
      <IconButton icon={ChevronRight} label="下一张收藏" onClick={() => step(1)}/>
    </div>}
  </section>
}

export function Grid({ photos, onPick, selected, selecting, vault, order, covers, gridSize, opened, search }) {
  return <Timeline {...{ photos, vault, order, gridSize, opened, search, selecting }}
    cover={covers?.length > 0 && <Spotlight photos={covers} onPick={onPick}/>}
    renderCard={(photo, props) => <Card key={photo.id} photo={photo} onPick={onPick}
      selected={selected.has(photo.id)} {...{ selecting, vault }} {...props}/>}/>
}

function seeded(id, salt) {
  let n = salt + 1
  for (const c of id) n = Math.imul(n, 31) + c.charCodeAt(0) | 0
  return () => {
    n = (Math.imul(1664525, n) + 1013904223) >>> 0
    return n / 4294967296
  }
}

// A normal scroll container keeps keyboard, touch and mouse navigation in sync.
// Layout is seeded so unrelated renders never rearrange the wall.
export function Wall({ photos, onPick }) {
  const [seed, setSeed] = useState(0)
  const [wind, setWind] = useState(false)
  const container = useRef(null)
  const page = usePage(photos.length, 36, () => container.current?.scrollTo(0, 0))
  const timer = useRef()
  useEffect(() => () => clearTimeout(timer.current), [])
  const deck = useMemo(() => photos.map(photo => ({ photo, order: seeded(photo.id, seed * 777)() }))
    .sort((a, b) => a.order - b.order).map(item => item.photo), [photos, seed])
  const cards = useMemo(() => deck.slice(page.start, page.end).map(photo => {
    const random = seeded(photo.id, seed * 777 + 1)
    return { photo, style: {
      '--tilt': (random() - 0.5) * 18 + 'deg',
      '--depth': Math.round(random() * 86) + 'px',
      '--shift': (random() - 0.5) * 24 + 'px',
      '--blow': (random() - 0.5) * 300 + 'px'
    }}
  }), [deck, seed, page.start, page.end])

  function shuffle() {
    setWind(true)
    timer.current = setTimeout(() => {
      setSeed(s => s + 1)
      setWind(false)
    }, window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 500)
  }
  return <>
    <div className="wall-scroll" ref={container}>
      <div className={'wall ' + (wind ? 'wind' : '')}>{cards.map(({ photo, style }) =>
        <button aria-label={'查看影像 ' + dateLabel(captured(photo))} className="wall-card" key={photo.id} style={style}
          onClick={() => onPick(photo.id, false, deck.map(p => p.id))}>
          <span onMouseMove={tilt} onMouseLeave={rest}>
            <Thumb photo={photo}/><span className="mt-3 flex items-center justify-center gap-2 text-xs font-medium tracking-wide text-slate-600">
              {isVideo(photo) ? <Film size={14}/> : <Image size={14}/>}{dateLabel(captured(photo))}
            </span>
          </span>
        </button>)}</div>
    </div>
    <div className="wall-controls surface">
      <PageNav page={page} label="照片墙"/>
      <button className="secondary" disabled={wind} onClick={shuffle}><Shuffle/>随机洗牌</button>
    </div>
  </>
}
