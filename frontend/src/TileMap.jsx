import { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { isVideo, locationOf } from './gallery.js'
import { clusterPoints } from './clusters.js'

export default function TileMap({ photos, onPick, onGroup, initial, pair, choose }) {
  const box = useRef(null)
  const mapRef = useRef(null)
  const marker = useRef(null)
  const callbacks = useRef({ choose, onPick, onGroup })
  const [failed, setFailed] = useState(false)
  useEffect(() => { callbacks.current = { choose, onPick, onGroup } }, [choose, onPick, onGroup])

  useEffect(() => {
    const map = mapRef.current = L.map(box.current, { attributionControl: false }).setView(initial || [20, 0], initial ? 12 : 2)
    const tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19, noWrap: true, referrerPolicy: 'strict-origin-when-cross-origin'
    })
    tiles.on('tileerror', () => setFailed(true)).addTo(map)
    if (photos) {
      const points = photos.map(photo => ({ photo, pos: locationOf(photo.meta) })).filter(item => item.pos)
      if (points.length) map.fitBounds(points.map(p => p.pos), { padding: [35, 50], maxZoom: 13 })
      const markers = L.layerGroup().addTo(map)
      function update() {
        markers.clearLayers()
        const size = map.getSize()
        const cells = clusterPoints(points, pos => map.latLngToContainerPoint(pos), size.x, size.y)
        for (const group of cells) {
          const { photo, pos } = group[0]
          const many = group.length > 1
          const icon = document.createElement(many || isVideo(photo) ? 'span' : 'img')
          if (many) icon.textContent = String(group.length)
          else if (isVideo(photo)) icon.textContent = '▶'
          else { icon.src = photo.thumbnail || photo.url; icon.alt = ''; icon.loading = 'lazy' }
          const title = many ? '查看这里的 ' + group.length + ' 项' : '查看照片'
          L.marker(pos, {
            icon: L.divIcon({ html: icon, className: many ? 'map-photo map-group' : 'map-photo',
              iconSize: [42, 42], iconAnchor: [21, 42] }),
            title, alt: title
          }).addTo(markers).on('click', () => {
            if (many) callbacks.current.onGroup(group.map(p => p.photo))
            else callbacks.current.onPick(photo.id)
          })
        }
      }
      map.on('moveend resize', update)
      update()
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
