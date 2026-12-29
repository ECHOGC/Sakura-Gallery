import { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { isVideo, locationOf } from './gallery.js'

export default function TileMap({ photos, onPick, initial, pair, choose }) {
  const box = useRef(null)
  const mapRef = useRef(null)
  const marker = useRef(null)
  const callbacks = useRef({ choose, onPick })
  const [failed, setFailed] = useState(false)
  useEffect(() => { callbacks.current = { choose, onPick } }, [choose, onPick])

  useEffect(() => {
    const map = mapRef.current = L.map(box.current, { attributionControl: false }).setView(initial || [20, 0], initial ? 12 : 2)
    const tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19, noWrap: true, referrerPolicy: 'strict-origin-when-cross-origin'
    })
    tiles.on('tileerror', () => setFailed(true)).addTo(map)
    if (photos) {
      const bounds = []
      for (const p of photos) {
        const pos = locationOf(p.meta)
        if (!pos) continue
        const icon = document.createElement(isVideo(p) ? 'span' : 'img')
        if (isVideo(p)) icon.textContent = '▶'
        else { icon.src = p.url; icon.alt = ''; icon.loading = 'lazy' }
        L.marker(pos, {
          icon: L.divIcon({ html: icon, className: 'map-photo', iconSize: [42, 42], iconAnchor: [21, 42] }),
          title: '查看照片'
        }).addTo(map).on('click', () => callbacks.current.onPick(p.id))
        bounds.push(pos)
      }
      if (bounds.length) map.fitBounds(bounds, { padding: [35, 50], maxZoom: 13 })
    } else {
      map.on('click', e => callbacks.current.choose(e.latlng.lat, e.latlng.wrap().lng))
    }
    const observer = new ResizeObserver(() => map.invalidateSize())
    observer.observe(box.current)
    return () => {
      observer.disconnect()
      map.remove()
      mapRef.current = null
      marker.current = null
    }
  }, [photos])
  useEffect(() => {
    if (photos || !mapRef.current) return
    marker.current?.remove()
    if (pair) marker.current = L.circleMarker(pair, { radius: 8, color: '#f93272', fillOpacity: 0.8 }).addTo(mapRef.current)
  }, [pair, photos])
  return <div>
    <div className="relative isolate overflow-hidden rounded-xl">
      <div ref={box} className={photos ? 'h-[50dvh] min-h-60' : 'h-52'}/>
      <a className="absolute right-0 bottom-0 z-[1000] bg-white/95 px-2 text-[11px] text-blue-900"
        href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap contributors</a>
    </div>
    {failed && <p className="error">部分地图瓦片暂时不可用，可以直接使用坐标。</p>}
  </div>
}
