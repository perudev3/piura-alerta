<script setup>
import { computed, onMounted, onBeforeUnmount, ref } from 'vue'
import L from 'leaflet'

const API = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '')
const isAdminRoute = window.location.pathname.replace(/\/$/, '') === '/administracion' || window.location.hash === '#administracion'
const mapElement = ref(null)
const reports = ref([])
const loadingReports = ref(false)
const submitting = ref(false)
const compressingPhotos = ref(false)
const message = ref('')
const error = ref('')
const activeTab = ref('todos')
const mapScope = ref('nearby')
const mapLocationStatus = ref('Detectando tu zona…')
const mapZone = ref('Piura')
const mapCenter = ref({ lat: -5.1945, lon: -80.6328 })
const MAP_RADIUS_METERS = 15000
const mapZones = {
  'Piura': { lat: -5.1945, lon: -80.6328 },
  'Castilla': { lat: -5.2000, lon: -80.6230 },
  'Veintiséis de Octubre': { lat: -5.1660, lon: -80.6700 },
  'Catacaos': { lat: -5.2667, lon: -80.6740 },
  'Sullana': { lat: -4.9039, lon: -80.6853 },
  'Tambogrande': { lat: -4.9260, lon: -80.3410 },
  'Paita': { lat: -5.0890, lon: -81.1140 },
  'Sechura': { lat: -5.5560, lon: -80.8220 },
  'La Unión': { lat: -5.3970, lon: -80.7420 },
  'Chulucanas': { lat: -5.0920, lon: -80.1630 }
}
let mapUserMarker = null
let reportLayer, roadLayer, directoryLayer, alertLayer, osmFacilityLayer
const osmFacilityCount = ref(0)
const osmFacilityStatus = ref('Cargando puntos de referencia…')
const officialAlerts = ref([])
const roadStatuses = ref([])
const directoryItems = ref([])
const adminToken = ref(isAdminRoute ? (sessionStorage.getItem('pa_admin_token') || '') : '')
const adminLogged = ref(false)
const adminBusy = ref(false)
const adminError = ref('')
const adminMessage = ref('')
const adminReports = ref([])
const adminPhotoUrls = ref({})
const adminHelp = ref([])
const adminAlerts = ref([])
const adminDirectory = ref([])
const adminRoads = ref([])
const adminStatus = ref('pending')
const alertForm = ref({title:'',message:'',authority:'',source_url:'',severity:'moderada',district:'',area_text:'',latitude:'',longitude:'',status:'draft'})
const directoryForm = ref({name:'',category:'hospital',address:'',district:'',phone:'',latitude:'',longitude:'',source_name:'',source_url:''})
const roadForm = ref({title:'',description:'',district:'',location_text:'',latitude:'',longitude:'',status:'blocked',source_name:'',source_url:'',expires_at:''})

let map

const form = ref({
  category: 'inundacion',
  description: '',
  district: '',
  location_text: '',
  latitude: '',
  longitude: '',
  incident_at: new Date().toISOString().slice(0, 16),
  contact_name: '',
  contact_phone: '',
  files: []
})
const categories = [
  { value: 'inundacion', label: 'Lluvia o inundación' },
  { value: 'via_bloqueada', label: 'Vía bloqueada o afectada' },
  { value: 'riesgo', label: 'Situación de riesgo' },
  { value: 'servicio', label: 'Servicio básico afectado' },
  { value: 'informacion', label: 'Información comunitaria' },
  { value: 'ayuda_privada', label: 'Solicitar ayuda (privado)' }
]
const publicCategories = ['inundacion', 'via_bloqueada', 'riesgo', 'servicio', 'informacion']
const imageUrl = photo => { const value = String(photo || ''); const path = value.startsWith('/api/images/') ? value : '/api/images/' + value; return API + path + '?v=20261211-2' }
const formatDate = value => {
  if (!value) return 'Fecha no disponible'
  const date = typeof value === 'number' || /^\d+$/.test(String(value)) ? new Date(Number(value) * 1000) : new Date(value)
  return Number.isNaN(date.getTime()) ? 'Fecha no disponible' : date.toLocaleString('es-PE')
}
const selectedPhoto = ref(null)
function openPhoto(url, alt) { selectedPhoto.value = { url, alt } }
function closePhoto() { selectedPhoto.value = null }
const visibleReports = computed(() => activeTab.value === 'todos'
  ? reports.value
  : reports.value.filter(item => item.category === activeTab.value))

async function loadReports() {
  if (!API) return
  loadingReports.value = true
  try {
    const response = await fetch(API + '/api/reports')
    if (!response.ok) throw new Error('No se pudieron consultar los reportes.')
    const data = await response.json()
    reports.value = Array.isArray(data.reports) ? data.reports : []
    updateMarkers()
  } catch (e) {
    error.value = e.message || 'No fue posible conectar con el servicio.'
  } finally {
    loadingReports.value = false
  }
}
function distanceMeters(a, b) {
  const rad = value => value * Math.PI / 180
  const dLat = rad(b.lat - a.lat), dLon = rad(b.lon - a.lon)
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2
  return 6371000 * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x))
}
function isInsideMapZone(item) {
  if (mapScope.value === 'all') return true
  const lat = Number(item.latitude), lon = Number(item.longitude)
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return false
  return distanceMeters(mapCenter.value, { lat, lon }) <= MAP_RADIUS_METERS
}
const mapVisibleCounts = computed(() => ({
  reports: reports.value.filter(isInsideMapZone).length,
  roads: roadStatuses.value.filter(isInsideMapZone).length,
  directory: directoryItems.value.filter(isInsideMapZone).length,
  alerts: officialAlerts.value.filter(isInsideMapZone).length
}))
function updateMarkers() {
  if (!map) return
  ;[reportLayer, roadLayer, directoryLayer, alertLayer].forEach(layer => layer?.clearLayers())
  reports.value.filter(isInsideMapZone).forEach(item => {
    const lat = Number(item.latitude), lon = Number(item.longitude)
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return
    const label = categories.find(x => x.value === item.category)?.label || 'Reporte ciudadano'
    L.circleMarker([lat, lon], { radius: 9, color: '#b83232', fillColor: '#e35b4e', fillOpacity: .9, weight: 2 })
      .bindPopup('<strong>Reporte ciudadano aprobado</strong><br>' + escapeHtml(label) + '<br>' + escapeHtml(item.location_text || item.district || 'Piura') + '<br><small>Hecho: ' + escapeHtml(formatDate(item.incident_at)) + '</small><br>' + escapeHtml(item.description || '').slice(0, 240))
      .addTo(reportLayer)
  })
  roadStatuses.value.filter(isInsideMapZone).forEach(item => {
    const lat = Number(item.latitude), lon = Number(item.longitude)
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return
    const color = item.status === 'blocked' ? '#c0392b' : item.status === 'affected' ? '#d58a21' : item.status === 'passable' ? '#159a78' : '#657786'
    L.circleMarker([lat, lon], { radius: 9, color, fillColor: color, fillOpacity: .9, weight: 2 })
      .bindPopup('<strong>Estado de vía · ' + escapeHtml(item.status) + '</strong><br>' + escapeHtml(item.title) + '<br>' + escapeHtml(item.location_text) + '<br><small>Fuente: ' + escapeHtml(item.source_name || 'No indicada') + ' · Observado: ' + escapeHtml(formatDate(item.observed_at)) + '</small>')
      .addTo(roadLayer)
  })
  officialAlerts.value.filter(isInsideMapZone).forEach(item => {
    const lat = Number(item.latitude), lon = Number(item.longitude)
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return
    L.circleMarker([lat, lon], { radius: 11, color: '#7b3fa1', fillColor: '#9b59b6', fillOpacity: .92, weight: 2 })
      .bindPopup('<strong>Alerta oficial · ' + escapeHtml(item.severity) + '</strong><br>' + escapeHtml(item.title) + '<br>' + escapeHtml(item.authority) + '<br>' + escapeHtml(item.area_text || item.district || 'Piura') + '<br><small>Inicio: ' + escapeHtml(formatDate(item.starts_at)) + '</small><br><a href="' + escapeHtml(item.source_url) + '" target="_blank" rel="noreferrer">Consultar fuente oficial</a>')
      .addTo(alertLayer)
  })
  directoryItems.value.filter(isInsideMapZone).forEach(item => {
    const lat = Number(item.latitude), lon = Number(item.longitude)
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return
    L.circleMarker([lat, lon], { radius: 7, color: '#2477a5', fillColor: '#4a9bc5', fillOpacity: .9, weight: 2 })
      .bindPopup('<strong>' + escapeHtml(item.name) + '</strong><br>' + escapeHtml(item.category) + '<br>' + escapeHtml(item.address) + '<br><small>Fuente: ' + escapeHtml(item.source_name || 'No indicada') + ' · Verificado: ' + escapeHtml(formatDate(item.verified_at)) + '</small>')
      .addTo(directoryLayer)
  })
}
function applyMapZone(center, label, zoom = 12) {
  mapCenter.value = center
  mapZone.value = label
  mapScope.value = 'nearby'
  mapLocationStatus.value = 'Mostrando información en un radio aproximado de 15 km de ' + label + '.'
  map?.setView([center.lat, center.lon], zoom)
  updateMarkers()
  loadOSMFacilities(center)
}
function selectMapZone(zone) {
  const center = mapZones[zone]
  if (!center) return
  mapUserMarker?.remove()
  mapUserMarker = null
  applyMapZone(center, zone, 12)
}
function showAllMapRegion() {
  mapScope.value = 'all'
  mapLocationStatus.value = 'Mostrando todos los registros con ubicación de la región.'
  map?.setView([-5.20, -80.63], 9)
  updateMarkers()
  loadOSMFacilities(mapCenter.value)
}
function showMyMapZone() {
  mapScope.value = 'nearby'
  mapLocationStatus.value = 'Mostrando información cercana a ' + mapZone.value + '.'
  map?.setView([mapCenter.value.lat, mapCenter.value.lon], 12)
  updateMarkers()
  loadOSMFacilities(mapCenter.value)
}
function locateMapUser(silent = false) {
  if (!navigator.geolocation) {
    mapLocationStatus.value = 'Tu navegador no permite detectar la ubicación. Elige tu zona manualmente.'
    if (!silent) error.value = 'Este navegador no permite obtener tu ubicación.'
    return
  }
  mapLocationStatus.value = 'Solicitando ubicación del dispositivo…'
  navigator.geolocation.getCurrentPosition(position => {
    const center = { lat: position.coords.latitude, lon: position.coords.longitude }
    mapUserMarker?.remove()
    mapUserMarker = L.circleMarker([center.lat, center.lon], { radius: 10, color: '#145da0', fillColor: '#3b82c4', fillOpacity: .95, weight: 3 }).addTo(map)
      .bindPopup('Tu ubicación actual · solo visible en este navegador')
    applyMapZone(center, 'tu ubicación', 12)
  }, () => {
    mapLocationStatus.value = 'No se pudo detectar tu ubicación. Elige tu distrito o activa la ubicación.'
    if (!silent) error.value = 'No se pudo obtener tu ubicación. Revisa los permisos del navegador.'
    loadOSMFacilities(mapCenter.value)
  }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 300000 })
}
async function loadOSMFacilities(center = mapCenter.value) {
  if (!map || !osmFacilityLayer) return
  osmFacilityStatus.value = 'Consultando servicios y equipamientos cartográficos…'
  const dLat = 0.14, dLon = 0.17\n  const bbox = [center.lat - dLat, center.lon - dLon, center.lat + dLat, center.lon + dLon].join(',')
  const query = `[out:json][timeout:20];(node["amenity"~"hospital|clinic|doctors|fire_station|police|shelter"](${bbox});way["amenity"~"hospital|clinic|doctors|fire_station|police|shelter"](${bbox});relation["amenity"~"hospital|clinic|doctors|fire_station|police|shelter"](${bbox}););out center tags;`
  const endpoints = ['https://overpass-api.de/api/interpreter?data=', 'https://overpass.kumi.systems/api/interpreter?data=']
  let data
  for (const endpoint of endpoints) {
    try {
      const response = await fetch(endpoint + encodeURIComponent(query))
      if (!response.ok) throw new Error('Servicio cartográfico no disponible')
      data = await response.json()
      break
    } catch (e) { console.warn('Overpass endpoint unavailable', e) }
  }
  if (!data?.elements) {
    osmFacilityStatus.value = 'No se pudieron cargar los puntos cartográficos. El mapa base sigue disponible.'
    return
  }
  osmFacilityLayer.clearLayers()
  const types = {
    hospital: { label: 'Hospital', color: '#b83232' },
    clinic: { label: 'Centro de salud / clínica', color: '#16856b' },
    doctors: { label: 'Consultorio médico', color: '#16856b' },
    fire_station: { label: 'Compañía de bomberos', color: '#d56b24' },
    police: { label: 'Comisaría / policía', color: '#2867a5' },
    shelter: { label: 'Refugio registrado en OSM', color: '#7651a8' }
  }
  let count = 0
  for (const item of data.elements) {
    const lat = item.lat ?? item.center?.lat
    const lon = item.lon ?? item.center?.lon
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue
    const tags = item.tags || {}
    const type = types[tags.amenity]
    if (!type) continue
    const name = tags.name || type.label
    const address = [tags['addr:street'], tags['addr:housenumber'], tags['addr:suburb']].filter(Boolean).join(' ')
    const osmUrl = 'https://www.openstreetmap.org/' + item.type + '/' + item.id
    const popup = '<strong>' + escapeHtml(name) + '</strong><br>' + escapeHtml(type.label) +
      (address ? '<br>' + escapeHtml(address) : '') +
      '<br><small>Dato cartográfico comunitario · OpenStreetMap</small><br><a href="' + osmUrl + '" target="_blank" rel="noreferrer">Ver ficha en OpenStreetMap</a>'
    L.circleMarker([lat, lon], { radius: 7, color: type.color, fillColor: type.color, fillOpacity: .85, weight: 2 })
      .bindPopup(popup).addTo(osmFacilityLayer)
    count++
  }
  osmFacilityCount.value = count
  osmFacilityStatus.value = count
    ? count + ' puntos cartográficos cargados. Confirma dirección y disponibilidad antes de acudir.'
    : 'OpenStreetMap no devolvió puntos de este tipo en el área consultada.'
}
function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]))
}
async function compressPhoto(file, index) {
  const bitmap = await createImageBitmap(file)
  let maxDimension = 1600
  let scale = Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d')
  const render = async (type, quality) => {
    canvas.width = Math.max(1, Math.round(bitmap.width * scale))
    canvas.height = Math.max(1, Math.round(bitmap.height * scale))
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    return new Promise(resolve => canvas.toBlob(resolve, type, quality))
  }
  let blob = await render('image/webp', 0.76)
  if (!blob || !blob.size) blob = await render('image/jpeg', 0.72)
  if (!blob || !blob.size) throw new Error('El navegador no pudo procesar esta fotografía. Prueba con otra imagen.')
  if (blob.size > 600 * 1024) {
    maxDimension = 1200
    scale = Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height))
    blob = await render(blob.type || 'image/jpeg', 0.58)
  }
  bitmap.close?.()
  if (!blob || blob.size > 600 * 1024) throw new Error('Una de las imágenes no pudo comprimirse por debajo de 600 KB. Elige otra fotografía.')
  const extension = blob.type === 'image/webp' ? 'webp' : 'jpg'
  return new File([blob], 'piura-alerta-' + Date.now() + '-' + index + '.' + extension, { type: blob.type, lastModified: Date.now() })
}
async function onFiles(event) {
  error.value = ''
  const allSelected = Array.from(event.target.files || [])
  if (allSelected.length > 3) {
    error.value = 'Puedes adjuntar como máximo 3 fotografías.'
    event.target.value = ''
    return
  }
  const selected = allSelected
  if (!selected.length) {
    form.value.files = []
    return
  }
  compressingPhotos.value = true
  try {
    form.value.files = await Promise.all(selected.map((file, index) => compressPhoto(file, index + 1)))
    message.value = 'Fotografías optimizadas para ahorrar espacio.'
  } catch (e) {
    form.value.files = []
    error.value = e.message || 'No se pudieron procesar las fotografías.'
    event.target.value = ''
  } finally {
    compressingPhotos.value = false
  }
}

async function loadPublicData() {
 if(!API)return
 try {
  const [a,r,d]=await Promise.all([fetch(API+'/api/official-alerts').then(x=>x.json()),fetch(API+'/api/road-status').then(x=>x.json()),fetch(API+'/api/directory').then(x=>x.json())])
  officialAlerts.value=a.alerts||[];roadStatuses.value=r.items||[];directoryItems.value=d.items||[];updateMarkers()
 } catch(e){console.warn('Complementary data unavailable',e)}
}
async function adminRequest(path,options={}) {
 const res=await fetch(API+path,{...options,headers:{'Content-Type':'application/json',Authorization:'Bearer '+adminToken.value,...(options.headers||{})}})
 const data=await res.json().catch(()=>({}))
 if(!res.ok)throw new Error(data.error||'No se pudo completar la operación.')
 return data
}
async function loadAdmin() {
 adminBusy.value=true;adminError.value=''
 try {
  const [r,h,a,d,w]=await Promise.all([adminRequest('/api/admin/reports?status='+adminStatus.value),adminRequest('/api/admin/help-requests'),adminRequest('/api/admin/alerts'),adminRequest('/api/admin/directory'),adminRequest('/api/admin/roads')])
  adminReports.value=r.reports||[];adminHelp.value=h.requests||[];adminAlerts.value=a.alerts||[];adminDirectory.value=d.items||[];adminRoads.value=w.items||[]
  Object.values(adminPhotoUrls.value).flat().forEach(url=>URL.revokeObjectURL(url));
  const photoEntries=await Promise.all(adminReports.value.map(async report=>{const urls=await Promise.all((report.photos||[]).map(async imageId=>{try{const response=await fetch(API+'/api/admin/images/'+imageId,{headers:{Authorization:'Bearer '+adminToken.value}});if(!response.ok)return null;return URL.createObjectURL(await response.blob())}catch{return null}}));return [report.id,urls.filter(Boolean)]}));
  adminPhotoUrls.value=Object.fromEntries(photoEntries);
  adminLogged.value=true;sessionStorage.setItem('pa_admin_token',adminToken.value)
 } catch(e){adminLogged.value=false;sessionStorage.removeItem('pa_admin_token');adminError.value=e.message}
 finally{adminBusy.value=false}
}
async function adminLogin(){if(!adminToken.value.trim()){adminError.value='Ingresa la clave administrativa.';return}await loadAdmin()}
function adminLogout(){Object.values(adminPhotoUrls.value).flat().forEach(url=>URL.revokeObjectURL(url));adminPhotoUrls.value={};adminLogged.value=false;adminToken.value='';sessionStorage.removeItem('pa_admin_token')}
async function reviewReport(item,status){try{await adminRequest('/api/admin/reports/'+item.id,{method:'PATCH',body:JSON.stringify({status})});adminMessage.value='Moderación guardada.';await loadAdmin();await loadReports()}catch(e){adminError.value=e.message}}
async function updateHelp(item,status){try{await adminRequest('/api/admin/help-requests/'+item.id,{method:'PATCH',body:JSON.stringify({status,internal_notes:item.internal_notes||''})});await loadAdmin()}catch(e){adminError.value=e.message}}
async function createAlert(){try{await adminRequest('/api/admin/alerts',{method:'POST',body:JSON.stringify({...alertForm.value,starts_at:Math.floor(Date.now()/1000)})});alertForm.value={title:'',message:'',authority:'',source_url:'',severity:'moderada',district:'',area_text:'',latitude:'',longitude:'',status:'draft'};adminMessage.value='Alerta guardada.';await loadAdmin();await loadPublicData()}catch(e){adminError.value=e.message}}
async function setAlertStatus(item,status){try{await adminRequest('/api/admin/alerts/'+item.id,{method:'PATCH',body:JSON.stringify({status})});await loadAdmin();await loadPublicData()}catch(e){adminError.value=e.message}}
async function createDirectoryItem(){try{await adminRequest('/api/admin/directory',{method:'POST',body:JSON.stringify(directoryForm.value)});directoryForm.value={name:'',category:'hospital',address:'',district:'',phone:'',latitude:'',longitude:'',source_name:'',source_url:''};adminMessage.value='Contacto guardado.';await loadAdmin();await loadPublicData()}catch(e){adminError.value=e.message}}
async function toggleDirectory(item){try{await adminRequest('/api/admin/directory/'+item.id,{method:'PATCH',body:JSON.stringify({is_active:!item.is_active})});await loadAdmin();await loadPublicData()}catch(e){adminError.value=e.message}}
async function createRoadStatus(){try{await adminRequest('/api/admin/roads',{method:'POST',body:JSON.stringify({...roadForm.value,expires_at:roadForm.value.expires_at?Math.floor(new Date(roadForm.value.expires_at).getTime()/1000):null})});roadForm.value={title:'',description:'',district:'',location_text:'',latitude:'',longitude:'',status:'blocked',source_name:'',source_url:'',expires_at:''};adminMessage.value='Estado de vía guardado.';await loadAdmin();await loadPublicData()}catch(e){adminError.value=e.message}}
async function changeRoad(item,status){try{await adminRequest('/api/admin/roads/'+item.id,{method:'PATCH',body:JSON.stringify({status})});await loadAdmin();await loadPublicData()}catch(e){adminError.value=e.message}}
async function confirmReport(item,confirmation){try{const res=await fetch(API+'/api/reports/'+item.id+'/confirm',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({confirmation})});const data=await res.json();if(!res.ok)throw new Error(data.error||'No se pudo registrar.');await loadReports();message.value='Gracias por actualizar la información.'}catch(e){error.value=e.message}}

function useLocation() {
  error.value = ''
  if (!navigator.geolocation) {
    error.value = 'Tu navegador no permite obtener la ubicación. Puedes escribir una referencia manual.'
    return
  }
  navigator.geolocation.getCurrentPosition(position => {
    form.value.latitude = position.coords.latitude.toFixed(7)
    form.value.longitude = position.coords.longitude.toFixed(7)
    message.value = 'Ubicación obtenida. Recuerda comprobar que el punto sea correcto.'
  }, () => {
    error.value = 'No se pudo obtener tu ubicación. Revisa los permisos del navegador o ingresa una referencia manual.'
  }, { enableHighAccuracy: true, timeout: 12000 })
}
async function submitReport() {
  error.value = ''
  message.value = ''
  if (!API) {
    error.value = 'El servicio de recepción todavía no está conectado. No se ha enviado ni guardado tu reporte.'
    return
  }
  if (form.value.description.trim().length < 20) {
    error.value = 'Describe lo ocurrido con al menos 20 caracteres.'
    return
  }
  if (!form.value.district.trim() && !form.value.location_text.trim()) {
    error.value = 'Indica el distrito o una referencia de ubicación.'
    return
  }
  if (compressingPhotos.value) {
    error.value = 'Espera a que termine la optimización de las fotografías.'
    return
  }
  if (form.value.files.length > 3 || form.value.files.some(file => file.size > 600 * 1024)) {
    error.value = 'Puedes adjuntar hasta 3 fotografías optimizadas de máximo 600 KB cada una.'
    return
  }
  const body = new FormData()
  Object.entries(form.value).forEach(([key, value]) => {
    if (key === 'files') value.forEach(file => body.append('photos', file))
    else body.append(key, value ?? '')
  })
  submitting.value = true
  try {
    const response = await fetch(API + '/api/reports', { method: 'POST', body })
    const result = await response.json()
    if (!response.ok) throw new Error(result.error || 'No se pudo enviar el reporte.')
    message.value = result.message || 'Reporte recibido y enviado a revisión.'
    form.value = { category: 'inundacion', description: '', district: '', location_text: '', latitude: '', longitude: '', incident_at: new Date().toISOString().slice(0, 16), contact_name: '', contact_phone: '', files: [] }
    const input = document.getElementById('report-photos')
    if (input) input.value = ''
    await loadReports()
  } catch (e) {
    error.value = e.message || 'Ocurrió un error al enviar el reporte.'
  } finally {
    submitting.value = false
  }
}
onMounted(() => {
  map = L.map(mapElement.value, { scrollWheelZoom: false }).setView([-5.1945, -80.6328], 12)
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' }).addTo(map)
  reportLayer = L.layerGroup().addTo(map)
  roadLayer = L.layerGroup().addTo(map)
  directoryLayer = L.layerGroup().addTo(map)
  alertLayer = L.layerGroup().addTo(map)
  osmFacilityLayer = L.layerGroup().addTo(map)
  L.control.layers(null, { 'Reportes ciudadanos aprobados': reportLayer, 'Estados de vías revisados': roadLayer, 'Directorio verificado': directoryLayer, 'Alertas oficiales con ubicación': alertLayer, 'Servicios cartográficos OSM (no oficiales)': osmFacilityLayer }, { collapsed: true, position: 'topright' }).addTo(map)
  loadReports()
  loadPublicData()
  if (!isAdminRoute) locateMapUser(true)
  else loadOSMFacilities(mapCenter.value)
  if (isAdminRoute && adminToken.value) loadAdmin()
})
onBeforeUnmount(() => { if (map) map.remove() })
</script>

<template>
  <div class="site-shell" :class="{ 'admin-only-page': isAdminRoute }">
    <div class="topline"><div class="container top-line-inner"><span><span class="live-dot"></span> Información comunitaria de Piura</span><span class="top-note">Consulta siempre las fuentes oficiales ante una emergencia</span></div></div>
    <header class="header"><div class="container nav">
      <a class="brand" href="#" aria-label="Piura Alerta, inicio"><span class="brand-mark">PA</span><span><strong>PIURA</strong><b>ALERTA</b></span></a>
      <nav class="nav-links"><a href="#mapa">Mapa</a><a href="#reportes">Reportes</a><a href="#publicar">Publicar</a><a href="#alertas">Alertas</a><a href="#vias">Vías</a><a href="#directorio">Ayuda</a></nav>
      <a class="nav-action" href="#publicar">Publicar información <span>＋</span></a>
    </div></header>
    <main>
      <section class="hero" id="estado"><div class="container hero-grid">
        <div class="hero-copy"><div class="eyebrow"><span class="eyebrow-line"></span> PIURA, PERÚ</div>
          <h1>La información<br />también <em>protege.</em></h1>
          <p class="hero-lead">Consulta reportes comunitarios, ubica situaciones en el mapa y comparte información útil para nuestra ciudad.</p>
          <div class="hero-actions"><a class="btn-primary" href="#publicar">Publicar información <span>→</span></a><a class="btn-secondary" href="#mapa">Ver mapa de Piura</a></div>
          <div class="hero-foot"><span class="shield">✓</span> Los reportes ciudadanos se revisan antes de publicarse.</div>
        </div>
        <div class="hero-panel"><div class="panel-head"><span>ESTADO DE LA PLATAFORMA</span><span class="status-pill"><i></i> Comunidad</span></div>
          <div class="panel-main"><div class="panel-icon">⌁</div><h2>Información local, con fecha y ubicación.</h2><p>Los reportes enviados pasan por revisión. Una publicación ciudadana no equivale a una alerta oficial ni confirma por sí sola una emergencia.</p></div>
          <div class="panel-bottom"><span>PIURA ALERTA</span><span>REPORTES COMUNITARIOS</span></div></div>
      </div></section>
      <section class="notice-wrap"><div class="container"><div class="notice"><span class="notice-icon">i</span><p><strong>Importante:</strong> esta plataforma no sustituye a Defensa Civil, Policía, Bomberos ni a los canales oficiales. Ante peligro inmediato, comunícate con los servicios de emergencia y sigue las indicaciones de las autoridades.</p></div></div></section>
      <section class="section publish-section" id="publicar"><div class="container publish-grid">
        <div><div class="eyebrow">PARTICIPA</div><h2>Comparte información de tu zona</h2><p class="section-intro">No necesitas crear una cuenta. Completa los datos que conozcas; evita publicar información personal de otras personas.</p>
          <div class="privacy-note"><strong>Tu privacidad importa.</strong><span>Los reportes normales no muestran tus datos de contacto. Las solicitudes de ayuda se mantienen privadas y no aparecen en el mapa ni en el muro público.</span></div>
        </div>
        <form class="report-form" @submit.prevent="submitReport">
          <div class="form-title"><strong>Nuevo reporte</strong><span>Los campos con * son obligatorios</span></div>
          <label>Tipo de información *</label><select v-model="form.category" required><option v-for="item in categories" :key="item.value" :value="item.value">{{ item.label }}</option></select>
          <div class="form-row"><div><label>Distrito</label><input v-model.trim="form.district" maxlength="80" placeholder="Ej. Piura, Castilla, Catacaos" /></div><div><label>Fecha y hora del hecho *</label><input v-model="form.incident_at" type="datetime-local" required /></div></div>
          <label>Ubicación o referencia *</label><input v-model.trim="form.location_text" maxlength="180" placeholder="Calle, urbanización, referencia o sector" required />
          <div class="location-actions"><button type="button" class="location-button" @click="useLocation">◎ Usar mi ubicación actual</button><span v-if="form.latitude && form.longitude">Ubicación agregada ✓</span></div>
          <label>Describe lo ocurrido * <small>(mínimo 20 caracteres)</small></label><textarea v-model.trim="form.description" minlength="20" maxlength="1500" rows="4" placeholder="Indica qué sucede, desde cuándo y qué tan extensa es la situación..." required></textarea>
          <label>Fotografías <small>(opcional, máximo 3; se comprimen automáticamente)</small></label><input id="report-photos" type="file" accept="image/jpeg,image/png,image/webp" multiple @change="onFiles" />
          <p v-if="form.files.length" class="form-foot">{{ form.files.length }} fotografía(s) optimizada(s), listas para enviar.</p>
          <div v-if="form.category === 'ayuda_privada'" class="private-fields"><strong>Solicitud privada de ayuda</strong><p>Estos datos solo estarán disponibles para personal autorizado. No se mostrarán públicamente.</p><label>Nombre de contacto</label><input v-model.trim="form.contact_name" maxlength="100" placeholder="Tu nombre (opcional)" /><label>Teléfono de contacto</label><input v-model.trim="form.contact_phone" maxlength="30" inputmode="tel" :required="form.category === 'ayuda_privada'" placeholder="Número para que puedan contactarte" /></div>
          <p v-if="error" class="form-feedback error" role="alert">{{ error }}</p><p v-if="message" class="form-feedback success" role="status">{{ message }}</p>
          <button class="submit-button" type="submit" :disabled="submitting || compressingPhotos">{{ compressingPhotos ? 'Optimizando fotos…' : submitting ? 'Enviando…' : 'Enviar para revisión' }} <span>→</span></button>
          <p class="form-foot">Al enviar, confirmas que compartes esta información de buena fe. No publiques rumores ni datos privados de terceros.</p>
        </form>
      </div></section>
      <section class="section map-section" id="mapa"><div class="container">
        <div class="section-heading"><div><div class="eyebrow">UBICACIÓN</div><h2>Piura en el mapa</h2><p>Visualiza reportes revisados, estados viales y servicios cercanos registrados en OpenStreetMap.</p><small class="map-data-status">{{ osmFacilityStatus }}</small></div><span class="map-label"><span class="map-dot"></span> OpenStreetMap</span></div>
        <div class="map-tools map-zone-tools"><div class="map-zone-actions"><button type="button" class="location-button" @click="locateMapUser()">◎ Usar mi ubicación</button><button type="button" class="map-scope-button" :class="{selected:mapScope==='nearby'}" @click="showMyMapZone">Mi zona</button><button type="button" class="map-scope-button" :class="{selected:mapScope==='all'}" @click="showAllMapRegion">Toda la región</button></div><label class="map-zone-select-label">Consultar otra zona <select class="map-zone-select" :value="mapZone in mapZones ? mapZone : ''" @change="selectMapZone($event.target.value)"><option value="" disabled>Elige un distrito</option><option v-for="zone in Object.keys(mapZones)" :key="zone" :value="zone">{{ zone }}</option></select></label><span class="map-legend"><i class="legend-report"></i> Reportes <i class="legend-road"></i> Vías <i class="legend-directory"></i> Directorio</span></div><p class="map-location-status">{{ mapLocationStatus }}</p><div class="map-frame"><div ref="mapElement" class="map-canvas" aria-label="Mapa interactivo de reportes ciudadanos aprobados, estados viales y servicios de ayuda"></div><div class="map-caption">{{ mapScope==='all' ? 'Toda la región' : 'Zona: '+mapZone }} · {{ osmFacilityCount }} puntos OSM · {{ mapVisibleCounts.reports }} reportes · {{ mapVisibleCounts.roads }} estados viales · {{ mapVisibleCounts.directory }} puntos del directorio · {{ mapVisibleCounts.alerts }} alertas oficiales</div></div><p class="map-disclaimer">Activa o desactiva capas desde el control del mapa. Los reportes solo aparecen después de aprobación; las vías y el directorio requieren coordenadas registradas. Las alertas sin coordenadas no se ubican artificialmente. OpenStreetMap aporta referencias comunitarias, no confirma disponibilidad ni seguridad. Comprueba siempre fuente y fecha antes de desplazarte.</p>
      </div></section>
      <section class="section reports-section" id="reportes"><div class="container">
        <div class="section-heading reports-heading"><div><div class="eyebrow">COMUNIDAD</div><h2>Reportes ciudadanos</h2><p>Solo se muestran reportes aprobados por moderación. Verifica siempre su fecha.</p></div><span class="count-chip">{{ reports.length }} reportes publicados</span></div>
        <div class="filters"><button :class="{selected:activeTab==='todos'}" @click="activeTab='todos'">Todos</button><button v-for="item in categories.filter(x=>publicCategories.includes(x.value))" :key="item.value" :class="{selected:activeTab===item.value}" @click="activeTab=item.value">{{ item.label }}</button></div>
        <div v-if="loadingReports" class="empty-state"><h3>Cargando reportes…</h3></div>
        <div v-else-if="visibleReports.length" class="report-list"><article v-for="item in visibleReports" :key="item.id" class="report-card"><div class="report-card-top"><span>{{ categories.find(x=>x.value===item.category)?.label || 'Información comunitaria' }}</span><span>Revisado</span></div><h3>{{ item.district || 'Piura' }} · {{ item.location_text || 'Ubicación referencial' }}</h3><p>{{ item.description }}</p><div v-if="item.photos?.length" class="report-photos"><button v-for="(photo, index) in item.photos" :key="photo" type="button" class="report-photo-button" @click="openPhoto(imageUrl(photo), 'Fotografía del reporte ' + (index + 1))" :aria-label="'Ampliar fotografía ' + (index + 1)"><img :src="imageUrl(photo)" :alt="'Fotografía del reporte ' + (index + 1)" loading="lazy" /><span>Ampliar</span></button></div><small>Hecho: {{ formatDate(item.incident_at) }} · Publicado: {{ formatDate(item.created_at) }} · Confirmaciones: {{ item.confirmations_count || 0 }}</small><div class="confirm-actions"><button @click="confirmReport(item,'continua')">Sigue ocurriendo</button><button @click="confirmReport(item,'resuelto')">Resuelto</button><button @click="confirmReport(item,'incorrecto')">Información incorrecta</button></div></article></div>
        <div v-else class="empty-state"><div class="empty-symbol">◎</div><h3>Aún no hay reportes publicados</h3><p>{{ API ? 'Cuando un reporte sea revisado y aprobado, aparecerá aquí.' : 'El formulario se activará cuando se conecte el servicio de recepción. Por ahora no se guardan envíos.' }}</p></div>
      </div></section>

      <section class="section data-section" id="alertas"><div class="container">
        <div class="section-heading"><div><div class="eyebrow">AVISOS VERIFICADOS</div><h2>Alertas oficiales</h2><p>Avisos publicados con autoridad y fuente consultable.</p></div></div>
        <div v-if="officialAlerts.length" class="data-grid"><article v-for="item in officialAlerts" :key="item.id" class="data-card"><div class="report-card-top"><span>{{ item.authority }}</span><b>{{ item.severity }}</b></div><h3>{{ item.title }}</h3><p>{{ item.message }}</p><small>{{ item.district || item.area_text }} · {{ formatDate(item.starts_at) }}</small><a :href="item.source_url" target="_blank" rel="noreferrer">Consultar fuente ↗</a></article></div>
        <div v-else class="empty-state"><h3>No hay alertas oficiales publicadas</h3><p>No se mostrarán avisos sin fuente verificable.</p></div>
      </div></section>
      <section class="section road-section" id="vias"><div class="container">
        <div class="section-heading"><div><div class="eyebrow">MOVILIDAD</div><h2>Estado de vías</h2><p>Información revisada, con fecha y procedencia. No garantiza rutas seguras.</p></div></div>
        <div v-if="roadStatuses.length" class="data-grid"><article v-for="item in roadStatuses" :key="item.id" class="data-card"><div class="report-card-top"><span>{{ item.source_name || 'Registro revisado' }}</span><b>{{ item.status }}</b></div><h3>{{ item.title }}</h3><p>{{ item.description }}</p><small>{{ item.district }} · {{ item.location_text }} · {{ formatDate(item.observed_at) }}</small><a v-if="item.source_url" :href="item.source_url" target="_blank" rel="noreferrer">Ver fuente ↗</a></article></div>
        <div v-else class="empty-state"><h3>Sin estados de vías vigentes</h3><p>La ausencia de reportes no significa que una vía esté libre.</p></div>
      </div></section>
      <section class="section directory-section" id="directorio"><div class="container">
        <div class="section-heading"><div><div class="eyebrow">CONTACTOS Y SERVICIOS</div><h2>Directorio de ayuda</h2><p>Contactos publicados solo cuando existe una fuente de verificación.</p></div></div>
        <div v-if="directoryItems.length" class="data-grid"><article v-for="item in directoryItems" :key="item.id" class="data-card"><div class="report-card-top"><span>{{ item.category }}</span><b>Verificado {{ formatDate(item.verified_at) }}</b></div><h3>{{ item.name }}</h3><p>{{ item.address }} · {{ item.district }}</p><p v-if="item.phone"><strong>Teléfono:</strong> {{ item.phone }}</p><a :href="item.source_url" target="_blank" rel="noreferrer">Fuente: {{ item.source_name }} ↗</a></article></div>
        <div v-else class="empty-state"><h3>Directorio en preparación</h3><p>No publicaremos números ni direcciones sin verificar.</p></div>
      </div></section>
      <section v-if="isAdminRoute" class="section admin-section" id="administracion"><div class="container admin-back"><a href="/">← Volver a PIURA ALERTA pública</a></div><div class="container">
        <div class="section-heading"><div><div class="eyebrow">GESTIÓN INTERNA</div><h2>Panel de administración</h2><p>Acceso restringido para moderar y mantener la información.</p></div></div>
        <div v-if="!adminLogged" class="admin-login"><form @submit.prevent="adminLogin"><label>Clave administrativa</label><input v-model="adminToken" type="password" autocomplete="current-password" placeholder="Clave privada" required/><button class="submit-button" :disabled="adminBusy">{{ adminBusy?'Validando…':'Ingresar al panel' }}</button></form></div>
        <div v-else class="admin-dashboard">
          <div class="admin-toolbar"><strong>Sesión administrativa activa</strong><button class="location-button" @click="adminLogout">Cerrar sesión</button><button class="location-button" @click="loadAdmin">Actualizar</button></div>
          <div class="admin-block"><div class="admin-block-head"><h3>Moderación de reportes</h3><select v-model="adminStatus" @change="loadAdmin"><option value="pending">Pendientes</option><option value="approved">Aprobados</option><option value="rejected">Rechazados</option></select></div>
            <article v-for="item in adminReports" :key="item.id" class="admin-item"><div><strong>{{ item.category }} · {{ item.district || 'Piura' }}</strong><p>{{ item.description }}</p><small>{{ item.location_text }} · {{ formatDate(item.incident_at) }}</small><div v-if="adminPhotoUrls[item.id]?.length" class="report-photos admin-report-photos"><img v-for="(photo,index) in adminPhotoUrls[item.id]" :key="index" :src="photo" :alt="'Fotografía adjunta ' + (index+1)" loading="lazy" /></div><div v-if="item.contact_name || item.contact_phone" class="admin-private">Contacto privado: {{ item.contact_name }} · {{ item.contact_phone }}</div></div><div class="admin-actions" v-if="adminStatus==='pending'"><button @click="reviewReport(item,'approved')">Aprobar</button><button class="danger" @click="reviewReport(item,'rejected')">Rechazar</button></div></article><p v-if="!adminReports.length" class="admin-empty">No hay reportes en este estado.</p>
          </div>
          <div class="admin-block"><h3>Solicitudes privadas de ayuda</h3><p class="admin-help-note">Información confidencial: solo visible para administración.</p>
            <article v-for="item in adminHelp" :key="item.id" class="admin-item"><div><strong>{{ item.assistance_type || item.description }}</strong><p>{{ item.contact_name || 'Sin nombre' }} · {{ item.contact_phone || 'Sin teléfono' }}</p><small>{{ item.precise_location || item.location_text }} · {{ formatDate(item.created_at) }}</small><textarea v-model="item.internal_notes" rows="2" placeholder="Notas internas"></textarea></div><select v-model="item.assigned_status" @change="updateHelp(item,item.assigned_status)"><option value="pending">Pendiente</option><option value="contacted">Contactado</option><option value="in_progress">En gestión</option><option value="resolved">Resuelto</option><option value="closed">Cerrado</option></select></article><p v-if="!adminHelp.length" class="admin-empty">No hay solicitudes.</p>
          </div>
          <div class="admin-block"><h3>Publicar alerta oficial</h3><form class="admin-form" @submit.prevent="createAlert"><input v-model.trim="alertForm.title" placeholder="Título" required/><textarea v-model.trim="alertForm.message" placeholder="Mensaje" rows="3" required></textarea><div class="form-row"><input v-model.trim="alertForm.authority" placeholder="Autoridad emisora" required/><select v-model="alertForm.severity"><option value="informativa">Informativa</option><option value="moderada">Moderada</option><option value="alta">Alta</option><option value="extrema">Extrema</option></select></div><input v-model.trim="alertForm.source_url" type="url" placeholder="URL oficial HTTPS" required/><div class="form-row"><input v-model.trim="alertForm.district" placeholder="Distrito"/><input v-model.trim="alertForm.area_text" placeholder="Zona"/></div><div class="form-row"><input v-model="alertForm.latitude" type="number" step="any" placeholder="Latitud (opcional)"/><input v-model="alertForm.longitude" type="number" step="any" placeholder="Longitud (opcional)"/></div><small>Para ubicar la alerta en el mapa, ingresa ambas coordenadas de Piura.</small><select v-model="alertForm.status"><option value="draft">Borrador</option><option value="published">Publicar ahora</option></select><button class="submit-button">Guardar alerta</button></form>
            <article v-for="item in adminAlerts" :key="item.id" class="admin-item"><div><strong>{{ item.title }}</strong><small>{{ item.authority }} · {{ item.status }}</small></div><button v-if="item.status!=='published'" @click="setAlertStatus(item,'published')">Publicar</button><button v-else class="danger" @click="setAlertStatus(item,'expired')">Retirar</button></article>
          </div>
          <div class="admin-block"><h3>Directorio verificado</h3><form class="admin-form" @submit.prevent="createDirectoryItem"><input v-model.trim="directoryForm.name" placeholder="Establecimiento" required/><div class="form-row"><select v-model="directoryForm.category"><option value="hospital">Hospital</option><option value="health_center">Centro de salud</option><option value="firefighters">Bomberos</option><option value="police">Policía</option><option value="shelter">Albergue</option><option value="support_point">Punto de apoyo</option><option value="other">Otro</option></select><input v-model.trim="directoryForm.phone" placeholder="Teléfono"/></div><input v-model.trim="directoryForm.address" placeholder="Dirección" required/><div class="form-row"><input v-model.trim="directoryForm.district" placeholder="Distrito"/><input v-model.trim="directoryForm.source_name" placeholder="Fuente verificadora" required/></div><input v-model.trim="directoryForm.source_url" type="url" placeholder="URL oficial HTTPS" required/><div class="form-row"><input v-model="directoryForm.latitude" type="number" step="any" placeholder="Latitud"/><input v-model="directoryForm.longitude" type="number" step="any" placeholder="Longitud"/></div><button class="submit-button">Agregar al directorio</button></form>
            <article v-for="item in adminDirectory" :key="item.id" class="admin-item"><div><strong>{{ item.name }}</strong><small>{{ item.source_name }} · {{ item.is_active?'Activo':'Inactivo' }}</small></div><button class="location-button" @click="toggleDirectory(item)">{{ item.is_active?'Desactivar':'Activar' }}</button></article>
          </div>
          <div class="admin-block"><h3>Estado de vías</h3><form class="admin-form" @submit.prevent="createRoadStatus"><input v-model.trim="roadForm.title" placeholder="Tramo o título" required/><textarea v-model.trim="roadForm.description" placeholder="Descripción" rows="2" required></textarea><div class="form-row"><input v-model.trim="roadForm.district" placeholder="Distrito"/><select v-model="roadForm.status"><option value="blocked">Bloqueada</option><option value="affected">Afectada</option><option value="passable">Transitable</option><option value="unknown">Sin confirmar</option></select></div><input v-model.trim="roadForm.location_text" placeholder="Ubicación" required/><div class="form-row"><input v-model.trim="roadForm.source_name" placeholder="Fuente" required/><input v-model.trim="roadForm.source_url" type="url" placeholder="URL fuente"/></div><div class="form-row"><input v-model="roadForm.latitude" type="number" step="any" placeholder="Latitud"/><input v-model="roadForm.longitude" type="number" step="any" placeholder="Longitud"/></div><label>Vigente hasta (opcional)</label><input v-model="roadForm.expires_at" type="datetime-local"/><button class="submit-button">Guardar estado de vía</button></form>
            <article v-for="item in adminRoads" :key="item.id" class="admin-item"><div><strong>{{ item.title }}</strong><small>{{ item.status }} · {{ item.location_text }}</small></div><div class="admin-actions"><button @click="changeRoad(item,'blocked')">Bloqueada</button><button @click="changeRoad(item,'affected')">Afectada</button><button @click="changeRoad(item,'passable')">Transitable</button></div></article>
          </div>
        </div>
        <p v-if="adminError" class="form-feedback error">{{ adminError }}</p><p v-if="adminMessage" class="form-feedback success">{{ adminMessage }}</p>
      </div></section>
      <section class="help-section" id="ayuda"><div class="container help-grid"><div><div class="eyebrow light">INFORMACIÓN ÚTIL</div><h2>Prepárate y mantente informado.</h2><p>Consulta los comunicados y recomendaciones de las autoridades competentes. Los directorios de salud, bomberos, refugios y vías se incorporarán con datos verificados.</p></div><a class="official-link" href="https://www.gob.pe/indeci" target="_blank" rel="noreferrer"><span>INDECI · GOB.PE</span><strong>Consultar información oficial <b>↗</b></strong></a></div></section>
    </main>
    <footer class="footer"><div class="container footer-inner"><a class="brand footer-brand" href="#"><span class="brand-mark">PA</span><span><strong>PIURA</strong><b>ALERTA</b></span></a><p>Proyecto comunitario independiente · Piura, Perú</p><span>© 2026 Piura Alerta</span></div><div class="container footer-disclaimer">La información comunitaria no reemplaza las alertas oficiales. Verifica siempre la fuente y la fecha antes de actuar.</div></footer>
  </div>
  <Teleport to="body"><div v-if="selectedPhoto" class="photo-lightbox" role="dialog" aria-modal="true" aria-label="Fotografía ampliada" @click.self="closePhoto"><button type="button" class="photo-lightbox-close" aria-label="Cerrar fotografía" @click="closePhoto">×</button><img :src="selectedPhoto.url" :alt="selectedPhoto.alt" class="photo-lightbox-image" /><p>{{ selectedPhoto.alt }} · Toca fuera de la imagen o la × para cerrar</p></div></Teleport>
</template>