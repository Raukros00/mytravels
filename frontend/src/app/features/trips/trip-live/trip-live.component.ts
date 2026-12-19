import { ChangeDetectionStrategy, Component, computed, effect, inject, linkedSignal, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { map } from 'rxjs';
import { TripService } from '../../../core/services/trip.service';
import { ClockService } from '../../../core/services/clock.service';
import { LiveTripService } from '../../../core/services/live-trip.service';
import { MapsPreferenceService } from '../../../core/services/maps-preference.service';
import { I18nService } from '../../../core/services/i18n.service';
import { TripActivity, TripPlaceToEat } from '../../../core/models/trip.model';
import { todayIso } from '../../../core/utils/date.utils';
import { TimeRange, effectiveTimes, toMinutes } from '../../../core/utils/day-schedule.utils';
import {
  LiveStopInput,
  LiveStopStatus,
  computeLiveDay,
  minutesOfDay,
  tripDayDate,
  tripDayInfo
} from '../../../core/utils/live-day.utils';
import {
  RankedPlace,
  SuggestPlace,
  SuggestStop,
  Suggestion,
  SuggestionAction,
  SuggestionsResult,
  computeSuggestions
} from '../../../core/utils/live-suggestions.utils';
import { MAPS_APP_LABELS, MapPlace, MapsApp, TravelMode, formatWalkEstimate, isRoutable, walkEstimate } from '../../../core/utils/directions.utils';
import { TimelineItem, buildDayTimeline, mealOf } from '../trip-detail/trip-detail.utils';
import { TripMovePanelComponent } from '../trip-move/trip-move-panel.component';
import { MoveUndoBarComponent } from '../trip-move/move-undo-bar.component';
import { StopRef, recoverStops } from '../trip-move/stop-move.service';
import { LiveWeatherComponent } from './live-weather.component';
import { OfflineBannerComponent } from '../../../shared/components/offline-banner/offline-banner.component';
import { LiveLocationService } from './live-location.service';
import { LiveLocationComponent } from './live-location.component';
import { ArrivalStop } from '../../../core/utils/location.utils';
import { LiveSuggestionsComponent, SuggestionActionEvent, SuggestionPickEvent } from './live-suggestions.component';
import { TripStopsMapComponent } from '../trip-detail/components/trip-stops-map/trip-stops-map.component';
import { dayMapLabels, dayMapPoints, pinStateFromLive } from '../trip-detail/trip-map.utils';
import { TagComponent } from '../../../shared/components/tag/tag.component';
import { TileComponent } from '../../../shared/components/tile/tile.component';
import { ButtonComponent } from '../../../shared/components/button/button.component';
import { ProgressBarComponent } from '../../../shared/components/progress-bar/progress-bar.component';
import { TripPollStopComponent } from '../trip-polls/trip-poll-stop/trip-poll-stop.component';
import { TripPollsStore } from '../trip-polls/data-access/trip-polls.store';
import { TripPoll } from '../../../core/models/trip-poll.model';
import { insertionIndex, isWaitingForMe, pendingMealPolls } from '../trip-polls/trip-poll.utils';
import { daysToReturn, doneProgress, formatAmount, joinMeta, todaySpending } from './today-summary.utils';

const DISMISSED_KEY = 'wb_live_dismissed';

/** Come arrivare a una tappa (#106): da dove si parte e la stima a piedi dalla partenza. */
interface StopLeg {
  origin: MapPlace | null;
  /** La partenza è l'alloggio (prima tappa della giornata). */
  fromHome: boolean;
  /** #181: la partenza è il punto di partenza della giornata (prima tappa). */
  fromStart?: boolean;
  /** #181: mezzo scelto per arrivare alla prima tappa dal punto di partenza. */
  mode?: TravelMode;
  /** #108: la partenza è la posizione del telefono (tappa in corso o prossima, con la posizione attiva). */
  fromHere?: boolean;
  /** "1,2 km · ~15 min a piedi", solo se partenza e tappa hanno coordinate. */
  walk: string | null;
}

/** Una tappa della giornata nella guida: la voce dell'itinerario più orari e stato. */
interface LiveStop extends LiveStopInput {
  item: TimelineItem;
}

/** Una riga delle tappe di oggi: una tappa della giornata o un voto del pasto «da decidere» (#230). */
interface DayRow {
  key: string;
  stop?: LiveStop;
  poll?: TripPoll;
}

/**
 * Modalità "In viaggio" (#103): guida della giornata da usare in giro col telefono. Dal #227 è il contenuto della
 * sezione Oggi del viaggio durante il viaggio (montata dal dettaglio; `/trips/:id/live` porta lì).
 * Adesso (tappa in corso o prossima, con Fatto / Salta / Indicazioni), Dopo (le 1–2 successive) e la
 * Giornata con lo stato di ogni tappa. La logica è in core/utils/live-day.utils.ts (funzioni pure).
 * #112: "Sposta" sulle tappe, lista "Da recuperare" dei giorni passati e ripasso di fine giornata.
 * #105: suggerimenti contestuali (core/utils/live-suggestions.utils.ts) con le loro azioni.
 * #106: indicazioni con i mezzi pubblici nell'app di mappe del dispositivo e stima a piedi tra le tappe.
 * #111: meteo della giornata nell'intestazione (LiveWeatherComponent).
 * #109: uso offline (dati salvati, banner e modifiche in coda: OfflineBannerComponent, OfflineQueueService).
 * #230: stile Mercato. «Adesso» nell'hero, «Le tappe di oggi» con le fatte spuntate e le tappe «da decidere» dei
 * voti del pasto (#235), riepilogo con spesi oggi, voti che aspettano l'utente e giorni al ritorno.
 */
@Component({
  selector: 'app-trip-live',
  standalone: true,
  imports: [RouterLink, TranslatePipe, TripMovePanelComponent, MoveUndoBarComponent, LiveSuggestionsComponent, LiveWeatherComponent,
    OfflineBannerComponent, LiveLocationComponent, TripStopsMapComponent, TagComponent, TileComponent, ButtonComponent,
    ProgressBarComponent, TripPollStopComponent],
  // #108: posizione solo mentre la guida è aperta (il servizio si ferma con la pagina).
  providers: [LiveLocationService],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:visibilitychange)': 'onVisibilityChange()' },
  templateUrl: './trip-live.component.html',
  styleUrl: './trip-live.component.css'
})
export class TripLiveComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly tripService = inject(TripService);
  protected readonly clock = inject(ClockService);
  private readonly liveTrips = inject(LiveTripService);
  private readonly translate = inject(TranslateService);
  private readonly i18n = inject(I18nService);
  private readonly location = inject(LiveLocationService);
  protected readonly maps = inject(MapsPreferenceService);
  protected readonly mapsLabels = MAPS_APP_LABELS;
  protected readonly polls = inject(TripPollsStore);

  private readonly tripId = toSignal(
    this.route.paramMap.pipe(map(params => params.get('id'))),
    { initialValue: this.route.snapshot.paramMap.get('id') }
  );

  protected readonly trip = computed(() => {
    const id = this.tripId();
    return id ? this.tripService.getTripById(id) : undefined;
  });

  /**
   * Sempre la copia del server all'apertura: tappe segnate dagli altri membri comprese.
   * #109: precaricata anche per l'uso offline (viaggio e membri restano salvati sul dispositivo).
   */
  private readonly loadTrip = effect(() => {
    const id = this.tripId();
    if (id) {
      this.tripService.prefetchForOffline(id);
      this.polls.load(id);
    }
  });

  protected readonly today = computed(() => todayIso(this.clock.now()));

  /** Più viaggi in corso oggi: selettore in alto (#104). */
  protected readonly ongoingTrips = computed(() => {
    const list = this.liveTrips.ongoingTrips();
    return list.length > 1 ? [...list].sort((a, b) => a.title.localeCompare(b.title, 'it')) : [];
  });

  /** Viaggio aperto durante il viaggio: all'apertura dell'app si riparte da qui (#104). */
  private readonly rememberTrip = effect(() => {
    const t = this.trip();
    if (t && this.dayInfo()?.state === 'during') this.liveTrips.markUsed(t.id);
  });

  protected readonly dayInfo = computed(() => {
    const t = this.trip();
    return t ? tripDayInfo(t.startDate, t.endDate, this.today()) : null;
  });

  /** Tappe del giorno di oggi in sequenza, con orari effettivi e stato. */
  protected readonly stops = computed<LiveStop[]>(() => {
    const t = this.trip();
    const info = this.dayInfo();
    if (!t || info?.state !== 'during') return [];
    return buildDayTimeline(t.activities ?? [], t.placesToEat ?? [], info.dayNumber).map(item => toLiveStop(item));
  });

  protected readonly nowMinutes = computed(() => minutesOfDay(this.clock.now()));

  protected readonly live = computed(() => computeLiveDay(this.stops(), this.nowMinutes()));

  private readonly dismissedKey = computed(() => {
    const id = this.tripId();
    return id ? `${DISMISSED_KEY}:${id}:${this.today()}` : null;
  });

  /** Suggerimenti chiusi ("Ignora", "Sì") per questo viaggio e oggi, ricordati sul dispositivo (#105). */
  private readonly dismissed = linkedSignal<ReadonlySet<string>>(() => {
    const key = this.dismissedKey();
    return new Set(key ? readList(key) : []);
  });

  /** Suggerimento principale e secondari (#105). */
  protected readonly suggestions = computed<SuggestionsResult>(() => {
    const t = this.trip();
    const info = this.dayInfo();
    if (!t || info?.state !== 'during') return { primary: null, secondary: [] };
    const now = this.clock.now();
    const places: SuggestPlace[] = (t.placesToEat ?? [])
      .filter(p => !p.isVisited && (p.assignedDay == null || (p.assignedDay === info.dayNumber && !p.isSkipped)))
      .map(p => ({
        id: p.id, name: p.name, address: p.address || null, meal: mealOf(p), coordinates: p.coordinates ?? null,
        today: p.assignedDay === info.dayNumber
      }));
    return computeSuggestions({
      nowMinutes: minutesOfDay(now),
      weekday: now.getDay(),
      stops: this.stops().map(toSuggestStop),
      places,
      accommodation: t.accommodation?.name ? { name: t.accommodation.name, coordinates: t.accommodation.coordinates ?? null } : null,
      dismissed: this.dismissed()
    });
  });

  /** Link delle azioni dei suggerimenti: indicazioni, "Andiamo", biglietti / prenotazione. */
  protected readonly suggestionUrl = (s: Suggestion, action: SuggestionAction): string | null => {
    if (action === 'link') return s.url ?? null;
    if (action !== 'directions' && action !== 'go') return null;
    const stop = s.stopId ? this.findStop(s.stopId) : null;
    if (stop) return this.stopDirections(stop);
    return this.homeDirections();
  };

  /** Indicazioni per un locale proposto per il pasto: si parte dalla tappa in corso o dalla precedente. */
  protected readonly placeUrl = (place: RankedPlace): string => this.maps.url(place, this.hereOrigin());

  /**
   * Per ogni tappa (#106): partenza = tappa precedente non saltata, per la prima l'alloggio; stima a piedi se
   * entrambe hanno coordinate.
   */
  protected readonly legs = computed(() => {
    const lang = this.i18n.currentLang();
    const start = this.dayStart();
    // #181: la giornata parte dal punto di partenza, se c'è; altrimenti dall'alloggio.
    const home = start?.place ?? this.homePlace();
    const result = new Map<string, StopLeg>();
    let previous: MapPlace | null = null;
    // #108: con la posizione attiva, verso la tappa in corso o la prossima si parte da dove si è davvero.
    const me = this.myPlace();
    const focusId = this.live().focus?.id ?? null;
    for (const stop of this.stops()) {
      const here = placeOf(stop);
      const fromHere = !!me && stop.id === focusId;
      const origin = fromHere ? me : previous ?? home;
      const firstFromStart = !fromHere && !previous && !!start;
      // In auto o con i mezzi la stima a piedi non ha senso (Palermo → Marsala).
      const estimate = firstFromStart && start.mode !== 'walking' ? null : walkEstimate(origin, here);
      result.set(stop.id, {
        origin, fromHome: !fromHere && !previous && !!home && !start, fromStart: firstFromStart, fromHere,
        mode: firstFromStart ? start.mode : undefined, walk: estimate ? formatWalkEstimate(estimate, lang) : null
      });
      if (!stop.skipped && isRoutable(here)) previous = here;
    }
    return result;
  });

  /** Tappa di cui è aperto il pannello "Sposta" (#112). */
  protected readonly moving = signal<StopRef | null>(null);

  /** Da recuperare (#112): saltate o non fatte nei giorni passati (quelle di oggi sono nella Giornata). */
  protected readonly toRecover = computed(() => {
    const t = this.trip();
    const info = this.dayInfo();
    if (!t || info?.state !== 'during') return [];
    return recoverStops(t, info.dayNumber).filter(s => s.assignedDay !== info.dayNumber);
  });

  /** Ripasso di fine giornata (#112): tappe di oggi rimaste da fare o saltate. */
  protected readonly leftToday = computed(() =>
    this.live().phase === 'finished' ? this.stops().filter(s => !s.done) : []
  );

  protected readonly leftTodayNames = computed(() => this.leftToday().map(s => s.item.name).join(', '));

  private readonly locale = computed(() => (this.i18n.currentLang() === 'en' ? 'en-GB' : 'it-IT'));

  protected readonly todayLabel = computed(() => longDate(this.today(), this.locale()));

  protected readonly clockLabel = computed(() => {
    const now = this.clock.now();
    return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  });

  /** Le prime tappe di domani, per la fine della giornata. */
  protected readonly tomorrowStops = computed(() => {
    const t = this.trip();
    const info = this.dayInfo();
    if (!t || !info || info.state !== 'during' || info.isLastDay) return [];
    return buildDayTimeline(t.activities ?? [], t.placesToEat ?? [], info.dayNumber + 1).slice(0, 3);
  });

  /** Giornata vuota: idee non ancora assegnate a un giorno (backlog). */
  protected readonly backlog = computed(() => {
    const t = this.trip();
    if (!t) return [];
    const activities = (t.activities ?? []).filter(a => a.assignedDay == null)
      .map(a => ({ type: 'activity' as const, id: a.id, name: a.name, address: a.address }));
    const places = (t.placesToEat ?? []).filter(p => p.assignedDay == null)
      .map(p => ({ type: 'food' as const, id: p.id, name: p.name, address: p.address }));
    return [...activities, ...places].slice(0, 4);
  });

  protected readonly tomorrowLabel = computed(() => {
    const t = this.trip();
    const info = this.dayInfo();
    return t && info ? longDate(tripDayDate(t.startDate, info.dayNumber + 1), this.locale()) : '';
  });

  /** «In corso», «La giornata inizia alle 09:00», «Prossima tappa tra 25 min». */
  protected readonly focusTiming = computed(() => {
    const lang = this.i18n.currentLang();
    const live = this.live();
    const stop = live.focus;
    if (!stop) return '';
    if (live.focusKind === 'current') return this.translate.instant(stop.times ? 'live.guide.timing_current' : 'live.guide.timing_current_no_time');
    if (live.phase === 'before' && stop.times) return this.translate.instant('live.guide.timing_starts', { time: stop.times.start });
    return this.translate.instant('live.guide.timing_next', { wait: formatWait(live.minutesToFocus ?? 0, lang) });
  });

  /** «2 tappe fatte · 1 saltata · 1 rimasta da fare». */
  protected readonly finishedCounts = computed(() => {
    this.i18n.currentLang();
    const live = this.live();
    const count = (key: string, n: number) => this.translate.instant(`live.guide.${key}_${n === 1 ? 'one' : 'other'}`, { count: n });
    return joinMeta([
      count('count_done', live.doneCount),
      live.skippedCount ? count('count_skipped', live.skippedCount) : null,
      live.remaining.length ? count('count_remaining', live.remaining.length) : null
    ]);
  });

  /** «2 di 5 fatte» e la barra (#230). */
  protected readonly progress = computed(() => doneProgress(this.stops()));

  /** Voti del pasto di oggi ancora da decidere (#235): tappe «da decidere» tra le tappe di oggi. */
  protected readonly todayPolls = computed(() => {
    const info = this.dayInfo();
    return info?.state === 'during' ? pendingMealPolls(this.polls.polls(this.tripId()), info.dayNumber) : [];
  });

  /** Le tappe di oggi con i voti «da decidere» al loro orario. */
  protected readonly dayRows = computed<DayRow[]>(() => {
    const stops = this.stops();
    const rows: DayRow[] = stops.map(stop => ({ key: stop.id, stop }));
    const minutes = stops.map(s => (s.times ? toMinutes(s.times.start) : null));
    // Dal più tardi, così gli indici delle tappe restano validi.
    for (const poll of [...this.todayPolls()].reverse()) {
      rows.splice(insertionIndex(minutes, poll), 0, { key: `poll:${poll.id}`, poll });
    }
    return rows;
  });

  /** Voti aperti del viaggio in cui l'utente non ha ancora votato («2 voti che aspettano te»). */
  protected readonly waitingPolls = computed(() => this.polls.polls(this.tripId()).filter(isWaitingForMe));
  protected readonly showWaiting = signal(false);

  protected toggleWaiting(): void {
    this.showWaiting.update(v => !v);
  }

  protected votePoll(pollId: string, optionId: string | null): void {
    const id = this.tripId();
    if (id) this.polls.vote(id, pollId, optionId);
  }

  /** Spesi oggi e quota a testa (#230), dalle spese del viaggio con la data di oggi. */
  private readonly spending = computed(() => todaySpending(this.trip()?.expenses ?? [], this.today()));
  private readonly currency = computed(() => this.trip()?.currency || 'EUR');
  protected readonly spentLabel = computed(() => formatAmount(this.spending().total, this.currency(), this.locale()));
  protected readonly spentText = computed(() => {
    this.i18n.currentLang();
    const s = this.spending();
    return s.total
      ? this.translate.instant('live.guide.spent_each', { amount: formatAmount(s.perPerson, this.currency(), this.locale()) })
      : this.translate.instant('live.guide.spent');
  });

  /** Giorni al ritorno (riepilogo su desktop). */
  protected readonly returnDays = computed(() => daysToReturn(this.dayInfo()));

  /** Il sottotitolo di una tappa: orario, pasto, posti prenotati (#236) e note dell'attività. */
  protected stopMeta(stop: LiveStop): string {
    const raw = stop.item.raw;
    const meal = stop.item.type === 'food' ? mealOf(raw as TripPlaceToEat) : null;
    const people = this.bookedFor(stop);
    return joinMeta([
      stop.item.timeLabel,
      meal ? this.translate.instant(`trip.polls.meals.${meal}`) : null,
      people ? this.translate.instant('live.guide.booked_for', { count: people }) : null,
      stop.item.type === 'activity' ? raw.notes : null
    ]);
  }

  /** «prenotato per 4» (#236): posti prenotati del ristorante. */
  protected bookedFor(stop: LiveStop): number | null {
    return stop.item.type === 'food' ? (stop.item.raw as TripPlaceToEat).bookedFor ?? null : null;
  }

  /** Da dove parte la stima a piedi: posizione, partenza della giornata, alloggio o tappa precedente. */
  protected legFromKey(stop: LiveStop): string {
    const leg = this.leg(stop);
    if (leg?.fromHere) return 'live.directions.from_here';
    if (leg?.fromStart) return 'live.directions.from_start';
    if (leg?.fromHome) return 'live.directions.from_home';
    return 'live.directions.from_previous';
  }

  /** Link a biglietti o prenotazione di un'attività. */
  protected bookingUrl(stop: LiveStop): string | null {
    return stop.item.type === 'activity' ? (stop.item.raw as TripActivity).bookingUrl || null : null;
  }

  protected statusOf(stop: LiveStop): LiveStopStatus {
    return this.live().statuses.get(stop.id) ?? 'todo';
  }

  /** Indicazioni con i mezzi pubblici verso la tappa, dalla tappa precedente (o dall'alloggio) se non si sa dove si è. */
  protected stopDirections(stop: LiveStop): string {
    const leg = this.legs().get(stop.id);
    return this.maps.url(placeOf(stop), leg?.origin ?? null, this.maps.app(), leg?.mode ?? 'transit');
  }

  /** Indicazioni per tornare all'alloggio: dall'ultima tappa con un luogo, se non si sa dove si è. */
  protected homeDirections(): string | null {
    const home = this.homePlace();
    return home ? this.maps.url(home, this.myPlace() ?? this.lastPlace()) : null;
  }

  protected leg(stop: LiveStop): StopLeg | null {
    return this.legs().get(stop.id) ?? null;
  }

  protected chooseMapsApp(app: MapsApp): void {
    this.maps.setApp(app);
  }

  /** #181: punto di partenza di oggi (luogo e mezzo), se impostato. */
  private readonly dayStart = computed<{ place: MapPlace; mode: TravelMode } | null>(() => {
    const day = this.dayInfo()?.dayNumber;
    const s = day ? this.trip()?.dayStarts?.find(d => d.day === day) : null;
    return s && (s.name || s.address)
      ? { place: { name: s.name, address: s.address, coordinates: s.coordinates ?? null }, mode: s.travelMode }
      : null;
  });

  private homePlace(): MapPlace | null {
    const home = this.trip()?.accommodation;
    return home?.name || home?.address ? { name: home.name, address: home.address, coordinates: home.coordinates ?? null } : null;
  }

  /** #108: la posizione del telefono come luogo di partenza (solo se attiva). */
  private myPlace(): MapPlace | null {
    const p = this.location.position();
    if (!p || this.location.status() !== 'on') return null;
    return { name: this.translate.instant('live.location.my_position'), address: null, coordinates: { lat: p.lat, lng: p.lng } };
  }

  /**
   * Dove si è adesso: la posizione del telefono se attiva (#108), altrimenti secondo il programma
   * (la tappa in corso, altrimenti la precedente, altrimenti l'alloggio).
   */
  private hereOrigin(): MapPlace | null {
    const me = this.myPlace();
    if (me) return me;
    const live = this.live();
    if (live.focus && live.focusKind === 'current' && isRoutable(placeOf(live.focus))) return placeOf(live.focus);
    if (live.focus) return this.legs().get(live.focus.id)?.origin ?? null;
    return this.lastPlace();
  }

  /** L'ultima tappa della giornata (non saltata) con un luogo, altrimenti `null`. */
  private lastPlace(): MapPlace | null {
    const stops = this.stops().filter(s => !s.skipped).map(placeOf).filter(isRoutable);
    return stops[stops.length - 1] ?? null;
  }

  protected markDone(stop: LiveStop): void {
    this.save(stop, true, false, `"${stop.item.name}" fatto ✓`);
  }

  protected skip(stop: LiveStop): void {
    this.save(stop, false, true, `"${stop.item.name}" saltato.`);
  }

  protected openMove(ref: StopRef): void {
    this.moving.set({ type: ref.type, id: ref.id });
  }

  /** Torna "da fare" (annulla Fatto o Salta). */
  protected restore(stop: LiveStop): void {
    this.save(stop, false, false, `"${stop.item.name}" di nuovo da fare.`);
  }

  /** Giornata vuota: aggiunge un'idea del backlog a oggi (in fondo, in base all'orario). */
  protected addToToday(entry: { type: 'activity' | 'food'; id: string }): void {
    const t = this.trip();
    const info = this.dayInfo();
    if (!t || !info) return;
    const changes = { assignedDay: info.dayNumber, dayOrder: null };
    if (entry.type === 'activity') this.tripService.updateActivity(t.id, entry.id, changes, 'Aggiunta alla giornata di oggi.');
    else this.tripService.updatePlaceToEat(t.id, entry.id, changes, 'Aggiunto alla giornata di oggi.');
  }

  /** Azioni dei suggerimenti (#105): Salta e Sposta usano il flusso della #112. */
  protected onSuggestionAction({ suggestion, action }: SuggestionActionEvent): void {
    const stop = suggestion.stopId ? this.findStop(suggestion.stopId) : null;
    switch (action) {
      case 'done':
        if (stop) this.markDone(stop);
        break;
      case 'skip':
        if (stop) this.skip(stop);
        break;
      case 'move':
        if (stop) this.openMove(stop.item);
        break;
      case 'booked':
      case 'ignore':
        this.dismiss(suggestion.id);
        break;
    }
  }

  /**
   * Scelta di un locale per il pasto: va nella giornata di oggi per quel pasto. Al posto di quello in programma
   * ("Scegli un altro") prende i suoi orari, e quello in programma viene saltato (finisce in "Da recuperare").
   */
  protected onSuggestionPick({ suggestion, place }: SuggestionPickEvent): void {
    const t = this.trip();
    const info = this.dayInfo();
    if (!t || !info) return;
    const meal = String(suggestion.params['meal'] ?? '');
    const mealWord = this.translate.instant(`live.suggest.meals.${meal}`);
    const planned = suggestion.kind === 'meal-planned' && suggestion.stopId ? this.findStop(suggestion.stopId) : null;
    const changes: Partial<TripPlaceToEat> = {
      assignedDay: info.dayNumber,
      assignedMeal: (meal || null) as TripPlaceToEat['assignedMeal'],
      dayOrder: null,
      isSkipped: false
    };
    if (planned) {
      const raw = planned.item.raw as TripPlaceToEat;
      Object.assign(changes, { startTime: raw.startTime ?? null, endTime: raw.endTime ?? null, timeSlot: raw.timeSlot ?? '' });
      this.tripService.updatePlaceToEat(t.id, place.id, changes,
        this.translate.instant('live.suggest.picked_instead', { name: place.name, old: planned.item.name }));
      this.save(planned, false, true, `"${planned.item.name}" saltato.`);
    } else {
      this.tripService.updatePlaceToEat(t.id, place.id, changes, this.translate.instant('live.suggest.picked', { name: place.name, meal: mealWord }));
    }
  }

  private dismiss(id: string): void {
    const next = new Set(this.dismissed());
    next.add(id);
    this.dismissed.set(next);
    const key = this.dismissedKey();
    if (key) writeList(key, [...next]);
  }

  /**
   * #228 Mappa delle tappe di oggi sopra «Giornata»: numeri e stati delle righe, partenza della giornata (#181),
   * alloggio e posizione del telefono (#108), se attiva.
   */
  protected readonly mapStops = computed(() => {
    const t = this.trip();
    const info = this.dayInfo();
    if (!t || info?.state !== 'during') return [];
    this.i18n.currentLang();
    const start = t.dayStarts?.find(d => d.day === info.dayNumber);
    const hotel = t.accommodation;
    const me = this.location.status() === 'on' ? this.location.position() : null;
    return dayMapPoints({
      stops: this.stops().map(stop => ({
        id: stop.id,
        type: stop.item.type,
        name: stop.item.name,
        address: stop.item.address,
        coordinates: stop.item.raw.coordinates ?? null,
        timeLabel: stop.item.timeLabel,
        details: stop.item.type === 'food' ? (stop.item.raw as TripPlaceToEat).specialties : stop.item.raw.notes,
        state: pinStateFromLive(this.statusOf(stop))
      })),
      start: start ? { name: start.name, address: start.address, coordinates: start.coordinates ?? null } : null,
      hotel: hotel ? { name: hotel.name, address: hotel.address, coordinates: hotel.coordinates ?? null } : null,
      me: me ? { lat: me.lat, lng: me.lng } : null,
      labels: dayMapLabels(key => this.translate.instant(key))
    });
  });

  /** La mappa compare solo se almeno una tappa di oggi ha una posizione vera. */
  protected readonly hasMapStops = computed(() => this.mapStops().some(p => p.order != null));

  /** Centro di riserva della mappa: l'alloggio o la destinazione (la vista poi si adatta alle tappe). */
  protected readonly mapCenter = computed<[number, number]>(() => {
    const t = this.trip();
    const c = t?.accommodation?.coordinates;
    if (c) return [c.lat, c.lng];
    if (t?.destinationLat != null && t.destinationLng != null) return [t.destinationLat, t.destinationLng];
    const first = this.mapStops()[0];
    return first ? [first.lat, first.lng] : [41.9028, 12.4964];
  });

  /** #108: tappe di oggi per la proposta "Sei arrivato?". */
  protected readonly arrivalStops = computed<ArrivalStop[]>(() => this.stops().map(s => ({
    id: s.id, name: s.item.name, coordinates: s.item.raw.coordinates ?? null, done: s.done, skipped: s.skipped
  })));

  /** #108: "Sei arrivato a X? Segna come visitata". */
  protected onArrived(stopId: string): void {
    const stop = this.findStop(stopId);
    if (stop) this.markDone(stop);
  }

  private findStop(id: string): LiveStop | null {
    return this.stops().find(s => s.id === id) ?? null;
  }

  /** Tornando sull'app: ora aggiornata e tappe segnate nel frattempo dagli altri membri. */
  protected onVisibilityChange(): void {
    // #108: niente posizione con la pagina nascosta.
    if (document.visibilityState !== 'visible') {
      this.location.pause();
      return;
    }
    this.location.resume();
    this.clock.tick();
    const id = this.tripId();
    if (id) this.tripService.ensureTripLoaded(id);
    this.liveTrips.refresh().subscribe();
    if (id) this.polls.load(id);
  }

  /** Fatto / saltato con l'endpoint della singola tappa: gli altri membri lo vedono al prossimo caricamento. */
  private save(stop: LiveStop, done: boolean, skipped: boolean, message: string): void {
    const t = this.trip();
    if (!t) return;
    if (stop.item.type === 'activity') {
      this.tripService.updateActivity(t.id, stop.item.id, { isCompleted: done, isSkipped: skipped }, message);
    } else {
      this.tripService.updatePlaceToEat(t.id, stop.item.id, { isVisited: done, isSkipped: skipped }, message);
    }
  }

}

function toLiveStop(item: TimelineItem): LiveStop {
  const raw = item.raw;
  const times: TimeRange | null = effectiveTimes({
    ...raw,
    assignedMeal: item.type === 'food' ? mealOf(raw as TripPlaceToEat) : null
  });
  return {
    id: `${item.type}:${item.id}`,
    item,
    times: times ? { start: times.start, end: times.end } : null,
    done: !!item.isCompleted,
    skipped: !!item.isSkipped
  };
}

/** Il luogo di una tappa per le indicazioni: coordinate, nome e indirizzo. */
function placeOf(stop: LiveStop): MapPlace {
  return { name: stop.item.name, address: stop.item.address ?? null, coordinates: stop.item.raw.coordinates ?? null };
}

/** I dati di una tappa che servono ai suggerimenti (#105). */
function toSuggestStop(stop: LiveStop): SuggestStop {
  const raw = stop.item.raw;
  const isActivity = stop.item.type === 'activity';
  const activity = isActivity ? (raw as TripActivity) : null;
  return {
    id: stop.id,
    times: stop.times,
    done: stop.done,
    skipped: stop.skipped,
    type: stop.item.type,
    name: stop.item.name,
    meal: isActivity ? null : mealOf(raw as TripPlaceToEat),
    openingHours: raw.openingHours ?? null,
    closingDays: raw.closingDays ?? null,
    bookingRequired: !!raw.bookingRequired,
    ticketsRequired: !!activity?.ticketsRequired,
    ticketPrice: activity?.ticketPrice ?? null,
    currency: activity?.currency ?? null,
    bookingUrl: activity?.bookingUrl ?? null,
    coordinates: raw.coordinates ?? null
  };
}

/** Liste salvate sul dispositivo (localStorage può mancare o essere bloccato: in quel caso non si ricorda nulla). */
function readList(key: string): string[] {
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? '[]');
    return Array.isArray(value) ? value.filter(v => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

function writeList(key: string, list: string[]): void {
  try {
    localStorage.setItem(key, JSON.stringify(list.slice(-50)));
  } catch {
    // Spazio pieno o storage bloccato: il suggerimento resta chiuso solo finché la pagina è aperta.
  }
}

/** "venerdì 3 luglio" da una data `yyyy-MM-dd`. */
function longDate(iso: string, locale = 'it-IT'): string {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' });
}

/** "tra 45 min", "tra 1 h 30 min" (in inglese "in 45 min"). */
export function formatWait(minutes: number, lang = 'it'): string {
  const prefix = lang === 'en' ? 'in' : 'tra';
  if (minutes < 60) return `${prefix} ${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `${prefix} ${h} h ${m} min` : `${prefix} ${h} h`;
}
