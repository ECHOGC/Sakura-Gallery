import { useLayoutEffect, useRef, useState } from 'react'
import { ArchiveRestore, CheckCheck, Diamond, FolderPlus, LockKeyhole, LockKeyholeOpen, Trash2, X } from 'lucide-react'
import { checkPin } from './preferences.js'
import { Dialog, IconButton } from './ui.jsx'

export function AlbumDialog({ album, onClose, save }) {
  const [name, setName] = useState(album?.name || '')
  return <Dialog title={album ? '重命名相册' : '新建相册'} onClose={onClose}>
    <form onSubmit={e => { e.preventDefault(); if (name.trim()) save(name.trim()) }} className="space-y-4">
      <input className="field w-full" placeholder="相册名称" aria-label="相册名称" required maxLength={60}
        autoFocus value={name} onChange={e => setName(e.target.value)}/>
      <p className="muted text-sm">名称和展示方式保存在此浏览器。照片与相册的关联保存在服务器。</p>
      <div className="flex justify-end gap-2"><button type="button" className="secondary" onClick={onClose}>取消</button>
        <button className="primary" disabled={!name.trim()}>{album ? '保存' : '创建相册'}</button></div>
    </form>
  </Dialog>
}

export function PrivateGate({ lock, unlock, back }) {
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  async function submit(e) {
    e.preventDefault()
    if (pending) return
    const form = e.currentTarget
    const pin = form.elements.pin.value
    form.reset()
    setPending(true)
    try {
      await checkPin(pin, lock)
      if (form.isConnected && !document.hidden) unlock()
    } catch (err) { setError(err.message) }
    finally { setPending(false) }
  }
  return <div className="grid h-full place-items-center px-5">
    <form className="surface w-full max-w-sm space-y-4 rounded-3xl p-7 text-center" onSubmit={submit}>
      <LockKeyhole className="mx-auto text-accent" size={32}/>
      <h2 className="text-xl font-bold">隐私空间已锁定</h2>
      <p className="muted text-sm">本机 PIN 仅用于遮挡界面，文件未加密。</p>
      <input type="password" name="pin" autoComplete="off" required autoFocus className="field w-full text-center"
        placeholder="输入视觉锁 PIN" aria-label="视觉锁 PIN"/>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="flex justify-center gap-3"><button className="secondary" type="button" onClick={back}>返回图库</button>
        <button disabled={pending} className="primary">解锁</button></div>
    </form>
  </div>
}

// Keep drafts alive behind an opaque, non-dismissible native modal. This is a
// local screen curtain and cannot add a second access boundary to the API.
export function PrivacyCurtain(props) {
  const ref = useRef(null)
  useLayoutEffect(() => {
    const dialog = ref.current
    dialog.showModal()
    dialog.querySelector('input')?.focus()
    return () => dialog.close()
  }, [])
  return <dialog ref={ref} className="privacy-curtain" aria-label="重新解锁隐私空间" onCancel={e => e.preventDefault()}>
    <PrivateGate {...props}/>
  </dialog>
}

export function BatchBar({ selected, photos, albums, close, change, toggleAll, privateView, trash, pending }) {
  const [menu, setMenu] = useState(false)
  const allVault = photos.every(p => !selected.has(p.id) || p.meta.inVault)
  async function run(action, edit) {
    const ok = await change([...selected], action, edit)
    if (ok || selected.size > 1) close()
  }
  return <div className="batch surface">
    <button onClick={toggleAll} disabled={pending} className="link"><CheckCheck/>{selected.size === photos.length ? '取消全选' : '全选'}</button>
    <span className="muted text-sm">已选 {selected.size} 项</span>
    {selected.size > 0 && (trash ? <>
      <button disabled={pending} className="link" onClick={() => run('恢复', () => ({ deletedAt: null }))}><ArchiveRestore/>恢复</button>
      <button disabled={pending} className="link danger" onClick={() => run('永久删除')}><Trash2/>永久删除</button>
    </> : <>
      <button className="link" disabled={pending} onClick={() => setMenu(true)}><FolderPlus/>加入相册</button>
      <button className="link" disabled={pending} onClick={() => run(allVault ? '移出典藏' : '加入典藏', () => ({ inVault: !allVault }))}>
        <Diamond/>{allVault ? '移出典藏' : '典藏'}</button>
      <button className="link" disabled={pending} onClick={() => run(privateView ? '移回图库' : '移入隐私空间', () => ({ isPrivate: !privateView }))}>
        {privateView ? <LockKeyholeOpen/> : <LockKeyhole/>}{privateView ? '移回图库' : '移入隐私空间'}</button>
      <button disabled={pending} className="link danger" onClick={() => run('移至最近删除', () => ({ deletedAt: Date.now() }))}><Trash2/>删除</button>
    </>)}
    <IconButton label="退出批量操作" icon={X} onClick={close} disabled={pending}/>
    {menu && <Dialog title="加入相册" onClose={() => setMenu(false)}>
      <div className="max-h-64 overflow-y-auto">{albums.map(a => <button className="nav-item" key={a.id} onClick={() => {
        setMenu(false)
        run('加入相册', m => ({ albums: [...new Set([...m.albums, a.id])] }))
      }}><FolderPlus/><span className="truncate">{a.name}</span></button>)}</div>
    </Dialog>}
  </div>
}
