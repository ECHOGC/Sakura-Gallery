import { useEffect, useRef, useState } from 'react'
import { ChevronRight, ImageOff, Music, X } from 'lucide-react'
import { isVideo } from './gallery.js'

export function IconButton({ icon: Icon, label, active, className = '', ...props }) {
  return <button type="button" className={'icon-btn ' + (active ? 'active ' : '') + className}
    title={label} aria-label={label} {...props}><Icon/></button>
}

export function Dialog({ title, onClose, children, large = false, pending = false }) {
  const ref = useRef(null)
  useEffect(() => {
    const dialog = ref.current
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return <dialog ref={ref} aria-label={title} className={large ? 'viewer' : 'popup'}
    onCancel={e => { e.preventDefault(); if (!pending) onClose() }}
    onClick={e => { if (!pending && e.target === ref.current) onClose() }}>
    {large ? children : <div className="space-y-5 p-6">
      <div className="flex items-center justify-between gap-4">
        <h2 className="text-lg font-bold">{title}</h2>
        <IconButton label="关闭" icon={X} onClick={onClose} disabled={pending}/>
      </div>
      {children}
    </div>}
  </dialog>
}

export function Thumb({ photo }) {
  const [attempt, setAttempt] = useState(0)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    if (!failed || attempt || !photo.thumbnail) return
    const timer = setTimeout(() => { setAttempt(1); setFailed(false) }, 2250)
    return () => clearTimeout(timer)
  }, [failed, attempt, photo.thumbnail])
  const common = { src: photo.thumbnail || photo.url, className: 'size-full object-cover', onError: () => setFailed(true) }
  if (failed) return <span className="muted flex h-full flex-col items-center justify-center gap-2 text-xs"><ImageOff/>点开查看原件</span>
  return isVideo(photo) ? <video {...common} muted playsInline preload="metadata"/>
    : <img {...common} alt="" loading="lazy" decoding="async" onLoad={e => e.currentTarget.classList.add('ready')}/>
}

export function MusicPlayer({ file, close }) {
  const [open, setOpen] = useState(true)
  const [error, setError] = useState('')
  const ref = useRef(null)
  useEffect(() => {
    setError('')
    const src = URL.createObjectURL(file)
    const audio = ref.current
    audio.src = src
    return () => {
      audio.pause()
      audio.removeAttribute('src')
      URL.revokeObjectURL(src)
    }
  }, [file])
  return <div className="player surface">
    <IconButton label={open ? '收起本地播放器' : '展开本地播放器'} icon={open ? ChevronRight : Music} onClick={() => setOpen(!open)}/>
    <div hidden={!open}>
      <audio aria-label="本地音乐" loop ref={ref} controls onError={() => setError('当前浏览器无法播放这首音乐')}/>
      {error && <p role="alert" className="text-xs">{error}</p>}
    </div>
    {open && <IconButton label="停止播放并移除音乐" icon={X} onClick={close}/>}
  </div>
}
