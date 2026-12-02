/**
 * Latitude / longitude helpers for the employee location (map pin or typed / pasted).
 * The app keeps a copy in mobile-view/src/lib/latLng.ts.
 */
export type LatLng = { latitude: number; longitude: number }

export function validLatLng(lat: unknown, lng: unknown): LatLng | null {
  if (lat === '' || lng === '' || lat == null || lng == null) return null
  const a = Number(String(lat).trim())
  const b = Number(String(lng).trim())
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null
  if (a < -90 || a > 90 || b < -180 || b > 180 || (a === 0 && b === 0)) return null
  return { latitude: Math.round(a * 1e6) / 1e6, longitude: Math.round(b * 1e6) / 1e6 }
}

/**
 * Reads a pasted location: "17.44, 78.34", "17.44 78.34", or a Google Maps link
 * (…/@17.44,78.34,15z, ?q=17.44,78.34, !3d17.44!4d78.34).
 */
export function parseLatLngText(text: string): LatLng | null {
  const s = String(text || '').trim()
  if (!s) return null
  const d3 = s.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/)
  if (d3) return validLatLng(d3[1], d3[2])
  const at = s.match(/@(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/)
  if (at) return validLatLng(at[1], at[2])
  const q = s.match(/[?&](?:q|query|ll|destination)=(-?\d+(?:\.\d+)?)(?:,|%2C)\s*(-?\d+(?:\.\d+)?)/i)
  if (q) return validLatLng(q[1], q[2])
  const pair = s.match(/^\s*(-?\d+(?:\.\d+)?)\s*[,\s]\s*(-?\d+(?:\.\d+)?)\s*$/)
  if (pair) return validLatLng(pair[1], pair[2])
  return null
}

export const googleMapsUrl = (p: LatLng) => `https://www.google.com/maps?q=${p.latitude},${p.longitude}`

/** Leaflet + OpenStreetMap page: tap / drag the pin; posts {type:'pick', latitude, longitude} to the parent. */
export function locationPickerHtml(start: LatLng | null): string {
  const center = start || { latitude: 17.385, longitude: 78.4867 }
  const zoom = start ? 16 : 6
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css">
<style>html,body,#m{margin:0;height:100%}.hint{position:absolute;z-index:999;top:8px;left:50%;transform:translateX(-50%);background:#fff;padding:4px 10px;border-radius:12px;font:12px sans-serif;box-shadow:0 1px 4px rgba(0,0,0,.3)}</style>
</head><body><div id="m"></div><div class="hint">Tap the map or drag the pin to the location</div>
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<script>
var map=L.map('m').setView([${center.latitude},${center.longitude}],${zoom});
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'&copy; OpenStreetMap'}).addTo(map);
var marker=${start ? `L.marker([${start.latitude},${start.longitude}],{draggable:true}).addTo(map)` : 'null'};
function send(ll){var msg=JSON.stringify({type:'pick',latitude:ll.lat,longitude:ll.lng});
 if(window.ReactNativeWebView){window.ReactNativeWebView.postMessage(msg)}else{parent.postMessage(msg,'*')}}
function place(ll){if(!marker){marker=L.marker(ll,{draggable:true}).addTo(map);marker.on('dragend',function(){send(marker.getLatLng())})}else{marker.setLatLng(ll)}send(ll)}
if(marker){marker.on('dragend',function(){send(marker.getLatLng())})}
map.on('click',function(e){place(e.latlng)});
function onMove(data){try{var d=typeof data==='string'?JSON.parse(data):data;if(d&&d.type==='goto'){var ll=L.latLng(d.latitude,d.longitude);map.setView(ll,17);place(ll)}}catch(e){}}
window.addEventListener('message',function(e){onMove(e.data)});document.addEventListener('message',function(e){onMove(e.data)});
</script></body></html>`
}
