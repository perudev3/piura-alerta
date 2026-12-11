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
function safeImageName(value) {
  return clean(value, 100).replace(/[^a-zA-Z0-9._-]/g, '_').slice(-100) || 'foto'
}
async function storePhotos(files, env, reportId, now) {
  const paths = []
  for (const file of files) {
    if (!file || !file.size) continue
    if (file.size > 600 * 1024) throw new Error('Cada fotografía debe pesar como máximo 600 KB después de la compresión.')
    if (!['image/jpeg','image/png','image/webp'].includes(file.type)) throw new Error('Solo se permiten imágenes JPG, PNG o WEBP.')
    const id = crypto.randomUUID()
    const publicPath = '/api/images/' + id
    const bytes = new Uint8Array(await file.arrayBuffer())
    await env.DB.prepare(`INSERT INTO report_images
      (id, report_id, original_name, mime_type, public_path, byte_size, image_data, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
      .bind(id, reportId, safeImageName(file.name), file.type, publicPath, bytes.byteLength, bytes, now).run()
    paths.push(publicPath)
  }
  return paths
}
async function handle(request, env) {
  const url = new URL(request.url)
  if (request.method === 'OPTIONS') return new Response(null, { status: 204 })
  if (url.pathname === '/api/health' && request.method === 'GET') return json({ ok: true, service: 'piura-alerta-api' })
  if (url.pathname === '/api/reports' && request.method === 'GET') {
    const result = await env.DB.prepare("SELECT id, category, description, district, location_text, latitude, longitude, incident_at, created_at, photo_keys FROM reports WHERE status = 'approved' AND is_private = 0 ORDER BY created_at DESC LIMIT 100").all()
    const reports = (result.results || []).map(({ photo_keys, ...item }) => {
      let paths = []
      try { paths = JSON.parse(photo_keys || '[]') } catch {}
      return { ...item, photos: paths.map(path => new URL(path, request.url).toString()) }
    })
    return json({ reports })
  }
  const imageMatch = url.pathname.match(/^\/api\/images\/([a-f0-9-]+)$/i)
  if (imageMatch && request.method === 'GET') {
    const image = await env.DB.prepare(`SELECT i.image_data, i.mime_type
      FROM report_images i
      INNER JOIN reports r ON r.id = i.report_id
      WHERE i.id = ? AND r.status = 'approved' AND r.is_private = 0`)
      .bind(imageMatch[1]).first()
    if (!image) return json({ error: 'Fotografía no disponible.' }, 404)
    return new Response(image.image_data, { headers: {
      'Content-Type': image.mime_type,
      'Content-Length': String(image.image_data.byteLength),
      'Cache-Control': 'public, max-age=86400',
      'X-Content-Type-Options': 'nosniff'
    }})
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
    if ((latitude === null) !== (longitude === null)) return json({ error: 'Debes enviar ambas coordenadas o ninguna.' }, 422)
    if (Number.isNaN(latitude) || Number.isNaN(longitude)) return json({ error: 'Las coordenadas no corresponden a una ubicación válida de la zona de Piura.' }, 422)
    if (!incidentAt || Number.isNaN(Date.parse(incidentAt)) || Date.parse(incidentAt) > Date.now() + 60000) return json({ error: 'Indica una fecha y hora válida del hecho.' }, 422)
    const isPrivate = category === 'ayuda_privada' ? 1 : 0
    const id = crypto.randomUUID()
    const photos = [...form.getAll('photos')].filter(file => file && file.size > 0)
    if (photos.length > 3) return json({ error: 'Puedes adjuntar como máximo 3 fotografías.' }, 422)
    if (photos.some(file => file.size > 600 * 1024)) return json({ error: 'Cada fotografía debe pesar como máximo 600 KB. Comprímela e inténtalo nuevamente.' }, 422)
    if (photos.some(file => !['image/jpeg','image/png','image/webp'].includes(file.type))) return json({ error: 'Solo se permiten imágenes JPG, PNG o WEBP.' }, 422)
    await env.DB.prepare(`INSERT INTO reports (id, category, description, district, location_text, latitude, longitude, incident_at, contact_name, contact_phone, photo_keys, status, is_private, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '[]', 'pending', ?, ?, ?)`)
      .bind(id, category, description, district, location || district, latitude, longitude, new Date(incidentAt).toISOString(), clean(form.get('contact_name'),100), clean(form.get('contact_phone'),30), isPrivate, now, now).run()
    let keys = []
    try {
      keys = await storePhotos(photos, env, id, now)
      await env.DB.prepare('UPDATE reports SET photo_keys = ?, updated_at = ? WHERE id = ?')
        .bind(JSON.stringify(keys), now, id).run()
    } catch (photoError) {
      await env.DB.prepare('DELETE FROM reports WHERE id = ?').bind(id).run()
      throw photoError
    }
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
    if (body.status === 'rejected') {
      await env.DB.prepare('DELETE FROM report_images WHERE report_id = ?').bind(reviewMatch[1]).run()
      await env.DB.prepare("UPDATE reports SET photo_keys = '[]' WHERE id = ?").bind(reviewMatch[1]).run()
    }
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
