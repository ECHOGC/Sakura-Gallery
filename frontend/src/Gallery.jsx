import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArchiveRestore, Box, CheckCircle, CircleAlert, CloudUpload, Edit3, Grid2X2, ListChecks, LoaderCircle,
  Grid3X3, Image as PhotoIcon, LayoutGrid, LockKeyhole, LogOut, PanelLeft, PanelsTopLeft, RefreshCw, Search, X } from 'lucide-react'
import { api } from './api.js'
import { mediaTypes } from './files.js'
import { availableAlbums, filterPhotos, highlights, isVideo, newAlbum, pickRange } from './gallery.js'
import { saveSettings, settings } from './preferences.js'
import { useLibrary } from './useLibrary.js'
import { AlbumDialog, BatchBar, PrivacyCurtain, PrivateGate } from './Actions.jsx'
import { IconButton, MusicPlayer } from './ui.jsx'
import Sidebar, { pages } from './Sidebar.jsx'
import { Empty, Grid, Wall } from './Views.jsx'
import { MapView } from './MapView.jsx'
import Settings from './Settings.jsx'
import SakuraEffect from './SakuraEffect.jsx'

const Detail = lazy(() => import('./Detail.jsx'))
const wide = () => window.matchMedia('(min-width: 768px)').matches
const sizes = [['small', '紧凑', Grid3X3], ['medium', '标准', LayoutGrid], ['large', '大图', PanelsTopLeft]]

export default function Gallery({ session, initialSettings, onLogout }) {
  const [config, setConfig] = useState(initialSettings)
  const [route, setRoute] = useState('all')
  const [sidebar, setSidebar] = useState(wide)
  const [search, setSearch] = useState('')
  const [order, setOrder] = useState('upload_desc')
  const [opened, setOpened] = useState(null)
  const [sequence, setSequence] = useState(null)
  const [detailFull, setDetailFull] = useState(false)
  const searchBox = useRef(null)
  const anchor = useRef(null)
  const [modal, setModal] = useState('')
  const [selection, setSelection] = useState(null)
  const [unlocked, setUnlocked] = useState(false)
  const [covered, setCovered] = useState(false)
  const [toast, setToast] = useState(null)
  const [dragging, setDragging] = useState(false)
  const [music, setMusic] = useState(null)
  const [logoFile, setLogoFile] = useState(null)
  const [logo, setLogo] = useState('')
  const [leaving, setLeaving] = useState(false)
  const fileInput = useRef(null)
  const notify = useCallback((message, error = false) => setToast({ message, error }), [])
  const { photos, error, loading, refresh, change, progress, upload, stopBatch } = useLibrary(notify)
  const busy = !!progress || leaving
  const maxBytes = session.maxUploadBytes || 20 * 1048576

  useEffect(() => {
    if (!toast) return
    const id = setTimeout(() => setToast(null), toast.error ? 7000 : 3200)
    return () => clearTimeout(id)
  }, [toast])
  useEffect(() => {
    if (!logoFile) return setLogo('')
    const src = URL.createObjectURL(logoFile)
    setLogo(src)
    return () => URL.revokeObjectURL(src)
  }, [logoFile])
  useEffect(() => {
    const media = window.matchMedia('(min-width: 768px)')
    const resize = () => setSidebar(media.matches)
    media.addEventListener('change', resize)
    return () => media.removeEventListener('change', resize)
  }, [])

  const albums = useMemo(() => availableAlbums(config.albums, photos), [config.albums, photos])
  const album = albums.find(a => a.id === route)
  const vault = route === 'vault'
  const privateView = route === 'private' || route === 'privateTrash'
  const trash = route === 'trash' || route === 'privateTrash'
  const locked = privateView && !!config.visualLock && !unlocked
  const protectedView = privateView && !!config.visualLock && unlocked
  useEffect(() => {
    if (!protectedView) return
    function cover() {
      document.querySelectorAll('.viewer video').forEach(video => video.pause())
      setCovered(true)
    }
    function visibility() { if (document.hidden) cover() }
    visibility()
    window.addEventListener('pagehide', cover)
    document.addEventListener('visibilitychange', visibility)
    return () => {
      window.removeEventListener('pagehide', cover)
      document.removeEventListener('visibilitychange', visibility)
    }
  }, [protectedView])
  const list = useMemo(() => filterPhotos(photos, route, search, order, albums, !locked), [photos, route, search, order, albums, locked])
  const selected = useMemo(() => new Set(selection ? list.filter(p => selection.has(p.id)).map(p => p.id) : []), [list, selection])
  const counts = useMemo(() => {
    const n = Object.create(null)
    for (const p of photos) {
      const m = p.meta
      if (m.isPrivate) continue
      const add = id => { n[id] = (n[id] || 0) + 1 }
      if (m.deletedAt) { add('trash'); continue }
      add('all')
      if (m.isFavorite) add('favorites')
      if (m.inVault) add('vault')
      add(isVideo(p) ? 'videos' : 'images')
      m.albums.forEach(add)
    }
    return n
  }, [photos])
  const title = album?.name || (vault ? config.vaultName : pages[route]?.[0]) || '图库'
  const viewer = useMemo(() => {
    if (!sequence) return list
    const live = new Map(list.map(p => [p.id, p]))
    return sequence.map(id => live.get(id)).filter(Boolean)
  }, [list, sequence])
  const detailIndex = opened ? viewer.findIndex(p => p.id === opened) : -1
  const detail = viewer[detailIndex]
  useEffect(() => {
    // An edit can remove a photo from a search, favorites or album.
    if (opened && !detail) { setOpened(null); setSequence(null) }
  }, [opened, detail])
  const wallpaper = photos.find(p => p.id === config.bgPhoto && !p.meta.deletedAt && !p.meta.isPrivate && !isVideo(p))
  const canUpload = !trash && !locked && !['map', 'settings'].includes(route) && !route.startsWith('smart_')
  const isGallery = route !== 'settings' && !locked
  const showWall = album?.viewType === '3d' && !selection
  const covers = useMemo(() => route === 'all' && !search && !selection ? highlights(list) : [], [list, route, search, selection])
  const regularGrid = isGallery && !vault && !showWall && route !== 'map'
  useEffect(() => { anchor.current = null }, [list, !!selection])
  useEffect(() => {
    function shortcut(e) {
      if (e.defaultPrevented || e.isComposing || e.ctrlKey || e.altKey || e.metaKey || document.querySelector('dialog[open]')) return
      if (e.key === 'Escape' && e.target === searchBox.current) {
        e.preventDefault()
        if (search) setSearch('')
        else searchBox.current.blur()
        return
      }
      if (e.target.closest('input, textarea, select, video, [contenteditable]')) return
      if (sidebar && !wide()) {
        if (e.key === 'Escape') setSidebar(false)
        return
      }
      if (e.key === '/' && searchBox.current) {
        e.preventDefault()
        searchBox.current.focus()
        searchBox.current.select()
      } else if (e.key === 'Escape' && !busy) setSelection(null)
    }
    window.addEventListener('keydown', shortcut)
    return () => window.removeEventListener('keydown', shortcut)
  }, [sidebar, search, busy])

  function go(next) {
    setCovered(false)
    if (!privateView || !['private', 'privateTrash'].includes(next)) setUnlocked(false)
    setOpened(null)
    setSequence(null)
    setModal('')
    setRoute(next)
    setSearch('')
    setSelection(null)
    if (!wide()) setSidebar(false)
  }
  function apply(changes) {
    const next = settings({ ...config, albums, ...changes })
    try {
      saveSettings(next)
      setConfig(next)
      return true
    } catch (err) {
      notify(err.message, true)
      return false
    }
  }
  function saveAlbum(name) {
    if (modal === 'rename') {
      if (apply({ albums: albums.map(a => a.id === route ? { ...a, name } : a) })) setModal('')
    } else {
      const item = newAlbum(name)
      if (apply({ albums: [...albums, item] })) go(item.id)
    }
  }
  function toggleView(viewType) {
    apply({ albums: albums.map(a => a.id === route ? { ...a, viewType } : a) })
  }
  function choose(id, extend = false, ids = null) {
    if (!selection) {
      setSequence(ids)
      setDetailFull(false)
      setOpened(id)
      return
    }
    if (busy) return
    setSelection(pickRange(list, selected, extend ? anchor.current : null, id))
    if (!extend || !anchor.current) anchor.current = id
  }
  function navigate(direction) {
    setOpened(viewer[(detailIndex + direction + viewer.length) % viewer.length]?.id)
  }
  async function logout() {
    if (busy) return
    setLeaving(true)
    try { await api.logout(); onLogout() }
    catch (err) { notify(err.message, true); setLeaving(false) }
  }
  function uploadFiles(files) {
    if (!canUpload || !files.length || busy || loading || opened || modal) return
    setSelection(null)
    setSearch('')
    upload(files, maxBytes, route, album)
  }
  function content() {
    if (route === 'settings') return <Settings {...{ config, apply, photos, session, music, setMusic, logo, notify }} setLogo={setLogoFile}/>
    if (locked) return <PrivateGate lock={config.visualLock} unlock={() => setUnlocked(true)} back={() => go('all')}/>
    if (loading) return <div className="center"><LoaderCircle className="animate-spin"/>正在读取图库…</div>
    if (error) return <div role="alert" className="center"><CircleAlert/>{error}
      <button className="secondary" onClick={refresh}>重新加载</button></div>
    if (!list.length) return <Empty {...{ route, album, search }} clear={() => setSearch('')} first={!counts.all}
      upload={() => fileInput.current.click()} limit={+(maxBytes / 1048576).toFixed(1)}/>
    if (route === 'map') return <MapView photos={list} onPick={choose}/>
    if (showWall) return <Wall photos={list} onPick={choose}/>
    return <Grid photos={list} onPick={choose} selecting={!!selection} {...{ selected, vault, order, opened, search }}
      gridSize={config.gridSize} covers={config.showHighlights ? covers : []}/>
  }
  return <div className={'shell ' + (vault ? 'dark vault' : config.theme)} style={{ '--vault-color': config.vaultColor }}
    data-covered={covered && protectedView || undefined}
    onDragOver={e => {
      if (!e.dataTransfer.types.includes('Files')) return
      e.preventDefault()
      if (canUpload && !covered && !busy && !opened && !modal) setDragging(true)
    }}
    onDragLeave={e => { if (!e.relatedTarget) setDragging(false) }}
    onDrop={e => { e.preventDefault(); setDragging(false); if (!covered) uploadFiles(e.dataTransfer.files) }}>
    {!vault && wallpaper && <div className="backdrop" style={{ opacity: 1 - config.bgOpacity }}>
      <img alt="" src={wallpaper.cover || wallpaper.url} style={{ filter: 'blur(' + config.blurLevel + 'px)' }}/>
    </div>}
    {config.enableSakura && <SakuraEffect config={config} paused={!!detail || !!modal || locked || covered}/>}
    <Sidebar {...{ route, go, albums, counts, logo, config }} open={sidebar} toggle={() => setSidebar(!sidebar)} create={() => setModal('album')}/>
    <main className="relative flex min-w-0 flex-1 flex-col">
      <header className="toolbar">
        <IconButton label="切换侧栏" icon={PanelLeft} aria-expanded={sidebar} onClick={() => setSidebar(!sidebar)}/>
        <h1 title={title} className="min-w-0 truncate text-lg font-semibold md:text-xl">{title}</h1>
        {album && <IconButton icon={Edit3} label="重命名相册" onClick={() => setModal('rename')}/>}
        <span className="grow"/>
        {isGallery && <div className="searchbox"><Search/>
          <input ref={searchBox} type="search" placeholder="搜索描述、相册、日期和相机" value={search}
            onChange={e => { setSearch(e.target.value); setSelection(null) }} aria-label="搜索此视图" aria-keyshortcuts="/"/>
          {!search && <kbd aria-hidden="true">/</kbd>}
        </div>}
        {canUpload && <button className="primary" disabled={busy || loading} onClick={() => fileInput.current.click()}
          title="上传原件，可能含 EXIF 与 GPS 坐标" aria-label="上传照片或视频"><CloudUpload/><span className="hidden sm:inline">上传</span></button>}
        <input ref={fileInput} type="file" multiple aria-label="选择照片或视频" hidden accept={mediaTypes.join(',')}
          onChange={e => { uploadFiles([...e.target.files]); e.target.value = '' }}/>
        <IconButton label="退出登录" icon={LogOut} disabled={busy} onClick={logout}/>
      </header>
      {isGallery && <div className="subbar">
        <span className="muted text-sm tabular-nums">{list.length} 项</span>
        <IconButton label="刷新图库" icon={RefreshCw} onClick={refresh} disabled={busy || loading}/>
        {selection && <span className="selection-tip">按住 Shift 连选 · Esc 退出</span>}
        {privateView && <>
          <button className="link text-xs!" onClick={() => go(trash ? 'private' : 'privateTrash')}>
            <ArchiveRestore/>{trash ? '返回隐私空间' : '最近删除'}</button>
          {config.visualLock && <IconButton label="立即锁定" icon={LockKeyhole} onClick={() => { setSelection(null); setUnlocked(false) }}/>}
        </>}
        <span className="grow"/>
        {covers.length > 0 && <IconButton icon={PhotoIcon} active={config.showHighlights}
          label={config.showHighlights ? '收起收藏回顾' : '显示收藏回顾'} aria-pressed={config.showHighlights}
          onClick={() => apply({ showHighlights: !config.showHighlights })}/>}
        {regularGrid && !selection && <div role="group" className="grid-sizes" aria-label="缩略图大小">
          {sizes.map(([size, label, icon]) => <IconButton key={size} icon={icon} label={label + '视图'}
            active={size === config.gridSize} aria-pressed={size === config.gridSize}
            onClick={() => apply({ gridSize: size })}/>)}
        </div>}
        {album && !selection && <div className="flex">
          <IconButton label="时间线" icon={Grid2X2} active={!showWall} onClick={() => toggleView('grid')}/>
          <IconButton label="3D 照片墙" icon={Box} active={showWall} onClick={() => toggleView('3d')}/>
        </div>}
        {!showWall && route !== 'map' && <select aria-label="排序" className="sort" value={order} onChange={e => setOrder(e.target.value)}>
          <option value="upload_desc">上传最新</option><option value="upload_asc">上传最早</option><option value="capture_desc">拍摄最新</option>
        </select>}
        {route !== 'map' && <button className="link batch-toggle" disabled={busy || !list.length}
          aria-label={selection ? '取消选择' : '批量操作'} title={selection ? '取消选择' : '批量操作'}
          onClick={() => setSelection(selection ? null : new Set())}><ListChecks/><span>{selection ? '取消选择' : '批量操作'}</span></button>}
      </div>}
      {privateView && !locked && !config.visualLock && <div className="notice">隐私空间只在界面中隐藏文件。可在系统控制台开启本机视觉锁。</div>}
      <div key={route} className="relative min-h-0 flex-1">{content()}</div>
      {selection && !locked && <BatchBar {...{ selected, albums, change, trash, privateView }} photos={list} pending={busy}
        close={() => setSelection(null)}
        toggleAll={() => setSelection(new Set(selected.size === list.length ? [] : list.map(p => p.id)))}/>}
    </main>
    {music && !selection && <MusicPlayer file={music} close={() => setMusic(null)}/>}
    {modal && <AlbumDialog album={modal === 'rename' ? album : null} onClose={() => setModal('')} save={saveAlbum}/>}
    {detail && <Suspense fallback={<div className="toast">加载影像…</div>}>
      <Detail photo={detail} photos={viewer} {...{ change, busy, albums, vault, navigate }}
        index={detailIndex} total={viewer.length} full={detailFull} setFull={setDetailFull}
        multiple={viewer.length > 1} aiEnabled={session.aiEnabled} close={() => { setOpened(null); setSequence(null) }}/>
    </Suspense>}
    {covered && protectedView && <PrivacyCurtain lock={config.visualLock} unlock={() => setCovered(false)} back={() => {
      if (!opened || window.confirm('返回图库会关闭当前影像并放弃未保存的内容，继续吗？')) go('all')
    }}/>}
    {dragging && <div className="drop"><CloudUpload size={42}/>松开以上传原件到{title}</div>}
    {(toast || progress) && <div className="toast surface" role={toast?.error ? 'alert' : 'status'}>
      {progress ? <LoaderCircle className="animate-spin"/> : toast.error ? <CircleAlert className="danger"/> : <CheckCircle className="text-accent"/>}
      {progress ? <>
        <span>{progress.action} {progress.current} / {progress.total}</span>
        {progress.current < progress.total && <button className="link" disabled={progress.stopping} onClick={stopBatch}>
          {progress.stopping ? '即将停止' : '本项完成后停止'}</button>}
      </> : toast.message}
      {!progress && <IconButton icon={X} label="关闭通知" onClick={() => setToast(null)}/>}
    </div>}
  </div>
}
