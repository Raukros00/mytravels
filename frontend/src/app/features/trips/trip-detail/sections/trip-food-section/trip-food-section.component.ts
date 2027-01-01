import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { Trip, TripPlaceToEat } from '../../../../../core/models/trip.model';
import { GroupMember } from '../../../../../core/models/group.model';
import { ClockService } from '../../../../../core/services/clock.service';
import { I18nService } from '../../../../../core/services/i18n.service';
import { todayIso } from '../../../../../core/utils/date.utils';
import { tripDayDate } from '../../../../../core/utils/live-day.utils';
import { formatDistance } from '../../../../../core/utils/geo.utils';
import { ChipComponent } from '../../../../../shared/components/chip/chip.component';
import { ButtonComponent } from '../../../../../shared/components/button/button.component';
import { ListRowComponent } from '../../../../../shared/components/list-row/list-row.component';
import { LiveLocationService } from '../../../trip-live/live-location.service';
import { TripFoodStore } from '../../data-access/trip-food.store';
import { TripPollsStore } from '../../../trip-polls/data-access/trip-polls.store';
import { PlaceStatus } from '../../models/place-status.model';
import { TripPoll } from '../../../../../core/models/trip-poll.model';
import { deadlineInfo } from '../../../trip-polls/trip-poll.utils';
import { TripMealPollComponent, PollPerson } from '../../components/trip-meal-poll/trip-meal-poll.component';
import { FoodNearby, TripFoodRowComponent } from '../../components/trip-food-row/trip-food-row.component';
import { ProposeValue, TripProposeModalComponent } from '../../components/trip-propose-modal/trip-propose-modal.component';
import { getNavigationUrl, mealOf } from '../../trip-detail.utils';
import {
  FOOD_FILTERS,
  FoodFilter,
  FoodPlaceState,
  filterFoodPlaces,
  foodCounts,
  foodPlaceState,
  mealPollTitleKey,
  nearbyActivities,
  openMealPolls,
  placesToVote,
  sortFoodPlaces,
  tiedMealPollsToDecide
} from '../../trip-food.utils';

/**
 * Sezione Food del viaggio (#232) in stile Mercato. Contenitore: legge i voti (#235) e lo stato dei posti (#236)
 * dagli store, la posizione del telefono (#108, solo dopo il tocco o se già concessa) e passa tutto ai componenti
 * presentazionali. Aggiunta, modifica, eliminazione e giorno dei posti restano alle modali della pagina (output).
 */
@Component({
  selector: 'app-trip-food-section',
  imports: [TranslatePipe, ChipComponent, ButtonComponent, ListRowComponent, TripMealPollComponent, TripFoodRowComponent, TripProposeModalComponent],
  providers: [LiveLocationService],
  templateUrl: './trip-food-section.component.html',
  styleUrl: './trip-food-section.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TripFoodSectionComponent {
  private readonly polls = inject(TripPollsStore);
  private readonly food = inject(TripFoodStore);
  private readonly clock = inject(ClockService);
  private readonly i18n = inject(I18nService);
  private readonly translate = inject(TranslateService);
  protected readonly location = inject(LiveLocationService);

  readonly trip = input.required<Trip>();
  readonly members = input<readonly GroupMember[]>([]);
  readonly currentUserId = input<string | undefined>(undefined);
  /** Giorni del viaggio [1, 2, …] per la proposta. */
  readonly days = input<readonly number[]>([]);

  readonly addPlace = output<void>();
  readonly editPlace = output<TripPlaceToEat>();
  readonly assignPlace = output<TripPlaceToEat>();
  readonly deletePlace = output<string>();

  protected readonly filters = FOOD_FILTERS;
  protected readonly query = signal('');
  protected readonly filter = signal<FoodFilter>('all');
  protected readonly expandedId = signal<string | null>(null);

  // «Proponi al gruppo»
  protected readonly proposing = signal<TripPlaceToEat | null>(null);
  protected readonly proposeNeedsDeadline = signal(false);
  protected readonly proposeBusy = signal(false);

  constructor() {
    // Voti e stato dei posti aggiornati all'apertura della sezione (e cambiando viaggio).
    effect(() => {
      const id = this.trip().id;
      untracked(() => {
        this.polls.load(id);
        this.food.load(id);
      });
    });
    // #108: niente posizione in background.
    const doc = inject(DOCUMENT);
    const onVisibility = () => doc.visibilityState === 'hidden' ? this.location.pause() : this.location.resume();
    doc.addEventListener('visibilitychange', onVisibility);
    inject(DestroyRef).onDestroy(() => doc.removeEventListener('visibilitychange', onVisibility));
  }

  private readonly lang = computed(() => this.i18n.currentLang());
  protected readonly places = computed(() => this.trip().placesToEat ?? []);
  protected readonly people = computed<PollPerson[]>(() => this.members().map(m => ({ id: m.id, name: m.name })));
  private readonly names = computed(() => new Map(this.members().map(m => [m.id, m.name])));

  private readonly stateOf = computed(() => {
    const statuses = this.food.statuses();
    return (p: TripPlaceToEat): FoodPlaceState => foodPlaceState(p, statuses.get(p.id));
  });
  private readonly tripPolls = computed(() => this.polls.polls(this.trip().id));
  private readonly toVote = computed(() => placesToVote(this.tripPolls()));
  protected readonly counts = computed(() => foodCounts(this.places(), this.stateOf(), this.toVote()));

  protected readonly openPolls = computed(() => openMealPolls(this.tripPolls()));
  protected readonly pollsToChoose = computed(() => tiedMealPollsToDecide(this.tripPolls()));
  protected readonly openSlots = computed(() =>
    this.openPolls().filter(p => p.day != null && p.meal).map(p => ({ day: p.day as number, meal: p.meal as string })));

  private readonly position = computed(() => {
    const p = this.location.position();
    return p ? { lat: p.lat, lng: p.lng } : null;
  });
  protected readonly byDistance = computed(() => !!this.position());
  protected readonly hasCoordinates = computed(() => this.places().some(p => !!p.coordinates));

  protected readonly rows = computed(() => {
    const stateOf = this.stateOf();
    const toVote = this.toVote();
    const me = this.currentUserId();
    const lang = this.lang();
    const expanded = this.expandedId();
    const busy = this.food.busy();
    const list = filterFoodPlaces(this.places(), this.filter(), this.query(), stateOf, toVote);
    return sortFoodPlaces(list, this.position()).map(({ place, meters }) => {
      const state = stateOf(place);
      return {
        place,
        state,
        distance: meters != null ? formatDistance(meters, lang) : '',
        proposer: !state.addedBy ? '' : state.addedBy === me ? this.translate.instant('trip.group.you') : this.names().get(state.addedBy) ?? '',
        inVote: toVote.has(place.id),
        expanded: expanded === place.id,
        busy: busy.has(place.id),
        nearby: expanded === place.id ? this.nearbyOf(place, lang) : [],
        navigationUrl: getNavigationUrl(place.name, place.address)
      };
    });
  });

  /** Voti aperti del pasto e pareggi da scegliere, con titolo e riga già scritti. */
  protected readonly pollCards = computed(() => {
    this.lang();
    const now = this.clock.now();
    return [...this.openPolls(), ...this.pollsToChoose()].map(poll => ({
      poll,
      heading: this.translate.instant(mealPollTitleKey(poll, todayIso(now)), { day: poll.day }),
      meta: this.pollMeta(poll, todayIso(now))
    }));
  });

  /** «Si chiude alle 18 · mancano 2 voti» (aperto) o «Pareggio: scegli tu». */
  private pollMeta(poll: TripPoll, today: string): string {
    if (poll.status !== 'open') {
      return this.translate.instant(poll.options.length ? 'trip.food.poll.tied' : 'trip.food.poll.empty_closed');
    }
    const info = deadlineInfo(poll.deadline, today);
    const closes = !info ? '' : info.when === 'today'
      ? this.translate.instant('trip.food.poll.closes_at', { time: info.time })
      : this.translate.instant('trip.food.poll.closes_on', {
        date: new Date(info.date + 'T12:00:00').toLocaleDateString(this.locale(), { weekday: 'short', day: 'numeric' }),
        time: info.time
      });
    const missing = poll.pendingVoters.length;
    const votes = !missing ? this.translate.instant('trip.food.poll.all_voted')
      : this.translate.instant(missing === 1 ? 'trip.food.poll.missing_one' : 'trip.food.poll.missing_other', { count: missing });
    return closes ? `${closes} · ${votes}` : votes;
  }

  protected readonly pollBusy = this.polls.isSaving;

  protected readonly filterItems = computed(() => {
    this.lang();
    const counts = this.counts();
    return FOOD_FILTERS.map(f => ({ id: f, label: `${this.translate.instant('trip.food.filters.' + f)} · ${counts[f]}` }));
  });

  /** Giorno e pasto proposti all'apertura di «Proponi al gruppo». */
  protected readonly proposeInitial = computed(() => {
    const place = this.proposing();
    if (!place) return { day: 1, meal: 'dinner' };
    let day = place.assignedDay ?? null;
    if (!day) {
      // Durante il viaggio il giorno di oggi, altrimenti il primo.
      const today = todayIso(this.clock.now());
      day = this.days().find(d => tripDayDate(this.trip().startDate, d) === today) ?? this.days()[0] ?? 1;
    }
    return { day, meal: mealOf(place) ?? 'dinner' };
  });

  protected vote(pollId: string, optionId: string | null): void {
    this.polls.vote(this.trip().id, pollId, optionId);
  }

  protected remind(pollId: string): void {
    this.polls.remind(this.trip().id, pollId);
  }

  protected closePoll(pollId: string): void {
    if (confirm(this.translate.instant('trip.food.poll.close_confirm'))) this.polls.close(this.trip().id, pollId);
  }

  protected choose(pollId: string, optionId: string): void {
    this.polls.choose(this.trip().id, pollId, optionId);
  }

  protected removeOption(pollId: string, optionId: string): void {
    this.polls.removeOption(this.trip().id, pollId, optionId);
  }

  protected onQuery(event: Event): void {
    this.query.set((event.target as HTMLInputElement).value);
  }

  protected toggle(id: string): void {
    this.expandedId.update(current => current === id ? null : id);
  }

  protected book(place: TripPlaceToEat, people: number): void {
    this.food.book(this.trip().id, this.statusOf(place), people);
  }

  protected unbook(place: TripPlaceToEat): void {
    this.food.unbook(this.trip().id, this.statusOf(place));
  }

  protected setTried(place: TripPlaceToEat, tried: boolean): void {
    this.food.setTried(this.trip().id, this.statusOf(place), tried);
  }

  protected confirmDelete(place: TripPlaceToEat): void {
    this.deletePlace.emit(place.id);
  }

  protected openPropose(place: TripPlaceToEat): void {
    this.proposeNeedsDeadline.set(false);
    this.proposing.set(place);
  }

  protected async confirmPropose(value: ProposeValue): Promise<void> {
    const place = this.proposing();
    if (!place || this.proposeBusy()) return;
    this.proposeBusy.set(true);
    const outcome = await this.polls.propose(this.trip().id, { placeId: place.id, ...value });
    this.proposeBusy.set(false);
    if (outcome === 'ok') this.proposing.set(null);
    else if (outcome === 'deadline') this.proposeNeedsDeadline.set(true);
  }

  protected readonly locale = computed(() => this.lang() === 'en' ? 'en-GB' : 'it-IT');

  private statusOf(place: TripPlaceToEat): PlaceStatus {
    const known = this.food.statuses().get(place.id);
    if (known) return known;
    const s = foodPlaceState(place);
    return {
      placeId: place.id, tripId: this.trip().id, booked: s.booked, bookedFor: s.bookedFor, bookedBy: null, bookedAt: null,
      visited: !!place.isVisited, tried: s.tried, triedManually: s.triedManually, triedAt: null, addedBy: s.addedBy
    };
  }

  private nearbyOf(place: TripPlaceToEat, lang: 'it' | 'en'): FoodNearby[] {
    return nearbyActivities(place, this.trip().activities ?? []).slice(0, 4)
      .map(n => ({ id: n.activity.id, name: n.activity.name, distance: formatDistance(n.meters, lang) }));
  }
}
