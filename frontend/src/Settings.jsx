import { useMemo, useState } from 'react'
import PageNav, { usePage } from './PageNav.jsx'
import { Diamond, Flower2, Image, LockKeyhole, Music, ShieldCheck, Sparkles, X } from 'lucide-react'
import { isVideo } from './gallery.js'
import { checkPin, lockDigest } from './preferences.js'
import { Dialog, Thumb } from './ui.jsx'

function Range({ name, value, min, max, step, suffix = '', update }) {
  return <label className="block text-sm">
    <span className="flex items-center justify-between">{name}<span className="muted">{value}{suffix}</span></span>
    <input type="range" className="mt-2 w-full" min={min} max={max} step={step} value={value}
      onChange={e => update(Number(e.target.value))}/>
  </label>
}

function LockForm({ lock, save }) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(e) {
    e.preventDefault()
    const form = e.currentTarget
    const removing = e.nativeEvent.submitter?.value === 'remove'
    const value = form.elements.next.value
    setError('')
    setBusy(true)
    try {
      if (lock) await checkPin(form.elements.current.value, lock)
      if (!removing && !/^\d{4,12}$/.test(value)) throw Error('请输入 4 至 12 位数字')
      if (!removing && form.elements.confirmation.value !== value) throw Error('两次输入的 PIN 不一致')
      if (save(removing ? '' : await lockDigest(value))) form.reset()
    } catch (err) { setError(err.message) }
    finally { setBusy(false) }
  }
  return <form className="space-y-3" onSubmit={submit}>
    {lock && <input type="password" name="current" autoComplete="off" required aria-label="当前视觉锁 PIN" placeholder="当前视觉锁 PIN" className="field w-full"/>}
    <div className="grid gap-2 sm:grid-cols-2">
      <input type="password" name="next" inputMode="numeric" autoComplete="off" maxLength={12} aria-label="新 PIN" placeholder="新 PIN，4 至 12 位数字" className="field min-w-0"/>
      <input type="password" name="confirmation" inputMode="numeric" autoComplete="off" maxLength={12} aria-label="确认新 PIN" placeholder="再次输入新 PIN" className="field min-w-0"/>
    </div>
    {error && <p className="error" role="alert">{error}</p>}
    <div className="flex flex-wrap gap-3"><button disabled={busy} className="primary">{lock ? '更新视觉锁' : '开启视觉锁'}</button>
      {lock && <button value="remove" disabled={busy} className="secondary">移除视觉锁</button>}</div>
  </form>
}

export default function Settings({ config, apply, photos, session, music, setMusic, logo, setLogo, notify }) {
  const [picker, setPicker] = useState(false)
  const [vaultName, setVaultName] = useState(config.vaultName)
  const picks = useMemo(() => photos.filter(p => !p.meta.isPrivate && !p.meta.deletedAt && !isVideo(p)), [photos])
  const page = usePage(picks.length, 24)
  return <div className="scroll-area">
    <div className="settings">
      <section>
        <h2><Flower2/>个性化与外观</h2>
        <div className="flex flex-wrap items-center gap-3">
          <span className="mr-auto text-sm">色彩主题</span>
          <button aria-pressed={config.theme === 'dark'} className="secondary" onClick={() => apply({ theme: 'dark' })}>深空暗黑</button>
          <button aria-pressed={config.theme === 'light'} className="secondary" onClick={() => apply({ theme: 'light' })}>清新明亮</button>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <label className="grow text-sm">应用标志<input className="field mt-2 block w-full" placeholder="留空使用樱花" maxLength={4}
            value={config.appIconText} onChange={e => apply({ appIconText: e.target.value })}/></label>
          <label className="secondary cursor-pointer">本地图片
            <input className="sr-only" type="file" accept="image/png,image/webp,image/jpeg" onChange={e => {
              const file = e.target.files[0]
              if (!file) return
              if (['image/png','image/webp','image/jpeg'].includes(file.type)) setLogo(file)
              else notify('仅支持 PNG、WebP 和 JPEG 标志', true)
              e.target.value = ''
            }}/></label>
          {logo && <button className="secondary" onClick={() => setLogo(null)}>移除</button>}
          <select className="field" value={config.appIconShape} aria-label="标志边角" onChange={e => apply({ appIconShape: e.target.value })}>
            <option value="rounded-lg">圆角</option><option value="rounded-full">正圆</option>
          </select>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button className="secondary" onClick={() => setPicker(true)}><Image/>选择图库壁纸</button>
          {config.bgPhoto && <button className="link" onClick={() => apply({ bgPhoto: '' })}>移除壁纸</button>}
        </div>
        <div className="grid gap-5 sm:grid-cols-2">
          <Range name="遮罩浓度" min={0} max={100} value={Math.round(config.bgOpacity * 100)} suffix="%" step={5} update={v => apply({ bgOpacity: v / 100 })}/>
          <Range name="背景模糊" min={0} max={60} step={1} value={config.blurLevel} suffix=" px" update={v => apply({ blurLevel: v })}/>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <label className="mr-auto flex items-center gap-3 text-sm"><input type="checkbox" checked={config.enableSakura}
            onChange={e => apply({ enableSakura: e.target.checked })}/>飘落粒子</label>
          <select className="field" aria-label="粒子外观" value={config.sakuraType} onChange={e => apply({ sakuraType: e.target.value })}>
            <option value="realistic">樱花花瓣</option><option value="simple">简约花瓣</option><option value="snow">雪花</option>
          </select>
        </div>
        {config.enableSakura && <Range name="飘落速度" min={0.1} max={3} step={0.1} suffix="×" value={config.sakuraSpeed} update={v => apply({ sakuraSpeed: v })}/>}
        <p>本地标志图片仅本次使用。壁纸只能从普通图库选择，启用后登录即可见。</p>
      </section>
      <section>
        <h2><Diamond/>典藏与音乐</h2>
        <div className="flex flex-wrap items-end gap-3">
          <label className="grow text-sm">收藏室名称<input className="field mt-2 block w-full" maxLength={40}
            value={vaultName} onChange={e => setVaultName(e.target.value)}/></label>
          <button className="secondary" disabled={!vaultName.trim()} onClick={() => { if (apply({ vaultName: vaultName.trim() })) notify('已更新收藏室名称') }}>保存</button>
          <label className="text-sm">光效<input type="color" className="mt-2 block h-10 w-14" value={config.vaultColor}
            onChange={e => apply({ vaultColor: e.target.value })}/></label>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <label className="secondary cursor-pointer"><Music/>{music ? '更换音乐' : '选择本地音乐'}
            <input type="file" accept="audio/*" className="sr-only" onChange={e => {
              const file = e.target.files[0]
              if (file?.type.startsWith('audio/')) setMusic(file)
              else if (file) notify('请选择音频文件', true)
              e.target.value = ''
            }}/></label>
          {music && <button className="link" onClick={() => setMusic(null)}><X/>移除</button>}
        </div>
        <p>通过本机播放器手动播放，音频不会上传，关闭页面后失效。</p>
      </section>
      <section>
        <h2><LockKeyhole/>隐私空间 · 本机视觉锁</h2>
        <p>切到后台或离开隐私空间时重新上锁。切回原标签页可用 PIN 继续编辑。视觉锁仅遮挡本机界面，不加密照片。其他已登录设备和直接访问接口的用户仍可查看原件。请使用 HTTPS 或 localhost 设置。</p>
        <LockForm lock={config.visualLock} save={visualLock => {
          const ok = apply({ visualLock })
          if (ok) notify(visualLock ? '已设置本机视觉锁' : '已移除本机视觉锁')
          return ok
        }}/>
      </section>
      <section>
        <h2><ShieldCheck/>文件与隐私</h2>
        <p>上传的是原始文件，可能包含 EXIF、GPS 和设备信息。照片、视频及描述由图库服务器保存。位置标记只更新图库记录，不更改原件。</p>
        <p>相册名称、界面偏好和视觉锁校验值保存在此浏览器。清理站点数据会移除这些本机设置。</p>
        <p>地图默认离线。每次开启在线底图前，都会请你确认是否连接 OpenStreetMap。</p>
        <h2><Sparkles/>AI 描述 · {session.aiEnabled ? '可按需使用' : '服务端未启用'}</h2>
        <p>上传时不会自动调用 AI。仅在照片详情里确认发送后，服务器才会将去掉 EXIF 的缩略图交给配置的 AI 提供商。请留意画面本身的敏感信息。</p>
      </section>
    </div>
    {picker && <Dialog title="选择图库壁纸" onClose={() => setPicker(false)}>
      {!picks.length && <p className="muted">普通图库中暂无照片。</p>}
      <PageNav page={page} label="图库壁纸"/>
      <div key={page.current} className="grid max-h-96 grid-cols-3 gap-2 overflow-y-auto">{picks.slice(page.start, page.end).map((p, i) => <button key={p.id}
        className="aspect-square overflow-hidden rounded-lg" aria-label={'设为背景 ' + (page.start + i + 1)}
        onClick={() => { if (apply({ bgPhoto: p.id })) setPicker(false) }}><Thumb photo={p}/></button>)}</div>
    </Dialog>}
  </div>
}
