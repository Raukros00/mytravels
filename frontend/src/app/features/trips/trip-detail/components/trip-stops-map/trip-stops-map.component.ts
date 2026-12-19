import { ChangeDetectionStrategy, Component, ViewEncapsulation, computed, input, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { InteractiveMapComponent } from '../../../../../shared/components/map/interactive-map.component';
import { MapStopPoint } from '../../../../../shared/components/map/map.model';
import { IconButtonComponent } from '../../../../../shared/components/icon-button/icon-button.component';
import { dayMapSummary } from '../../trip-map.utils';

/**
 * Mappa delle tappe della giornata in stile Mercato (#228), sopra «Le tappe di oggi» (Oggi) e sopra le tappe del
 * giorno (Itinerario). Compatta e ferma (la pagina scorre sopra, l'elenco resta il contenuto principale); un tocco
 * sulla mappa o il bottone la aprono più grande e trascinabile, Esc o il bottone la richiudono.
 * L'etichetta riassume la giornata («Mappa delle tappe di oggi: 5 luoghi, 2 fatti»); l'elenco sotto è l'alternativa
 * testuale. Va caricata con `@defer`.
 */
@Component({
  selector: 'app-trip-stops-map',
  imports: [TranslatePipe, InteractiveMapComponent, IconButtonComponent],
  template: `
    @let s = summary();
    @let places = ('trip.map.places_' + (s.places === 1 ? 'one' : 'other')) | translate: { count: s.places };
    @let done = ('trip.map.done_' + (s.done === 1 ? 'one' : 'other')) | translate: { count: s.done };
    <div class="tsm" [class.tsm--open]="expanded()" data-cy="stops-map" [attr.data-expanded]="expanded()">
      <app-interactive-map
        variant="mercato"
        [stops]="stops()"
        [defaultCenter]="center()"
        [interactive]="expanded()"
        [ariaLabel]="(day() ? 'trip.map.label_day' : 'trip.map.label_today') | translate: { day: day(), places: places, done: done }"
        [directionsLabel]="'trip.map.directions' | translate"
        [emptyMessage]="'trip.map.empty' | translate"
        (mapClick)="expanded.set(true)" />
      <button app-icon-button type="button" class="tsm__toggle" [icon]="expanded() ? 'close_fullscreen' : 'open_in_full'"
        [label]="(expanded() ? 'trip.map.collapse' : 'trip.map.expand') | translate" [showTitle]="true"
        [attr.aria-expanded]="expanded()" (click)="expanded.set(!expanded())"></button>
    </div>
  `,
  // Senza incapsulamento: segnaposto, percorso e popup li crea Leaflet fuori da Angular (classi `tsm`/`mmap`).
  styleUrls: ['./trip-stops-map.component.css', './trip-stops-map.leaflet.css'],
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(keydown.escape)': 'expanded.set(false)' },
})
export class TripStopsMapComponent {
  readonly stops = input.required<MapStopPoint[]>();
  readonly center = input.required<[number, number]>();
  /** Giorno dell'itinerario; senza, è la mappa di oggi. */
  readonly day = input<number | null>(null);

  protected readonly expanded = signal(false);
  protected readonly summary = computed(() => dayMapSummary(this.stops()));
}
