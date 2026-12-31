import { ArchiveRestore, Box, Camera, CreditCard, Diamond, Film, Folder, FolderPlus, Heart, Images,
  LockKeyhole, Map, PawPrint, Settings2, Shield, Trash2, Users, X } from 'lucide-react'
import { smartAlbums } from './gallery.js'
import { IconButton } from './ui.jsx'
import blossom from './sakura.svg'

export const pages = {
  all: ['时间线图库', Images], map: ['世界足迹', Map], favorites: ['我的收藏', Heart],
  images: ['照片', Camera], videos: ['视频录像', Film], smart_people: [smartAlbums.smart_people.name, Users],
  smart_pets: [smartAlbums.smart_pets.name, PawPrint], smart_documents: [smartAlbums.smart_documents.name, CreditCard],
  private: ['隐私空间', LockKeyhole], privateTrash: ['隐私空间 · 最近删除', ArchiveRestore],
  trash: ['最近删除', Trash2], settings: ['系统控制台', Settings2]
}

export default function Sidebar({ route, go, open, toggle, config, albums, create, counts, logo }) {
  function link(id, name, Icon, count) {
    const active = id === route || (id === 'private' && route === 'privateTrash')
    return <button key={id} className={'nav-item' + (active ? ' current' : '') + (id === 'vault' ? ' vault-nav' : '')}
      onClick={() => go(id)} aria-current={active ? 'page' : undefined}>
      <Icon/><span className="truncate">{name}</span>
      {count !== undefined && <span className="muted ml-auto text-xs tabular-nums">{count}</span>}
    </button>
  }
  const page = id => link(id, ...pages[id], counts[id])
  return <>
    {open && <button className="fixed inset-0 z-30 bg-black/50 md:hidden" onClick={toggle} aria-label="关闭侧栏"/>}
    <aside className={'sidebar ' + (open ? 'opened' : '')} inert={!open}>
      <div className="flex h-[76px] shrink-0 items-center justify-between px-5">
        <div className="brand">{logo ? <img className={'size-8 object-cover ' + config.appIconShape} src={logo} alt=""/>
          : config.appIconText ? <span className={'custom-icon ' + config.appIconShape}>{config.appIconText}</span>
            : <img width="31" height="31" src={blossom} alt=""/>}Sakura<span className="brand-gallery">Gallery</span></div>
        <IconButton label="关闭侧栏" icon={X} onClick={toggle} className="md:hidden!"/>
      </div>
      <nav className="min-h-0 flex-1 space-y-0.5 overflow-y-auto px-3 pb-5">
        {['all', 'map', 'favorites', 'images', 'videos'].map(page)}
        <h3 className="nav-label">智能分类</h3>
        {Object.keys(smartAlbums).map(page)}
        {link('vault', config.vaultName, Diamond, counts.vault)}
        <div className="nav-label flex items-center justify-between">我的相册
          <IconButton icon={FolderPlus} label="新建相册" onClick={create} className="size-7!"/>
        </div>
        {albums.map(a => link(a.id, a.name, a.viewType === '3d' ? Box : Folder, counts[a.id] || 0))}
        <h3 className="nav-label flex items-center gap-2"><Shield size={13}/>空间与安全</h3>
        {['private', 'trash'].map(page)}
      </nav>
      <footer className="border-t border-line p-3">{page('settings')}</footer>
    </aside>
  </>
}
