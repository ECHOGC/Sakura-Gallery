import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Film, Images, ImageOff, Pause, Play } from 'lucide-react'
import { captured, dateLabel, isVideo } from './gallery.js'
import { nextSlide, railWindow } from './photoView.js'
import { IconButton } from './ui.jsx'

function Frame({ photo }) {
  const [failed, setFailed] = useState(false)
  if (isVideo(photo)) return <Film/>
  // A legacy server may not support thumbnails. Never prefetch its originals.
  const src = photo.thumbnail || (photo.url.startsWith('data:image/') ? photo.url : null)
  if (!src || failed) return failed ? <ImageOff/> : <Images/>
  return <img alt="" decoding="async" src={src} onError={() => setFailed(true)}/>
}

export default function Filmstrip({ photos, index, navigate, jump, playing, togglePlay, stop,
  seconds, setSeconds, busy, loaded }) {
  const latest = useRef(null)
  const [folded, setFolded] = useState(false)
  const [count, setCount] = useState(5)
  const reel = useRef(null)
  const next = togglePlay ? nextSlide(photos, index) : 0
  const running = playing && loaded && next && !busy
  useLayoutEffect(() => {
    latest.current = () => { if (!document.hidden) navigate(next) }
  })
  useLayoutEffect(() => {
    const el = reel.current
    function size() {
      const w = el.clientWidth
      setCount(w >= 600 ? 9 : w >= 420 ? 7 : w >= 264 ? 5 : 3)
    }
    const observer = new ResizeObserver(size)
    observer.observe(el)
    size()
    return () => observer.disconnect()
  }, [])
  useEffect(() => {
    if (!playing) return
    if (document.hidden || !next || busy) return stop()
    const hide = () => { if (document.hidden) stop() }
    document.addEventListener('visibilitychange', hide)
    window.addEventListener('pagehide', stop)
    const timer = running ? setTimeout(() => latest.current(), seconds * 1000) : null
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', hide)
      window.removeEventListener('pagehide', stop)
    }
  }, [playing, running, index, next, busy, seconds])

  return <footer className={'reel' + (folded ? ' folded' : '')}>
    {!!running && <span key={photos[index].id + ':' + seconds} className="slide-time"
      style={{ animationDuration: seconds + 's' }}/>}
    <div className="reel-actions">
      {!!next && <>
        <IconButton icon={playing ? Pause : Play} label={playing ? '暂停幻灯片' : '播放幻灯片'} disabled={busy || (!loaded && !playing)}
          aria-keyshortcuts="P" title={playing ? '暂停幻灯片 (P)' : '播放幻灯片 (P) · 仅照片'} active={playing} onClick={togglePlay}/>
        <select aria-label="幻灯片间隔" value={seconds} onChange={e => setSeconds(+e.target.value)}>
          {[3, 5, 8, 12].map(n => <option key={n} value={n}>{n} 秒</option>)}
        </select>
      </>}
    </div>
    <nav ref={reel} aria-label="照片胶片">
      {!folded && railWindow(photos.length, index, count).map(i => {
        const photo = photos[i]
        return <button key={photo.id} type="button" disabled={busy} onClick={() => jump(i - index)}
          aria-label={'查看第 ' + (i + 1) + ' 项'} title={dateLabel(captured(photo), true)}
          aria-current={i === index ? 'true' : undefined}>
          <Frame photo={photo}/>
        </button>
      })}
      {folded && <span>{index + 1} / {photos.length}</span>}
    </nav>
    <IconButton icon={Images} label={folded ? '展开胶片' : '收起胶片'} aria-expanded={!folded}
      onClick={() => setFolded(v => !v)}/>
  </footer>
}
