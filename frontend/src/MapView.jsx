import { lazy, Suspense, useState } from 'react'
import { Globe2, MapPin, MapPinOff } from 'lucide-react'
import { captured, dateLabel, formatPoint, locationOf, point } from './gallery.js'
import { Thumb } from './ui.jsx'
import PageNav, { usePage } from './PageNav.jsx'

const TileMap = lazy(() => import('./TileMap.jsx'))

function MapConsent({ children, onClose }) {
  const [online, setOnline] = useState(false)
  return <div className="space-y-3">
    <div className="map-notice">
      <div className="flex-1">
        <p className="mb-1 font-semibold">{online ? '在线地图已开启' : '离线坐标模式'}</p>
        <p className="muted text-xs leading-5">开启后，OpenStreetMap 会收到 IP 地址和地图区域请求，可推断大致位置。不会向地图服务发送照片。离开此视图后关闭。</p>
      </div>
      <button className="secondary" onClick={() => { if (online) onClose?.(); setOnline(!online) }}>
        <Globe2/>{online ? '关闭地图' : '同意并开启地图'}
      </button>
    </div>
    {online && <Suspense fallback={<p className="muted p-4">正在加载地图…</p>}>{children}</Suspense>}
  </div>
}

export function MapView({ photos, onPick }) {
  const [group, setGroup] = useState(null)
  const subset = group?.source === photos ? group.items : null
  const shown = subset || photos
  const page = usePage(shown.length, 36)
  function pickGroup(items) {
    page.move(1)
    setGroup(items ? { source: photos, items } : null)
  }
  return <section className="scroll-area space-y-5 pt-5">
    <MapConsent onClose={() => pickGroup(null)}>
      <TileMap photos={photos} onPick={onPick} onGroup={pickGroup}/>
    </MapConsent>
    {(subset || page.pages > 1) && <div className="map-pages">
      {subset && <button className="link" onClick={() => pickGroup(null)}>此处 {shown.length} 项 · 查看全部</button>}
      <PageNav page={page} label="地理足迹"/>
    </div>}
    <div className="map-list">
      {shown.slice(page.start, page.end).map(p => <button key={p.id} className="surface flex items-center gap-4 rounded-2xl p-3 text-left transition hover:border-accent"
        onClick={() => onPick(p.id, false, subset?.map(item => item.id))}>
        <span className="size-16 shrink-0 overflow-hidden rounded-xl"><Thumb photo={p}/></span>
        <span><span className="font-medium">{dateLabel(captured(p))}</span>
          <span className="muted mt-1 flex items-center gap-1 text-xs tabular-nums"><MapPin size={14}/>{formatPoint(locationOf(p.meta))}</span>
        </span>
      </button>)}
    </div>
  </section>
}

export function LocationEditor({ meta, save, cancel, busy }) {
  const initial = locationOf(meta)
  const [lat, setLat] = useState(initial?.[0] ?? '')
  const [lng, setLng] = useState(initial?.[1] ?? '')
  const pair = point(lat, lng)
  function choose(y, x) {
    setLat(y.toFixed(6))
    setLng(x.toFixed(6))
  }
  return <div className="space-y-3">
    <div className="grid grid-cols-2 gap-2 text-xs">
      <label>纬度<input className="field mt-1 w-full" type="number" step="any" min="-90" max="90" value={lat} onChange={e => setLat(e.target.value)}/></label>
      <label>经度<input className="field mt-1 w-full" type="number" step="any" min="-180" max="180" value={lng} onChange={e => setLng(e.target.value)}/></label>
    </div>
    <p className="muted text-xs">输入十进制度数，或开启地图后点选位置。原文件 EXIF 不会改变。</p>
    <MapConsent><TileMap initial={initial} pair={pair} choose={choose}/></MapConsent>
    {point(meta.manualLat, meta.manualLng) && <button className="link" disabled={busy} onClick={() => save(null)}>
      <MapPinOff/>移除手动标记，恢复 EXIF 定位</button>}
    <div className="flex justify-end gap-2"><button className="secondary" onClick={cancel}>取消</button>
      <button className="primary" disabled={busy || !pair} onClick={() => save(pair)}>保存坐标</button></div>
  </div>
}
