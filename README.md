# Piura Alerta

Plataforma web comunitaria en desarrollo para consultar y compartir información de Piura.

## Estructura
- `web/`: frontend responsive Vue 3 + Vite + Leaflet.
- `api/`: Cloudflare Worker, esquema D1 y almacenamiento de fotografías en R2.

## Estado
La primera etapa incluye interfaz de envío de reportes, consulta de reportes públicos aprobados, recepción privada de solicitudes de ayuda y endpoints de moderación protegidos. El backend requiere aprovisionar D1/R2 y configurar secretos en Cloudflare antes de aceptar envíos reales.

Consulta `api/README.md` para configurar el servicio.

**No utilizar como sistema oficial de emergencias.** Los reportes ciudadanos deben revisarse y distinguirse claramente de las alertas oficiales. Los datos de directorios, refugios y vías deben incorporarse solo con fuentes verificadas.
