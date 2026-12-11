# API de Piura Alerta (Cloudflare Workers)

## Recursos necesarios
- Cloudflare Worker: `piura-alerta-api`
- D1: `piura-alerta-db`
- R2: `piura-alerta-fotos`

## Configuración
1. Crear una base D1 y ejecutar `schema.sql`.
2. Crear el bucket R2 `piura-alerta-fotos`.
3. Copiar el ID real de D1 en `wrangler.toml`.
4. Configurar secretos del Worker: `ADMIN_TOKEN` (token largo y aleatorio) y `RATE_SALT` (cadena aleatoria distinta).
5. Publicar el Worker y configurar `ALLOWED_ORIGIN` con el dominio exacto de Vercel.
6. En Vercel, crear la variable `VITE_API_URL` con la URL HTTPS del Worker y volver a desplegar.

## Rutas
- `GET /api/health`: estado del servicio.
- `GET /api/reports`: solo reportes públicos aprobados.
- `POST /api/reports`: recibe multipart/form-data; máximo 3 imágenes JPG/PNG/WEBP de 5 MB cada una. Los envíos quedan pendientes.
- `GET /api/admin/reports?status=pending`: listado administrativo, requiere Bearer token.
- `PATCH /api/admin/reports/:id`: aprobar o rechazar, requiere Bearer token.

## Seguridad y privacidad
- Los reportes empiezan como `pending`; nunca se publican automáticamente.
- Las solicitudes `ayuda_privada` se guardan con `is_private=1` y no aparecen en el endpoint público.
- El endpoint público no devuelve datos de contacto ni claves internas de fotos.
- Se limita a 5 envíos por IP hash por hora. Se guarda un hash con sal, no la IP en claro.
- No se expone el bucket R2 públicamente desde el navegador.
- El token de administración debe guardarse como secreto del Worker y nunca en el frontend.
- Antes de uso real, añadir Turnstile y revisar el proceso de atención de solicitudes privadas.

**Importante:** esta API es la primera etapa técnica. No incluye aún panel visual de administración, sistema de alertas oficiales, directorio verificado, carreteras ni flujo de confirmaciones comunitarias.
