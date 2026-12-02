'use client'

/**
 * Employee location: pin it on the map, or enter / paste the latitude and longitude.
 * Replaces the old "Location upload" PDF (an older PDF on file is still shown).
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { googleMapsUrl, locationPickerHtml, parseLatLngText, validLatLng, type LatLng } from '@/lib/latLng'

type Props = {
  latitude: string
  longitude: string
  onChange: (latitude: string, longitude: string) => void
  required?: boolean
}

export default function LocationPicker({ latitude, longitude, onChange, required }: Props) {
  const [mode, setMode] = useState<'map' | 'manual'>('map')
  const [paste, setPaste] = useState('')
  const [note, setNote] = useState<string | null>(null)
  const frame = useRef<HTMLIFrameElement>(null)
  const point = validLatLng(latitude, longitude)
  // The map page is built once per opening so dragging the pin does not reload it.
  const [mapStart, setMapStart] = useState<LatLng | null>(point)
  const html = useMemo(() => locationPickerHtml(mapStart), [mapStart])

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (!frame.current || e.source !== frame.current.contentWindow) return
      try {
        const d = typeof e.data === 'string' ? JSON.parse(e.data) : e.data
        if (d?.type === 'pick') {
          const p = validLatLng(d.latitude, d.longitude)
          if (p) onChange(String(p.latitude), String(p.longitude))
        }
      } catch {
        /* not ours */
      }
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [onChange])

  const goTo = (p: LatLng) => {
    onChange(String(p.latitude), String(p.longitude))
    frame.current?.contentWindow?.postMessage(JSON.stringify({ type: 'goto', ...p }), '*')
  }

  const useCurrent = () => {
    setNote(null)
    if (!navigator.geolocation) return setNote('This browser cannot read the current location.')
    navigator.geolocation.getCurrentPosition(
      (pos) => goTo({ latitude: Math.round(pos.coords.latitude * 1e6) / 1e6, longitude: Math.round(pos.coords.longitude * 1e6) / 1e6 }),
      () => setNote('Could not read the current location. Allow location access or pin it on the map.'),
      { enableHighAccuracy: true, timeout: 15000 },
    )
  }

  const tab = (key: 'map' | 'manual', label: string) => (
    <button
      type="button"
      onClick={() => {
        setMode(key)
        if (key === 'map') setMapStart(validLatLng(latitude, longitude))
      }}
      className={`flex-1 rounded-md px-3 py-1.5 text-sm font-medium ${mode === key ? 'bg-white shadow text-blue-700' : 'text-neutral-600'}`}
    >
      {label}
    </button>
  )

  return (
    <div className="space-y-2">
      <Label>Location{required ? ' *' : ''}</Label>
      <div className="flex gap-1 rounded-lg bg-neutral-100 p-1">
        {tab('map', 'Pin on map')}
        {tab('manual', 'Enter latitude & longitude')}
      </div>

      {mode === 'map' ? (
        <div className="space-y-2">
          <div className="h-64 overflow-hidden rounded-lg border">
            <iframe ref={frame} title="Pick location" srcDoc={html} className="h-full w-full border-0" />
          </div>
          <button type="button" onClick={useCurrent} className="text-sm font-medium text-blue-700 hover:underline">
            Use my current location
          </button>
        </div>
      ) : (
        <div className="space-y-2">
          <div className="grid grid-cols-2 gap-2">
            <Input className="bg-white" inputMode="decimal" placeholder="Latitude e.g. 17.440081" value={latitude} onChange={(e) => onChange(e.target.value.trim(), longitude)} />
            <Input className="bg-white" inputMode="decimal" placeholder="Longitude e.g. 78.348915" value={longitude} onChange={(e) => onChange(latitude, e.target.value.trim())} />
          </div>
          <Input
            className="bg-white"
            placeholder="Or paste &quot;17.44, 78.34&quot; or a Google Maps link"
            value={paste}
            onChange={(e) => {
              const text = e.target.value
              setPaste(text)
              const p = parseLatLngText(text)
              setNote(text && !p ? 'Could not find a latitude and longitude in that text.' : null)
              if (p) onChange(String(p.latitude), String(p.longitude))
            }}
          />
        </div>
      )}

      <p className="text-xs text-neutral-500">
        {point ? (
          <>
            Selected: {point.latitude}, {point.longitude} ·{' '}
            <a href={googleMapsUrl(point)} target="_blank" rel="noreferrer" className="text-blue-700 hover:underline">
              Open in Google Maps
            </a>
          </>
        ) : latitude || longitude ? (
          'Enter a valid latitude (-90 to 90) and longitude (-180 to 180).'
        ) : (
          'No location selected yet.'
        )}
      </p>
      {note ? <p className="text-xs text-red-600">{note}</p> : null}
    </div>
  )
}
