import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ArrowRight, LoaderCircle, LockKeyhole, RefreshCw } from 'lucide-react'
import { api } from './api.js'
import { loadSettings } from './preferences.js'
import Gallery from './Gallery.jsx'
import blossom from './sakura.svg'
import './style.css'

function Login({ checking, retry, message, onLogin }) {
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  async function submit(event) {
    event.preventDefault()
    if (pending) return
    const field = event.currentTarget.elements.password
    setError('')
    setPending(true)
    try {
      const data = await api.login(field.value)
      field.value = ''
      if (!data?.authenticated) throw Error('登录密码不正确')
      await onLogin(data)
    } catch (e) {
      setError(e.message)
      field.focus()
    } finally { setPending(false) }
  }
  return <main className="login dark">
    <section className="login-card">
      <div className="landscape" aria-hidden="true">
        <div className="moon"/>
        <div className="mountains far"/><div className="mountains near"/>
        <div className="petals">{Array.from({ length: 24 }, (_, i) =>
          <i key={i} style={{ top: (i * 29 % 83) + '%', left: (i * 19 % 99) + '%', transform: 'rotate(' + 133 * i + 'deg) scale(' + (0.42 + i % 4 * 0.23) + ')' }}/>)}</div>
        <div className="absolute bottom-10 left-10 hidden md:block">
          <div className="text-[11px] font-semibold tracking-[.34em] text-rose-100/85">SAKURA GALLERY</div>
          <div className="mt-2 font-serif text-2xl tracking-[.12em]">留住光影，也留住四季。</div>
        </div>
      </div>
      <div className="flex flex-col justify-center px-7 py-9 md:p-12">
        <div className="brand"><img width="36" height="36" src={blossom} alt=""/>Sakura<span>+</span></div>
        <h1 className="mt-9 text-2xl font-bold tracking-wide">欢迎回到影像馆</h1>
        <p className="muted mt-2 text-sm">登录后查看并整理你的照片和视频。</p>
        {checking ? <div className="flex items-center gap-2 py-8 text-sm"><LoaderCircle className="animate-spin"/>正在连接图库…</div>
          : retry ? <button className="primary mt-7" onClick={retry}><RefreshCw/>重新连接</button>
          : <form onSubmit={submit} className="mt-7 space-y-4">
            <label className="block text-sm">图库密码
              <span className="relative mt-2 block"><LockKeyhole className="muted absolute top-3.5 left-3.5"/>
                <input required type="password" name="password" autoComplete="current-password"
                  className="field h-12 w-full pl-11!" placeholder="输入登录密码" disabled={pending} />
              </span>
            </label>
            <button disabled={pending} className="primary h-12 w-full">{pending ? '正在登录…' : '进入图库'}<ArrowRight/></button>
          </form>}
        {(error || message) && <div role="alert" className="mt-4 text-sm text-rose-300">{error || message}</div>}
      </div>
    </section>
  </main>
}

function App() {
  const [state, setState] = useState({ checking: true })
  const [attempt, setAttempt] = useState(0)
  const channel = useRef(null)
  const generation = useRef(0)

  function logout() {
    generation.current++
    setState({})
    channel.current?.postMessage('logout')
  }

  async function accept(session, signal) {
    const ticket = generation.current
    const prefs = await loadSettings()
    if (!signal?.aborted && ticket === generation.current) setState({ session, prefs })
  }

  useEffect(() => {
    const ac = new AbortController()
    setState({ checking: true })
    api.session(ac.signal).then(data => {
      if (ac.signal.aborted) return
      if (data?.authenticated) return accept(data, ac.signal)
      setState({})
    }).catch(error => {
      if (!ac.signal.aborted) setState({ message: error.message, failed: true })
    })
    const expire = () => {
      generation.current++
      ac.abort()
      setState({ message: '登录已结束，请重新登录' })
    }
    // Never send a cookie, a password or the user's library to another tab.
    try {
      channel.current = new BroadcastChannel('sakura-gallery-session')
      channel.current.onmessage = event => { if (event.data === 'logout') expire() }
    } catch { /* Storage isolation can disable cross-tab messaging. */ }
    const restore = event => {
      if (!event.persisted) return
      expire()
      setState({ checking: true })
      setAttempt(n => n + 1)
    }
    window.addEventListener('pageshow', restore)
    window.addEventListener('session-expired', expire)
    return () => {
      ac.abort()
      channel.current?.close()
      channel.current = null
      window.removeEventListener('pageshow', restore)
      window.removeEventListener('session-expired', expire)
    }
  }, [attempt])

  if (state.session) return <Gallery session={state.session} initialSettings={state.prefs} onLogout={logout}/>
  return <Login checking={state.checking} message={state.message}
    retry={state.failed ? () => setAttempt(n => n + 1) : null} onLogin={accept}/>
}

createRoot(document.getElementById('root')).render(<App/>)
