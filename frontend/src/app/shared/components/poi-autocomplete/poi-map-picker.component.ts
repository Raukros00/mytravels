import {
  ChangeDetectionStrategy, Component, DestroyRef, ElementRef, afterNextRender, inject, input, output, signal, viewChild
} from '@angular/core';
import * as L from 'leaflet';
import { GeoPoint } from '../../../core/models/trip.model';
import { formatCoordinates, parseCoordinates } from '../../../core/utils/coordinates.utils';
import { OSM_COPYRIGHT_LINK } from '../../../core/services/poi.service';

/** Senza la destinazione del viaggio: l'Italia intera. */
const FALLBACK_CENTER: L.LatLngTuple = [41.9, 12.5];
const FALLBACK_ZOOM = 5;
const NEAR_ZOOM = 13;
const PICKED_ZOOM = 16;

/**
 * "Scegli sulla mappa" (#178): posizione scelta a mano per i luoghi che la ricerca non trova.
 * Si tocca la mappa (o si trascina il segnaposto) oppure si incollano coordinate o un link di una app di
 * mappe; il punto si usa solo dopo "Usa questo punto". Caricato con @defer: Leaflet non pesa sul resto.
 */
@Component({
  selector: 'app-poi-map-picker',
  templateUrl: './poi-map-picker.component.html',
  styleUrl: './poi-map-picker.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class PoiMapPickerComponent {
  /** Centro iniziale (destinazione del viaggio). */
  readonly near = input<GeoPoint | null>(null);
  /** Per gli id dei campi: più selettori nella stessa pagina (timeline). */
  readonly idPrefix = input('poi-pick');
  readonly picked = output<GeoPoint>();
  readonly cancelled = output<void>();

  protected readonly point = signal<GeoPoint | null>(null);
  protected readonly pasteError = signal<string | null>(null);
  protected readonly osmLink = OSM_COPYRIGHT_LINK;
  protected readonly format = formatCoordinates;

  private readonly container = viewChild.required<ElementRef<HTMLDivElement>>('map');
  private map: L.Map | null = null;
  private marker: L.Marker | null = null;

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const el = this.container().nativeElement;
      const near = this.near();
      this.map = L.map(el, {
        center: near ? [near.lat, near.lng] : FALLBACK_CENTER,
        zoom: near ? NEAR_ZOOM : FALLBACK_ZOOM,
        scrollWheelZoom: false
      });
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '© OpenStreetMap contributors'
      }).addTo(this.map);
      this.map.on('click', (e: L.LeafletMouseEvent) => this.setPoint({ lat: e.latlng.lat, lng: e.latlng.lng }, false));
      // Dentro una modale o un pannello appena aperto le dimensioni arrivano dopo: la mappa le rilegge.
      const resize = new ResizeObserver(() => this.map?.invalidateSize());
      resize.observe(el);
      destroyRef.onDestroy(() => {
        resize.disconnect();
        this.map?.remove();
        this.map = null;
      });
    });
  }

  /** Coordinate o link incollati: il segnaposto si sposta lì; testo non riconosciuto = errore, punto invariato. */
  protected applyPasted(text: string): void {
    if (!text.trim()) {
      this.pasteError.set(null);
      return;
    }
    const parsed = parseCoordinates(text);
    if (parsed.kind === 'ok') {
      this.pasteError.set(null);
      this.setPoint(parsed.point, true);
    } else {
      this.pasteError.set(parsed.kind === 'short-link'
        ? 'I link brevi di Google Maps non contengono le coordinate: in Google Maps tieni premuto sul punto e copia i numeri che compaiono (es. 37.7987, 12.4342).'
        : 'Non riconosco queste coordinate. Esempi: 37.7987, 12.4342 oppure un link di Google Maps.');
    }
  }

  protected confirm(): void {
    const point = this.point();
    if (point) this.picked.emit(point);
  }

  private setPoint(raw: GeoPoint, center: boolean): void {
    const point = { lat: Math.round(raw.lat * 1e6) / 1e6, lng: Math.round(raw.lng * 1e6) / 1e6 };
    this.point.set(point);
    if (!this.map) return;
    if (!this.marker) {
      this.marker = L.marker([point.lat, point.lng], {
        draggable: true,
        keyboard: false,
        icon: L.divIcon({
          className: 'pick-marker-icon',
          html: '<span class="pick-marker"><span class="material-symbols-outlined">location_on</span></span>',
          iconSize: [36, 36],
          iconAnchor: [18, 34]
        })
      }).addTo(this.map);
      this.marker.on('dragend', () => {
        const ll = this.marker!.getLatLng();
        this.setPoint({ lat: ll.lat, lng: ll.lng }, false);
      });
    } else {
      this.marker.setLatLng([point.lat, point.lng]);
    }
    if (center) this.map.setView([point.lat, point.lng], Math.max(this.map.getZoom(), PICKED_ZOOM), { animate: false });
  }
}
