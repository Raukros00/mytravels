import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  output,
  signal,
  viewChild
} from '@angular/core';
import * as L from 'leaflet';
import { escapeHtml } from '../../../core/utils/html.utils';
import { MapStopPoint } from './map.model';

export type { MapStopPoint, MapStopState } from './map.model';

/**
 * Mappa Leaflet con le tile OpenStreetMap.
 * - `classic` (default): la mappa di sempre (emoji, linea tratteggiata viola), usata da Food, Logistica ed Esplora.
 * - `mercato` (#228): segnaposto numerati con lo stato delle tappe, percorso nei colori Mercato e tile più tenui
 *   (filtro CSS, nessun servizio nuovo); gli stili del DOM di Leaflet li porta chi la usa (`trip-stops-map.leaflet.css`).
 * Con `interactive` falso la mappa non si trascina né si zooma (la pagina scorre sopra); un tocco emette `mapClick`.
 */
@Component({
  selector: 'app-interactive-map',
  standalone: true,
  templateUrl: './interactive-map.component.html',
  styleUrl: './interactive-map.component.css'
})
export class InteractiveMapComponent {
  readonly mapContainer = viewChild.required<ElementRef<HTMLDivElement>>('mapContainer');

  readonly stops = input<MapStopPoint[]>([]);
  readonly defaultCenter = input<[number, number]>([41.3851, 2.1734]); // Barcelona default
  readonly defaultZoom = input<number>(13);
  /** Dashed line connecting the stops in order (day itinerary); off for "points around a place" views. */
  readonly showRoute = input(true);
  readonly emptyMessage = input('Nessuna posizione geolocalizzata per questa giornata. Aggiungi tappe o hotel con indirizzo!');
  readonly variant = input<'classic' | 'mercato'>('classic');
  /** Trascinamento e zoom attivi. */
  readonly interactive = input(true);
  /** Descrizione riassuntiva (es. «Mappa delle tappe di oggi: 5 luoghi, 2 fatti»). */
  readonly ariaLabel = input('');
  /** Etichetta del collegamento al navigatore nel popup (Mercato). */
  readonly directionsLabel = input('Indicazioni');
  /** Tocco sulla mappa (non sui segnaposto). */
  readonly mapClick = output<void>();

  /** Mercato: almeno una tappa numerata (non solo partenza, alloggio o posizione). */
  protected readonly hasNumberedStops = computed(() => this.stops().some(s => s.order != null));

  private map: L.Map | null = null;
  private markersLayer: L.LayerGroup = L.layerGroup();
  private routeLine: L.Polyline | null = null;
  private mapReady = signal(false);
  /** Luoghi dell'ultimo adattamento della vista. */
  private lastFitKey: string | null = null;

  constructor() {
    afterNextRender(() => {
      this.initMap();
      this.mapReady.set(true);
    });

    // Re-render markers whenever the stops change (and once the map is ready)
    effect(() => {
      this.stops();
      this.showRoute();
      this.variant();
      if (this.mapReady()) this.renderStops();
    });

    // Trascinamento e zoom solo se la mappa è interattiva (Mercato compatta: la pagina scorre sopra).
    effect(() => {
      const on = this.interactive();
      if (this.mapReady()) this.setInteractive(on);
    });

    const destroyRef = inject(DestroyRef);
    // La mappa cambia altezza (es. aperta più grande): Leaflet deve ricalcolare le tile.
    afterNextRender(() => {
      if (typeof ResizeObserver === 'undefined') return;
      const observer = new ResizeObserver(() => this.map?.invalidateSize({ pan: false }));
      observer.observe(this.mapContainer().nativeElement);
      destroyRef.onDestroy(() => observer.disconnect());
    });

    destroyRef.onDestroy(() => {
      if (this.map) {
        this.map.stop();
        this.map.remove();
        this.map = null;
      }
    });
  }

  private initMap(): void {
    if (this.map) return;

    this.map = L.map(this.mapContainer().nativeElement, {
      center: this.defaultCenter(),
      zoom: this.defaultZoom(),
      zoomControl: true,
      scrollWheelZoom: false // prevents accidental scroll on mobile while swiping
    });

    // Clean OpenStreetMap tiles
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '© OpenStreetMap contributors'
    }).addTo(this.map);

    this.markersLayer.addTo(this.map);
    this.map.on('click', () => this.mapClick.emit());
    this.setInteractive(this.interactive());
  }

  private setInteractive(on: boolean): void {
    const map = this.map;
    if (!map) return;
    // I bottoni dello zoom si nascondono dal CSS (`.map-wrapper--static`).
    for (const handler of [map.dragging, map.touchZoom, map.doubleClickZoom, map.boxZoom, map.keyboard]) {
      if (on) handler.enable();
      else handler.disable();
    }
  }

  private renderStops(): void {
    if (!this.map) return;

    const stops = this.stops();
    const mercato = this.variant() === 'mercato';
    this.markersLayer.clearLayers();
    if (this.routeLine) {
      this.routeLine.remove();
      this.routeLine = null;
    }

    if (!stops || stops.length === 0) {
      // No animation: if the map is destroyed mid-animation (tab change) Leaflet throws on _leaflet_pos.
      this.map.setView(this.defaultCenter(), this.defaultZoom(), { animate: false });
      this.lastFitKey = null;
      return;
    }

    const latLngs: [number, number][] = [];
    const routeLatLngs: [number, number][] = [];

    stops.forEach((stop, index) => {
      latLngs.push([stop.lat, stop.lng]);
      if (stop.inRoute !== false) routeLatLngs.push([stop.lat, stop.lng]);
      const marker = mercato
        ? L.marker([stop.lat, stop.lng], {
          icon: mercatoIcon(stop),
          title: markerTitle(stop),
          zIndexOffset: stop.state === 'next' ? 500 : stop.category === 'me' ? 400 : 0
        })
          // Il popup resta lontano dai bordi (in alto a destra c'è il bottone per ingrandire).
          .bindPopup(mercatoPopup(stop, this.directionsLabel()), { autoPanPadding: [56, 56] })
          // Anche il tocco su un segnaposto apre la mappa più grande (con il suo popup).
          .on('click', () => this.mapClick.emit())
        : L.marker([stop.lat, stop.lng], { icon: classicIcon(stop) }).bindPopup(classicPopup(stop, index));
      this.markersLayer.addLayer(marker);
    });

    // Draw route polyline connecting the day's stops
    if (this.showRoute() && routeLatLngs.length > 1) {
      this.routeLine = L.polyline(routeLatLngs, mercato
        // Colore e tratteggio dal CSS (token Mercato): `.mmap-route`.
        ? { className: 'mmap-route', weight: 3, interactive: false }
        : { color: '#6366f1', weight: 4, opacity: 0.8, dashArray: '8, 8' }
      ).addTo(this.map);
    }

    // Auto-fit all bounds, solo se i luoghi sono cambiati: la posizione del telefono che si aggiorna (o uno stato
    // che cambia) non deve spostare la mappa mentre la si guarda.
    const fitKey = stops.filter(s => s.category !== 'me').map(s => `${s.id}@${s.lat},${s.lng}`).join('|');
    if (fitKey !== this.lastFitKey) {
      this.lastFitKey = fitKey;
      const bounds = L.latLngBounds(latLngs);
      this.map.fitBounds(bounds, mercato
        // Le gocce salgono di 42px dal punto e in alto a destra c'è il bottone per ingrandire.
        ? { paddingTopLeft: [32, 56], paddingBottomRight: [60, 24], maxZoom: 16, animate: false }
        : { padding: [40, 40], maxZoom: 16, animate: false });
    }
  }
}

/** Google Maps per il luogo della tappa (nome e indirizzo). */
function navigatorUrl(stop: MapStopPoint): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${stop.name} ${stop.address || ''}`)}`;
}

function classicIcon(stop: MapStopPoint): L.DivIcon {
  let emoji = '📍';
  let markerClass = 'marker-activity';
  if (stop.category === 'hotel') {
    emoji = '🏨';
    markerClass = 'marker-hotel';
  } else if (stop.category === 'food') {
    emoji = '🍕';
    markerClass = 'marker-food';
  } else if (stop.category === 'start') {
    // #181 Punto di partenza della giornata
    emoji = '🚩';
    markerClass = 'marker-start';
  }
  return L.divIcon({
    className: 'custom-div-icon',
    html: `
      <div class="custom-map-marker ${markerClass}">
        <span>${emoji}</span>
      </div>
    `,
    iconSize: [38, 38],
    iconAnchor: [19, 19],
    popupAnchor: [0, -20]
  });
}

function classicPopup(stop: MapStopPoint, index: number): string {
  // Testi dell'utente: sempre con l'escape, il popup di Leaflet usa innerHTML (#187).
  return `
    <div class="map-popup-card">
      <h4 class="popup-title">${index + 1}. ${escapeHtml(stop.name)}</h4>
      ${stop.timeSlot ? `<p style="color:#f97316;font-size:0.75rem;font-weight:700;margin:0 0 4px 0;">🕒 ${escapeHtml(stop.timeSlot)}</p>` : ''}
      ${stop.address ? `<p class="popup-address">📍 ${escapeHtml(stop.address)}</p>` : ''}
      ${stop.details ? `<p style="font-size:0.75rem;color:#475569;margin:0 0 6px 0;">💡 ${escapeHtml(stop.details)}</p>` : ''}
      <a href="${escapeHtml(navigatorUrl(stop))}" target="_blank" rel="noopener" class="popup-btn-nav">
        🚗 Apri Navigatore ➔
      </a>
    </div>
  `;
}

/** Icone Material Symbols dei punti senza numero. */
const MERCATO_ICONS: Partial<Record<MapStopPoint['category'], string>> = { start: 'flag', hotel: 'bed' };

/** Segnaposto Mercato: goccia numerata con lo stato, bandiera per la partenza, letto per l'alloggio, punto per «sei qui». */
function mercatoIcon(stop: MapStopPoint): L.DivIcon {
  if (stop.category === 'me') {
    return L.divIcon({
      className: 'mmap-icon',
      html: '<span class="mmap-me" aria-hidden="true"></span>',
      iconSize: [22, 22],
      iconAnchor: [11, 11],
      popupAnchor: [0, -12]
    });
  }
  const symbol = MERCATO_ICONS[stop.category];
  const content = symbol
    ? `<span class="material-symbols-outlined mmap-pin__icon">${symbol}</span>`
    : `<span class="mmap-pin__n">${stop.order ?? ''}</span>`;
  const kind = symbol ? `mmap-pin--${stop.category}` : `mmap-pin--${stop.state ?? 'todo'}`;
  return L.divIcon({
    className: 'mmap-icon',
    html: `<span class="mmap-pin ${kind}" aria-hidden="true"><span class="mmap-pin__body">${content}</span></span>`,
    iconSize: [34, 42],
    iconAnchor: [17, 42],
    popupAnchor: [0, -40]
  });
}

/** Titolo del segnaposto (tooltip e nome accessibile): «3. Taberna do Largo · prossima». */
function markerTitle(stop: MapStopPoint): string {
  const n = stop.order != null ? `${stop.order}. ` : '';
  // Partenza e alloggio: «Casa · Partenza della giornata».
  const extra = stop.stateLabel ?? (stop.order == null && stop.timeSlot !== stop.name ? stop.timeSlot : undefined);
  return `${n}${stop.name}${extra ? ` · ${extra}` : ''}`;
}

/** Popup con le stesse informazioni della riga; testi dell'utente sempre con l'escape (#187). */
function mercatoPopup(stop: MapStopPoint, directionsLabel: string): string {
  const n = stop.order != null ? `${stop.order}. ` : '';
  const meta = [stop.timeSlot, stop.stateLabel].filter(Boolean).map(t => escapeHtml(t!)).join(' · ');
  const directions = stop.category === 'me'
    ? ''
    : `<a href="${escapeHtml(navigatorUrl(stop))}" target="_blank" rel="noopener" class="mmap-popup__nav">${escapeHtml(directionsLabel)}</a>`;
  return `
    <div class="mmap-popup">
      <p class="mmap-popup__title popup-title">${n}${escapeHtml(stop.name)}</p>
      ${meta ? `<p class="mmap-popup__meta">${meta}</p>` : ''}
      ${stop.address ? `<p class="mmap-popup__address popup-address">${escapeHtml(stop.address)}</p>` : ''}
      ${stop.details ? `<p class="mmap-popup__details">${escapeHtml(stop.details)}</p>` : ''}
      ${directions}
    </div>
  `;
}
