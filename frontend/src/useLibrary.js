import { useEffect, useRef, useState } from 'react'
import { api } from './api.js'
import { uploadRecord } from './files.js'

export function useLibrary(notify) {
  const [photos, setPhotos] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [progress, setProgress] = useState('')
  const active = useRef(null)
  const stopRequested = useRef(false)

  // A write may already have committed when a request is aborted. Stop at
  // record boundaries so the results on screen match the server's replies.
  function stopBatch() {
    stopRequested.current = true
    setProgress(p => p && { ...p, stopping: true })
  }

  async function refresh() {
    if (active.current) return
    const ac = active.current = new AbortController()
    setLoading(true)
    setError('')
    try {
      const { photos, skipped } = await api.photos(ac.signal)
      if (ac.signal.aborted) return
      setPhotos(photos)
      if (skipped) notify('有 ' + skipped + ' 条记录的编号不兼容，已保留原数据。请参阅迁移指南。', true)
    } catch (e) {
      if (!ac.signal.aborted) setError(e.message)
    } finally {
      active.current = null
      setLoading(false)
    }
  }

  useEffect(() => {
    refresh()
    return () => active.current?.abort()
  }, [])

  // Stream one file at a time to keep memory bounded for video imports.
  // Commit a change in the UI only after the corresponding server write.
  async function run(items, action, write, onSuccess, onError) {
    if (active.current || !items.length) return false
    const ac = active.current = new AbortController()
    stopRequested.current = false
    let failed = 0
    let reason = ''
    const results = []
    try {
      for (const [index, item] of items.entries()) {
        if (ac.signal.aborted) return false
        if (stopRequested.current) break
        setProgress({ action, current: index + 1, total: items.length })
        try {
          const result = await write(item, ac.signal)
          if (ac.signal.aborted) return false
          results.push(result)
        } catch (e) {
          if (ac.signal.aborted) return false
          failed++
          reason ||= e.message
          onError?.(e)
        }
      }
      const skipped = items.length - failed - results.length
      onSuccess(results)
      if (skipped) {
        notify('已停止' + action + '。完成 ' + results.length + ' 项，未处理 ' + skipped + ' 项。' +
          (failed ? '失败 ' + failed + ' 项。' + reason : ''), !!failed)
        return false
      }
      if (failed) notify(items.length === 1 ? reason : '完成 ' + results.length + ' 项，失败 ' + failed + ' 项。' + reason, true)
      else notify('已' + action + (items.length > 1 ? ' ' + items.length + ' 项' : ''))
      return failed === 0
    } finally {
      active.current = null
      setProgress('')
    }
  }

  function upload(files, max, route, album) {
    return run([...files], '上传', async (file, signal) => {
      const data = await uploadRecord(file, max, route, album)
      return api.upload(data, signal)
    }, added => setPhotos(prev => [...added.reverse(), ...prev]))
  }

  function change(ids, action, edit, onError) {
    if (!edit && !window.confirm('永久删除选中的 ' + ids.length + ' 个文件？原件将从服务器删除，无法撤销。')) {
      return Promise.resolve(false)
    }
    const index = new Map(photos.map(p => [p.id, p]))
    return run(ids, action, async (id, signal) => {
      const photo = index.get(id)
      if (!photo) throw Error('文件不存在，请刷新')
      if (!edit) {
        if (!photo.meta.deletedAt) throw Error('请先移入回收站')
        await api.remove(id, signal, photo.revision)
        return [id, null]
      }
      const meta = { ...photo.meta, ...edit(photo.meta) }
      const result = await api.update(id, meta, signal, photo.revision)
      return [id, { ...photo, meta, revision: result?.revision }]
    }, entries => {
      const updates = new Map(entries)
      if (!updates.size) return
      setPhotos(prev => prev.map(p => updates.has(p.id) ? updates.get(p.id) : p).filter(Boolean))
    }, onError)
  }

  return { photos, loading, error, progress, refresh, upload, change, stopBatch }
}
