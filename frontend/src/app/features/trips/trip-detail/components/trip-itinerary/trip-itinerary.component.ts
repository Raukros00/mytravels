import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { TimelineItem, buildDayTimeline, getNavigationUrl, mealOf } from '../../trip-detail.utils';
import { moveStop } from '../../../../../core/utils/day-schedule.utils';
import { MapStopPoint } from '../../../../../shared/components/map/map.model';
import { TripStopsMapComponent } from '../trip-stops-map/trip-stops-map.component';
import { TripStopRowComponent } from '../trip-stop-row/trip-stop-row.component';
import { ButtonComponent } from '../../../../../shared/components/button/button.component';
import { GeoPoint, Trip, TripActivity, TripDayStart, TripPlaceToEat } from '../../../../../core/models/trip.model';
import { TripPoll } from '../../../../../core/models/trip-poll.model';
import { I18nService } from '../../../../../core/services/i18n.service';
import { formatDistance } from '../../../../../core/utils/geo.utils';
import { TRAVEL_MODE_OPTIONS } from '../trip-day-start-modal/trip-day-start-modal.component';
import { TripPollStopComponent } from '../../../trip-polls/trip-poll-stop/trip-poll-stop.component';
import { joinMeta } from '../../../trip-live/today-summary.utils';
import {
  dayChips,
  dayLegs,
  dayTitle,
  formatKm,
  itineraryRows,
  circleTime,
  pendingDayPolls,
  startMinutes,
  stopMeta,
  walkingMeters
} from './trip-itinerary.utils';

/** Voto da una tappa «da decidere». */
export interface ItineraryVote {
  pollId: string;
  optionId: string | null;
}

/**
 * Itinerario del viaggio in stile Mercato (#231): giorni del viaggio (data, tappe, «oggi», volo), la giornata
 * scelta («5 tappe · 2 fatte · 6,4 km a piedi») con partenza (#181), tappe a cerchi e pillole, spostamenti, tappe
 * «da decidere» dei voti (#235) e «Aggiungi una tappa»; mappa sopra le tappe (#228) e, su desktop, il giorno dopo.
 * Le tappe sono righe compatte (#248, `app-trip-stop-row`) con il segno «Fatta» e, al tocco, dettagli e azioni:
 * ordine con frecce (e trascinamento, #101), orari, sposta tra i giorni (#112), modifica (#179), rimetti tra le
 * idee; posizione mancante (#178) sempre visibile. Presentazionale: i salvataggi li fa il dettaglio del viaggio.
 */
@Component({
  selector: 'app-trip-itinerary',
  standalone: true,
  imports: [TranslatePipe, TripStopsMapComponent, TripStopRowComponent, ButtonComponent, TripPollStopComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './trip-itinerary.component.html',
  styleUrl: './trip-itinerary.component.css'
})
export class TripItineraryComponent {
  private readonly translate = inject(TranslateService);
  private readonly i18n = inject(I18nService);

  readonly trip = input.required<Trip>();
  readonly tripDays = input.required<number[]>();
  readonly selectedDay = input.required<number>();
  /** Tappe del giorno, già nella sequenza della giornata. */
  readonly timelineItems = input.required<TimelineItem[]>();
  readonly mapStops = input.required<MapStopPoint[]>();
  readonly mapCenter = input.required<[number, number]>();
  readonly startDate = input<string | undefined>();
  /** Data di oggi (`yyyy-MM-dd`) dall'orologio dell'app. */
  readonly today = input.required<string>();
  /** Voti del viaggio (#235): le tappe «da decidere» del giorno. */
  readonly polls = input<readonly TripPoll[]>([]);
  readonly isPollSaving = input<(pollId: string) => boolean>(() => false);
  /** Destinazione del viaggio: "Trova sulla mappa" preferisce i luoghi vicini. */
  readonly near = input<GeoPoint | null>(null);
  /** Punto di partenza della giornata (#181), se impostato. */
  readonly dayStart = input<TripDayStart | null>(null);
  /** Indicazioni dalla partenza alla prima tappa, con il mezzo scelto (null senza tappe). */
  readonly startDirectionsUrl = input<string | null>(null);

  readonly daySelected = output<number>();
  readonly addStep = output<void>();
  readonly unassignItem = output<TimelineItem>();
  readonly editTime = output<TimelineItem>();
  /** Modifica della tappa (#179): la modale dell'attività o del locale. */
  readonly editItem = output<TimelineItem>();
  /** "Sposta" a un altro giorno (#112): pannello con i giorni e il giorno consigliato. */
  readonly moveItem = output<TimelineItem>();
  /** Nuova sequenza delle tappe del giorno (frecce o trascinamento). */
  readonly reorder = output<TimelineItem[]>();
  /** Posizione trovata e confermata per una tappa che non l'aveva. */
  readonly locate = output<{ item: TimelineItem; coordinates: GeoPoint }>();
  /** Aggiungi o modifica il punto di partenza della giornata (#181). */
  readonly editStart = output<void>();
  readonly removeStart = output<void>();
  readonly vote = output<ItineraryVote>();
  /** Segno «Fatta» della tappa (#248): fatta / di nuovo da fare, come nella guida Oggi. */
  readonly toggleDone = output<TimelineItem>();

  /** Trascinamento solo con il mouse: sui touch (dove il trascinamento HTML non funziona) ci sono le frecce. */
  protected readonly canDrag = typeof matchMedia === 'function' && matchMedia('(hover: hover) and (pointer: fine)').matches;

  /** Tappa trascinata e posizione su cui si trova. */
  protected readonly dragIndex = signal<number | null>(null);
  protected readonly dropIndex = signal<number | null>(null);
  /** Tappa aperta con dettagli e azioni (`tipo:id`), una alla volta. */
  protected readonly openStop = signal<string | null>(null);
  /** Annuncio per gli screen reader dopo uno spostamento. */
  protected readonly moveAnnouncement = signal('');

  private readonly locale = computed(() => (this.i18n.currentLang() === 'en' ? 'en-GB' : 'it-IT'));

  protected readonly days = computed(() => {
    const t = this.trip();
    const counts = new Map<number, number>();
    for (const s of [...(t.activities ?? []), ...(t.placesToEat ?? [])]) {
      if (s.assignedDay != null) counts.set(s.assignedDay, (counts.get(s.assignedDay) ?? 0) + 1);
    }
    return dayChips(this.startDate() ?? t.startDate, this.tripDays(), d => counts.get(d) ?? 0, this.today(), t.flights, this.locale());
  });

  protected readonly selected = computed(() => this.days().find(d => d.day === this.selectedDay()) ?? null);
  protected readonly title = computed(() => {
    const day = this.selected();
    return day ? dayTitle(day.date, this.locale()) : '';
  });

  private readonly startPlace = computed(() => {
    const s = this.dayStart();
    return s && (s.name || s.address) ? { name: s.name, address: s.address, coordinates: s.coordinates ?? null } : null;
  });

  private readonly legs = computed(() => dayLegs(this.timelineItems().map(i => ({
    name: i.name, address: i.address ?? null, coordinates: i.hasLocation ? i.raw.coordinates ?? null : null, skipped: i.isSkipped
  })), this.startPlace()));

  /** «5 tappe · 2 fatte · 6,4 km a piedi». */
  protected readonly summary = computed(() => {
    this.i18n.currentLang();
    const items = this.timelineItems();
    const done = items.filter(i => i.isCompleted).length;
    const meters = walkingMeters(this.legs());
    const count = (key: string, n: number) => this.translate.instant(`trip.itinerary.${key}_${n === 1 ? 'one' : 'other'}`, { count: n });
    return joinMeta([
      count('stops', items.length),
      done ? count('done', done) : null,
      meters >= 100 ? this.translate.instant('trip.itinerary.walking', { km: formatKm(meters, this.locale()) }) : null
    ]);
  });

  protected readonly dayPolls = computed(() => pendingDayPolls(this.polls(), this.selectedDay()));

  protected readonly rows = computed(() => itineraryRows(
    this.timelineItems().map(item => ({ id: item.id, startMinutes: startMinutes(item.timeLabel), item })),
    this.dayPolls()
  ));

  /** Anteprima su desktop: il giorno dopo quello scelto (le prime tappe e i voti da decidere). */
  protected readonly next = computed(() => {
    const day = this.days().find(d => d.day === this.selectedDay() + 1);
    if (!day) return null;
    const t = this.trip();
    const stops = buildDayTimeline(t.activities ?? [], t.placesToEat ?? [], day.day).slice(0, 3);
    return {
      day: day.day,
      label: this.translate.instant(this.selected()?.isToday ? 'trip.itinerary.tomorrow' : 'trip.itinerary.next_day', {
        date: dayTitle(day.date, this.locale()).toLowerCase()
      }),
      stops,
      polls: pendingDayPolls(this.polls(), day.day).slice(0, 2)
    };
  });

  protected readonly startMode = computed(() => {
    const mode = this.dayStart()?.travelMode;
    return TRAVEL_MODE_OPTIONS.find(m => m.value === mode) ?? TRAVEL_MODE_OPTIONS[0];
  });
  protected readonly firstStopName = computed(() => this.timelineItems()[0]?.name ?? '');
  protected readonly startHasLocation = computed(() => {
    const c = this.dayStart()?.coordinates;
    return c?.lat != null && c?.lng != null;
  });

  /** Meta del bottone di un giorno: «5 tappe · oggi», «volo alle 18:40». */
  protected dayMeta(day: { stops: number; isToday: boolean; flightTime: string | null }): string {
    this.i18n.currentLang();
    return joinMeta([
      this.translate.instant(`trip.itinerary.stops_${day.stops === 1 ? 'one' : 'other'}`, { count: day.stops }),
      day.isToday ? this.translate.instant('trip.itinerary.today') : null,
      day.flightTime ? this.translate.instant('trip.itinerary.flight', { time: day.flightTime }) : null
    ]);
  }

  /**
   * Riga di dettaglio della tappa: orario (se il cerchio mostra il segno o l'orario è un testo libero), pasto o
   * categoria, posti prenotati (#236), fatta o saltata. Lo spostamento lo aggiunge la riga.
   */
  protected itemMeta(item: TimelineItem): string {
    this.i18n.currentLang();
    const meal = item.type === 'food' ? mealOf(item.raw as TripPlaceToEat) : null;
    const category = item.type === 'activity' ? (item.raw as TripActivity).category : null;
    const people = item.type === 'food' ? (item.raw as TripPlaceToEat).bookedFor : null;
    const kind = meal
      ? this.translate.instant(`trip.polls.meals.${meal}`)
      : category && category !== 'other'
        ? this.translate.instant(`trip.plan.categories.${category}`)
        : this.translate.instant('trip.itinerary.visit');
    return stopMeta({
      timeLabel: item.timeLabel,
      timeInCircle: !item.isCompleted && !!circleTime(item.timeLabel),
      kind,
      booked: people ? this.translate.instant('live.guide.booked_for', { count: people }) : null,
      status: item.isCompleted
        ? this.translate.instant('live.guide.status.done')
        : item.isSkipped ? this.translate.instant('live.guide.status.skipped') : null
    });
  }

  protected toggleStop(item: TimelineItem): void {
    const key = `${item.type}:${item.id}`;
    this.openStop.update(open => (open === key ? null : key));
  }

  /** Spostamento verso la tappa: «870 m · ~14 min a piedi» o «12 km · con i mezzi». */
  protected legLabel(index: number): string | null {
    const leg = this.legs()[index];
    if (!leg) return null;
    const lang = this.i18n.currentLang() === 'en' ? 'en' : 'it';
    return leg.walk
      ? this.translate.instant('trip.itinerary.leg_walk', { distance: formatDistance(leg.meters, lang), minutes: leg.minutes })
      : this.translate.instant('trip.itinerary.leg_transit', { distance: formatDistance(leg.meters, lang) });
  }

  protected legIsWalk(index: number): boolean {
    return !!this.legs()[index]?.walk;
  }

  protected navUrl(name: string, address?: string): string {
    return getNavigationUrl(name, address);
  }

  protected located(item: TimelineItem, coordinates: GeoPoint): void {
    this.locate.emit({ item, coordinates });
  }

  protected move(index: number, delta: number): void {
    const items = this.timelineItems();
    const target = index + delta;
    if (target < 0 || target >= items.length) return;
    this.reorder.emit(moveStop(items, index, target));
    this.moveAnnouncement.set(this.translate.instant('trip.itinerary.moved', { name: items[index].name, position: target + 1, total: items.length }));
  }

  protected onDragStart(event: DragEvent, index: number): void {
    this.dragIndex.set(index);
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', this.timelineItems()[index].id);
    }
  }

  protected onDragOver(event: DragEvent, index: number): void {
    if (this.dragIndex() === null) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
    this.dropIndex.set(index);
  }

  protected onDrop(event: DragEvent, index: number): void {
    const from = this.dragIndex();
    event.preventDefault();
    this.onDragEnd();
    if (from === null || from === index) return;
    this.reorder.emit(moveStop(this.timelineItems(), from, index));
  }

  protected onDragEnd(): void {
    this.dragIndex.set(null);
    this.dropIndex.set(null);
  }
}
