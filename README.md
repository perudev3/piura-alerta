# Piura Alerta

Plataforma web comunitaria en desarrollo para consultar información y reportes relacionados con Piura.

## Estructura

- `web/`: aplicación pública Vue 3 + Vite.
- Mapa base con Leaflet y OpenStreetMap.
- Diseño responsive para computadoras y celulares.

## Desarrollo local

```bash
cd web
npm install
npm run dev
```

## Compilación

```bash
cd web
npm run build
```

## Estado actual

Esta es una primera entrega de interfaz. El mapa muestra únicamente una referencia geográfica de Piura. Todavía no están implementados el envío y almacenamiento de reportes, moderación, alertas, directorio de ayuda ni integración con fuentes oficiales.

**No utilizar esta versión como sistema operativo de emergencias.** Antes de publicar reportes reales deben implementarse almacenamiento, validación, moderación, protección contra abuso, privacidad y verificación de fuentes.
