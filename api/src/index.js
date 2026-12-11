const corsHeaders = (origin, env) => ({
  'Access-Control-Allow-Origin': origin === env.ALLOWED_ORIGIN ? origin : env.ALLOWED_ORIGIN,
  'Access-Control-Allow-Methods': 'GET,POST,PATCH,OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type,Authorization',
  'Access-Control-Max-Age': '86400',
  'Vary': 'Origin'
})
const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), {
  status, headers: { 'Content-Type': 'application/json; charset=utf-8', ...headers }
})
const allowedCategories = new Set(['inundacion','via_bloqueada','riesgo','servicio','informacion','ayuda_privada'])
const publicCategories = new Set(['inundacion','via_bloqueada','riesgo','servicio','informacion'])
const clean = (value, max) => String(value || '').trim().slice(0, max)
async function hash(value) {
  const bytes = new TextEncoder().encode(value)
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return [...new Uint8Array(digest)].map(x => x.toString(16).padStart(2,'0')).join('')
}
function validCoordinate(value, min, max) {
  if (value === '' || value == null) return null
  const number = Number(value)
  return Number.isFinite(number) && number >= min && number <= max ? number : NaN
}
function isAdmin(request, env) {
  const token = request.headers.get('Authorization') || ''
  return Boolean(env.ADMIN_TOKEN && token === 'Bearer ' + env.ADMIN_TOKEN)
}
async function uploadPhotos(files, env, id) {
  const urls = []
  for (const file of files) {
    if (!file.size) continue
    if (file.size > 5 * 1024 * 1024) throw new Error('Cada fotografía debe pesar como máximo 5 MB.')
    if (!['image/jpeg','image/png','image/webp'].includes(file.type)) throw new Error('Solo se permiten imágenes JPG, PNG o WEBP.')
    const ext = file.type === 'image/jpeg' ? 'jpg' : file.type.split('/')[1]
    const key = 'reports/' + id + '/' + crypto.randomUUID() + '.' + ext
    await env.PHOTOS.put(key, file.stream(), { httpMetadata: { contentType: file.type } })
    urls.push(key)
  }
  return urls
}
async function handle(request, env) {
  const url = new URL(request.url)
  if (request.method === 'OPTIONS') return new Response(null, { status: 204 })
  if (url.pathname === '/api/health' && request.method === 'GET') return json({ ok: true, service: 'piura-alerta-api' })
  if (url.pathname === '/api/reports' && request.method === 'GET') {
    const result = await env.DB.prepare("SELECT id, category, description, district, location_text, latitude, longitude, incident_at, created_at, photo_keys FROM reports WHERE status = 'approved' AND is_private = 0 ORDER BY created_at DESC LIMIT 100").all()
    const origin = new URL(request.url).origin
    const reports = (result.results || []).map(({ photo_keys, ...item }) => {
      let keys = []
      try { keys = JSON.parse(photo_keys || '[]') } catch {}
      return { ...item, photos: keys.map((_, index) => origin + '/api/reports/' + item.id + '/photos/' + index) }
    })
    return json({ reports })
  }
  const photoMatch = url.pathname.match(/^\\/api\\/reports\\/([a-f0-9-]+)\\/photos\\/(\\d+)$/i)
  if (photoMatch && request.method === 'GET') {
    const report = await env.DB.prepare("SELECT photo_keys FROM reports WHERE id = ? AND status = 'approved' AND is_private = 0").bind(photoMatch[1]).first()
    if (!report) return json({ error: 'Fotografía no disponible.' }, 404)
    let keys = []
    try { keys = JSON.parse(report.photo_keys || '[]') } catch {}
    const key = keys[Number(photoMatch[2])]
    if (!key) return json({ error: 'Fotografía no disponible.' }, 404)
    const object = await env.PHOTOS.get(key)
    if (!object) return json({ error: 'Fotografía no disponible.' }, 404)
    const headers = new Headers()
    object.writeHttpMetadata(headers)
    headers.set('Cache-Control', 'public, max-age=300')
    headers.set('X-Content-Type-Options', 'nosniff')
    return new Response(object.body, { headers })
  }
  if (url.pathname === '/api/reports' && request.method === 'POST') {
    const ip = request.headers.get('CF-Connecting-IP') || 'unknown'
    const ipHash = await hash(ip + (env.RATE_SALT || 'piura-alerta'))
    const now = Math.floor(Date.now() / 1000)
    const cutoff = now - 3600
    await env.DB.prepare('DELETE FROM rate_limits WHERE created_at < ?').bind(cutoff).run()
    const count = await env.DB.prepare('SELECT COUNT(*) AS total FROM rate_limits WHERE ip_hash = ? AND created_at >= ?').bind(ipHash, cutoff).first()
    if ((count?.total || 0) >= 5) return json({ error: 'Has alcanzado el límite temporal de envíos. Intenta nuevamente más tarde.' }, 429)
    const form = await request.formData()
    const category = clean(form.get('category'), 40)
    const description = clean(form.get('description'), 1500)
    const district = clean(form.get('district'), 80)
    const location = clean(form.get('location_text'), 180)
    const incidentAt = clean(form.get('incident_at'), 40)
    const latitude = validCoordinate(form.get('latitude'), -5.8, -4.5)
    const longitude = validCoordinate(form.get('longitude'), -81.5, -79.5)
    if (!allowedCategories.has(category)) return json({ error: 'Selecciona una categoría válida.' }, 422)
    if (description.length < 20) return json({ error: 'La descripción debe tener al menos 20 caracteres.' }, 422)
    if (!district && !location) return json({ error: 'Indica el distrito o una referencia de ubicación.' }, 422)
    if ((latitude === null) !== (longitude === null)) return json({ error: 'Debes enviar ambas coordenadas o ninguna.' }, 422)\n    if (Number.isNaN(latitude) || Number.isNaN(longitude)) return json({ error: 'Las coordenadas no corresponden a una ubicación válida de la zona de Piura.' }, 422)
    if (!incidentAt || Number.isNaN(Date.parse(incidentAt)) || Date.parse(incidentAt) > Date.now() + 60000) return json({ error: 'Indica una fecha y hora válida del hecho.' }, 422)
    const isPrivate = category === 'ayuda_privada' ? 1 : 0
    const id = crypto.randomUUID()
    const photos = [...form.getAll('photos')]
    if (photos.length > 3) return json({ error: 'Puedes adjuntar como máximo 3 fotografías.' }, 422)
    const keys = await uploadPhotos(photos, env, id)
    await env.DB.prepare(`INSERT INTO reports (id, category, description, district, location_text, latitude, longitude, incident_at, contact_name, contact_phone, photo_keys, status, is_private, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?)`)
      .bind(id, category, description, district, location || district, latitude, longitude, new Date(incidentAt).toISOString(), clean(form.get('contact_name'),100), clean(form.get('contact_phone'),30), JSON.stringify(keys), isPrivate, now, now).run()
    await env.DB.prepare('INSERT INTO rate_limits (ip_hash, created_at) VALUES (?, ?)').bind(ipHash, now).run()
    return json({ ok: true, id, status: 'pending', message: isPrivate ? 'Tu solicitud privada fue recibida y quedó pendiente de revisión.' : 'Tu reporte fue recibido y quedó pendiente de revisión. No será visible hasta que sea aprobado.' }, 201)
  }
  if (url.pathname === '/api/admin/reports' && request.method === 'GET') {
    if (!isAdmin(request, env)) return json({ error: 'No autorizado.' }, 401)
    const status = ['pending','approved','rejected'].includes(url.searchParams.get('status')) ? url.searchParams.get('status') : 'pending'
    const result = await env.DB.prepare('SELECT * FROM reports WHERE status = ? ORDER BY created_at ASC LIMIT 200').bind(status).all()
    return json({ reports: result.results || [] })
  }
  const reviewMatch = url.pathname.match(/^\/api\/admin\/reports\/([a-f0-9-]+)$/i)
  if (reviewMatch && request.method === 'PATCH') {
    if (!isAdmin(request, env)) return json({ error: 'No autorizado.' }, 401)
    const body = await request.json().catch(() => ({}))
    if (!['approved','rejected'].includes(body.status)) return json({ error: 'Estado de revisión no válido.' }, 422)
    await env.DB.prepare('UPDATE reports SET status = ?, review_note = ?, updated_at = ? WHERE id = ?')
      .bind(body.status, clean(body.review_note,500), nowSeconds(), reviewMatch[1]).run()
    return json({ ok: true, status: body.status })
  }
  return json({ error: 'Ruta no encontrada.' }, 404)
}
function nowSeconds() { return Math.floor(Date.now() / 1000) }
export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || ''
    const headers = corsHeaders(origin, env)
    if (origin && origin !== env.ALLOWED_ORIGIN) return json({ error: 'Origen no permitido.' }, 403, headers)
    try {
      const response = await handle(request, env)
      const merged = new Headers(response.headers)
      Object.entries(headers).forEach(([key,value]) => merged.set(key,value))
      return new Response(response.body, { status: response.status, headers: merged })
    } catch (error) {
      console.error('API error', error)
      return json({ error: 'Ocurrió un error interno al procesar la solicitud. Intenta nuevamente.' }, 500, headers)
    }
  }
}
