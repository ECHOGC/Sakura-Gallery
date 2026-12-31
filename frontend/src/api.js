import { normalizePhoto, photoId } from './gallery.js'

async function request(path, method = 'GET', body, signal, revision) {
  let response
  const headers = body ? { 'Content-Type': 'application/json' } : {}
  if (revision) headers['If-Match'] = '"' + revision + '"'
  try {
    response = await fetch('/api/' + path, {
      method, signal, mode: 'same-origin', credentials: 'same-origin', redirect: 'error', cache: 'no-store',
      headers,
      body: body ? JSON.stringify(body) : undefined
    })
  } catch (error) {
    if (error.name === 'AbortError') throw error
    throw Error('无法连接图库服务器，请检查网络后重试')
  }
  if (!response.ok) {
    if (response.status === 401 && path !== 'session') window.dispatchEvent(new Event('session-expired'))
    const messages = {
      400: '文件或请求格式不正确', 401: path === 'session' ? '登录密码不正确' : '登录已过期，请重新登录',
      403: '访问被拒绝，请检查访问地址', 404: '找不到文件或服务', 409: '文件已存在或已被修改，请刷新',
      412: '其他窗口已修改这张照片。本次操作未写入，请刷新图库后再试。',
      413: '文件超出服务器大小限制', 415: '不支持这种文件格式', 429: '请求过于频繁，请稍后重试',
      502: 'AI 服务暂时不可用，请稍后重试', 503: '服务暂未启用，请检查服务端配置'
    }
    throw Object.assign(Error(messages[response.status] || '服务器处理失败，请稍后重试'), { status: response.status })
  }
  if (response.status === 204) return null
  try { return await response.json() } catch { throw Error('服务器响应格式异常') }
}

export const api = {
  session: signal => request('session', 'GET', undefined, signal),
  login: password => request('session', 'POST', { password }),
  logout: () => request('session', 'DELETE'),
  async photos(signal) {
    const list = await request('photos', 'GET', undefined, signal)
    if (!Array.isArray(list)) throw Error('无法读取图库列表')
    // Old custom imports may contain identifiers that cannot be routed safely.
    // Leave those records in the database without hiding the rest of the gallery.
    const valid = list.filter(row => typeof row?.id === 'string' && photoId.test(row.id))
    return { photos: valid.map(normalizePhoto), skipped: list.length - valid.length }
  },
  async upload(data, signal) {
    return normalizePhoto(await request('photos', 'POST', data, signal))
  },
  update: (id, meta, signal, revision) => request('photos/' + encodeURIComponent(id), 'PUT', {
    analysis: JSON.stringify(meta), analyzing: false
  }, signal, revision),
  remove: (id, signal, revision) => request('photos/' + encodeURIComponent(id), 'DELETE', undefined, signal, revision),
  async describe(image, signal) {
    const { text } = await request('ai/describe', 'POST', { image }, signal)
    if (typeof text !== 'string' || !text.trim()) throw Error('AI 没有返回可用描述')
    return text.trim()
  }
}
