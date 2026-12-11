<script setup>
import { onMounted, onBeforeUnmount, ref } from 'vue'
import L from 'leaflet'

const mapElement = ref(null)
let map

onMounted(() => {
  map = L.map(mapElement.value, { scrollWheelZoom: false }).setView([-5.1945, -80.6328], 12)
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
  }).addTo(map)
  L.marker([-5.1945, -80.6328]).addTo(map).bindPopup('Centro de Piura')
})

onBeforeUnmount(() => {
  if (map) map.remove()
})

const activeTab = ref('todos')
const tabs = [
  { id: 'todos', label: 'Todos' },
  { id: 'lluvias', label: 'Lluvias e inundaciones' },
  { id: 'vias', label: 'Vías y tránsito' },
  { id: 'servicios', label: 'Servicios' }
]
</script>

<template>
  <div class="site-shell">
    <div class="topline">
      <div class="container top-line-inner">
        <span><span class="live-dot"></span> Información comunitaria de Piura</span>
        <span class="top-note">Consulta siempre las fuentes oficiales ante una emergencia</span>
      </div>
    </div>

    <header class="header">
      <div class="container nav">
        <a class="brand" href="#" aria-label="Piura Alerta, inicio">
          <span class="brand-mark">PA</span>
          <span><strong>PIURA</strong><b>ALERTA</b></span>
        </a>
        <nav class="nav-links">
          <a href="#mapa">Mapa</a>
          <a href="#reportes">Reportes</a>
          <a href="#ayuda">Información útil</a>
        </nav>
        <a class="nav-action" href="#estado">Ver situación <span>↗</span></a>
      </div>
    </header>

    <main>
      <section class="hero" id="estado">
        <div class="container hero-grid">
          <div class="hero-copy">
            <div class="eyebrow"><span class="eyebrow-line"></span> PIURA, PERÚ</div>
            <h1>La información<br />también <em>protege.</em></h1>
            <p class="hero-lead">Un espacio para consultar información comunitaria, ubicar reportes y mantenernos atentos a lo que sucede en nuestra ciudad.</p>
            <div class="hero-actions">
              <a class="btn-primary" href="#reportes">Explorar reportes <span>→</span></a>
              <a class="btn-secondary" href="#mapa">Ver mapa de Piura</a>
            </div>
            <div class="hero-foot"><span class="shield">✓</span> Verifica la fecha y procedencia de cada información.</div>
          </div>
          <div class="hero-panel">
            <div class="panel-head"><span>ESTADO DE LA PLATAFORMA</span><span class="status-pill"><i></i> Versión inicial</span></div>
            <div class="panel-main">
              <div class="panel-icon">⌁</div>
              <h2>Estamos preparando el espacio comunitario.</h2>
              <p>Los reportes ciudadanos y las alertas todavía no están habilitados. No hay información de incidentes en tiempo real en esta versión.</p>
            </div>
            <div class="panel-bottom"><span>PIURA ALERTA</span><span>INFORMACIÓN EN DESARROLLO</span></div>
          </div>
        </div>
      </section>

      <section class="notice-wrap">
        <div class="container">
          <div class="notice">
            <span class="notice-icon">i</span>
            <p><strong>Importante:</strong> esta plataforma está en etapa inicial. No sustituye a Defensa Civil, Policía, Bomberos ni a los canales oficiales de emergencia. No uses este sitio como única fuente para tomar decisiones de seguridad.</p>
          </div>
        </div>
      </section>

      <section class="section map-section" id="mapa">
        <div class="container">
          <div class="section-heading">
            <div><div class="eyebrow">UBICACIÓN</div><h2>Piura en el mapa</h2><p>Mapa de referencia de la ciudad. Aún no contiene reportes geolocalizados.</p></div>
            <span class="map-label"><span class="map-dot"></span> Mapa base · OpenStreetMap</span>
          </div>
          <div class="map-frame"><div ref="mapElement" class="map-canvas" aria-label="Mapa de referencia de Piura"></div><div class="map-caption">Centro de Piura · Ubicación referencial</div></div>
        </div>
      </section>

      <section class="section reports-section" id="reportes">
        <div class="container">
          <div class="section-heading reports-heading">
            <div><div class="eyebrow">COMUNIDAD</div><h2>Reportes ciudadanos</h2><p>En esta sección aparecerán los reportes compartidos por la comunidad, con fecha y estado de revisión.</p></div>
            <span class="count-chip">0 reportes publicados</span>
          </div>
          <div class="filters" role="group" aria-label="Filtrar reportes">
            <button v-for="tab in tabs" :key="tab.id" :class="{ selected: activeTab === tab.id }" @click="activeTab = tab.id">{{ tab.label }}</button>
          </div>
          <div class="empty-state">
            <div class="empty-symbol">◎</div>
            <h3>Aún no hay reportes publicados</h3>
            <p>Cuando el sistema de recepción y moderación esté habilitado, aquí podrás consultar los reportes de la comunidad.</p>
          </div>
        </div>
      </section>

      <section class="help-section" id="ayuda">
        <div class="container help-grid">
          <div><div class="eyebrow light">INFORMACIÓN ÚTIL</div><h2>Prepárate y mantente informado.</h2><p>Consulta los comunicados y recomendaciones de las autoridades competentes. Esta sección se completará con directorios y fuentes verificadas.</p></div>
          <a class="official-link" href="https://www.gob.pe/indeci" target="_blank" rel="noreferrer"><span>INDECI · GOB.PE</span><strong>Consultar información oficial <b>↗</b></strong></a>
        </div>
      </section>
    </main>

    <footer class="footer">
      <div class="container footer-inner"><a class="brand footer-brand" href="#"><span class="brand-mark">PA</span><span><strong>PIURA</strong><b>ALERTA</b></span></a><p>Proyecto comunitario independiente · Piura, Perú</p><span>© 2026 Piura Alerta</span></div>
      <div class="container footer-disclaimer">La información de terceros debe verificarse antes de actuar. En caso de peligro inmediato, comunícate con los servicios oficiales de emergencia.</div>
    </footer>
  </div>
</template>