import {
  ChangeDetectionStrategy,
  Component,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  linkedSignal,
  signal,
  untracked,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  ActivatedRoute,
  NavigationEnd,
  Router,
  RouterLink,
} from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { Subscription, filter, map } from 'rxjs';
import { TripService } from '../../../core/services/trip.service';
import { ToastService } from '../../../core/services/toast.service';
import { GroupService } from '../../../core/services/group.service';
import { AuthService } from '../../../core/services/auth.service';
import { ClockService } from '../../../core/services/clock.service';
import {
  AirportTransfer,
  FlightDetails,
  GeoPoint,
  TripActivity,
  TripDayStart,
  TripExpense,
  TripPlaceToEat,
  TripStatus,
  deriveTripStatus,
  isProposal,
} from '../../../core/models/trip.model';
import {
  DayMapLabels,
  dayMapLabels,
  dayMapPoints,
  pinStateFromItem,
} from './trip-map.utils';
import {
  AssignDayResult,
  TimelineItem,
  buildDayTimeline,
  mealOf,
} from './trip-detail.utils';
import { TripExpensesSectionComponent } from './sections/trip-expenses-section/trip-expenses-section.component';
import {
  ExpenseFormValue,
  TripExpenseModalComponent,
} from './components/trip-expense-modal/trip-expense-modal.component';
import {
  Transfer,
  buildExpenseMembers,
} from './components/trip-expenses-tab/trip-expenses.utils';
import { TripItineraryComponent } from './components/trip-itinerary/trip-itinerary.component';
import { TripFoodSectionComponent } from './sections/trip-food-section/trip-food-section.component';
import { TripPlanSectionComponent } from './sections/trip-plan-section/trip-plan-section.component';
import {
  NewActivityValue,
  TripActivityModalComponent,
} from './components/trip-activity-modal/trip-activity-modal.component';
import {
  NewPlaceValue,
  TripPlaceModalComponent,
} from './components/trip-place-modal/trip-place-modal.component';
import {
  TripEditModalComponent,
  TripEditValue,
} from './components/trip-edit-modal/trip-edit-modal.component';
import {
  SuggestionsState,
  TripSuggestionsModalComponent,
} from './components/trip-suggestions-modal/trip-suggestions-modal.component';
import { PlaceSuggestion } from '../../../core/models/suggestion.model';
import { suggestionToActivity } from '../../../core/utils/place-suggestions.utils';
import {
  DayStartPreset,
  DayStartValue,
  TripDayStartModalComponent,
} from './components/trip-day-start-modal/trip-day-start-modal.component';
import { MapsPreferenceService } from '../../../core/services/maps-preference.service';
import {
  AssignInitial,
  TripAssignModalComponent,
} from './components/trip-assign-modal/trip-assign-modal.component';
import { TripFlightsModalComponent } from './components/trip-flights-modal/trip-flights-modal.component';
import { TripTransfersModalComponent } from './components/trip-transfers-modal/trip-transfers-modal.component';
import {
  AccommodationFormValue,
  TripAccommodationModalComponent,
} from './components/trip-accommodation-modal/trip-accommodation-modal.component';
import { todayIso } from '../../../core/utils/date.utils';
import { tripDayInfo } from '../../../core/utils/live-day.utils';
import { TripMovePanelComponent } from '../trip-move/trip-move-panel.component';
import { MoveUndoBarComponent } from '../trip-move/move-undo-bar.component';
import { StopRef, recoverStops } from '../trip-move/stop-move.service';
import { OfflineBannerComponent } from '../../../shared/components/offline-banner/offline-banner.component';
import { I18nService } from '../../../core/services/i18n.service';
import {
  TabBarComponent,
  TabBarFab,
  TabBarItem,
} from '../../../shared/components/tab-bar/tab-bar.component';
import { TripLiveComponent } from '../trip-live/trip-live.component';
import { TripHeaderComponent } from './components/trip-header/trip-header.component';
import {
  TripSectionTab,
  TripSectionTabsComponent,
} from './components/trip-section-tabs/trip-section-tabs.component';
import {
  TripAddKind,
  TripAddSheetComponent,
} from './components/trip-add-sheet/trip-add-sheet.component';
import { TripMenuSheetComponent } from './components/trip-menu-sheet/trip-menu-sheet.component';
import { TripTodayCoverComponent } from './components/trip-today-cover/trip-today-cover.component';
import { TripCrewSectionComponent } from './sections/trip-crew-section/trip-crew-section.component';
import { TripTeamStore } from './data-access/trip-team.store';
import { TripPollsStore } from '../trip-polls/data-access/trip-polls.store';
import {
  MOBILE_BAR_SECTIONS,
  SECTION_ICONS,
  TRIP_SECTIONS,
  TripSection,
  defaultTripSection,
  formatDateRange,
  formatLongDate,
  parseTripSection,
  sectionForTab,
  tripHeaderMeta,
} from './trip-sections.utils';

@Component({
  selector: 'app-trip-detail',
  standalone: true,
  imports: [
    RouterLink,
    TripExpensesSectionComponent,
    TripExpenseModalComponent,
    TripItineraryComponent,
    TripFoodSectionComponent,
    TripPlanSectionComponent,
    TripActivityModalComponent,
    TripPlaceModalComponent,
    TripEditModalComponent,
    TripDayStartModalComponent,
    TripSuggestionsModalComponent,
    TripAssignModalComponent,
    TripFlightsModalComponent,
    TripTransfersModalComponent,
    TripAccommodationModalComponent,
    TripMovePanelComponent,
    OfflineBannerComponent,
    MoveUndoBarComponent,
    TranslatePipe,
    TabBarComponent,
    TripLiveComponent,
    TripHeaderComponent,
    TripSectionTabsComponent,
    TripAddSheetComponent,
    TripMenuSheetComponent,
    TripTodayCoverComponent,
    TripCrewSectionComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './trip-detail.component.html',
  styleUrl: './trip-detail.component.css',
})
export class TripDetailComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly tripService = inject(TripService);
  private readonly toastService = inject(ToastService);
  private readonly groupService = inject(GroupService);
  private readonly authService = inject(AuthService);
  private readonly clock = inject(ClockService);
  private readonly maps = inject(MapsPreferenceService);
  private readonly translate = inject(TranslateService);
  private readonly i18n = inject(I18nService);
  private readonly injector = inject(Injector);

  private readonly tripId = toSignal(
    this.route.paramMap.pipe(map((params) => params.get('id'))),
    { initialValue: this.route.snapshot.paramMap.get('id') },
  );

  // Always reflects the latest state held by TripService (no manual reload after mutations).
  protected readonly trip = computed(() => {
    const id = this.tripId();
    return id ? this.tripService.getTripById(id) : undefined;
  });

  /** Coordinate della destinazione (se scelta dai suggerimenti): priorità ai luoghi vicini. */
  protected readonly destinationPoint = computed(() => {
    const t = this.trip();
    return t?.destinationLat != null && t.destinationLng != null
      ? { lat: t.destinationLat, lng: t.destinationLng }
      : null;
  });

  /** #203: le proposte si votano nella loro schermata (anche aprendo la push «nuova proposta»). */
  protected readonly isProposalTrip = computed(() => {
    const t = this.trip();
    return !!t && isProposal(t);
  });

  private readonly loadTripIfMissing = effect(() => {
    const id = this.tripId();
    if (id) this.tripService.ensureTripLoaded(id);
  });

  /**
   * Sezione aperta (#227): la rotta figlia `/trips/:id/<sezione>`; null su `/trips/:id`, che porta subito alla
   * sezione predefinita (vedi `openDefaultSection`).
   */
  protected readonly section = toSignal(
    this.router.events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd),
      map(() => this.childSection()),
    ),
    { initialValue: this.childSection() },
  );

  /** Giorno del viaggio secondo l'orologio dell'app: prima, durante o dopo. */
  protected readonly dayInfo = computed(() => {
    const t = this.trip();
    return t
      ? tripDayInfo(t.startDate, t.endDate, todayIso(this.clock.now()))
      : null;
  });

  /** Oggi durante il viaggio (non per le proposte): la guida della giornata (#103) al posto di nome e foto. */
  protected readonly showLiveGuide = computed(
    () =>
      this.section() === 'oggi' &&
      this.dayInfo()?.state === 'during' &&
      !this.isProposalTrip(),
  );

  /**
   * `/trips/:id` (link vecchi, notifiche, «Si parte per…» #198 con `?tab=`): la sezione del `?tab=` o quella
   * predefinita, Oggi durante il viaggio e Itinerario prima e dopo. Senza lasciare la tappa nella cronologia.
   */
  private readonly openDefaultSection = effect(() => {
    const t = this.trip();
    const info = this.dayInfo();
    if (!t || !info || this.section() !== null) return;
    const tab = this.route.snapshot.queryParamMap.get('tab');
    const target = isProposal(t)
      ? (sectionForTab(tab) ?? 'itinerario')
      : defaultTripSection(tab, info.state);
    untracked(() =>
      this.router.navigate([target], {
        relativeTo: this.route,
        replaceUrl: true,
        queryParams: { tab: null },
        queryParamsHandling: 'merge',
        preserveFragment: true,
      }),
    );
  });

  /** Fogli della testata e del «+» (#227). */
  protected readonly isMenuOpen = signal(false);
  protected readonly isAddSheetOpen = signal(false);

  protected readonly sectionLink = (
    section: TripSection,
  ): readonly unknown[] => ['/trips', this.tripId(), section];

  /** Schede su desktop: Oggi · Itinerario · Food · Spese · Gruppo · Piano. */
  protected readonly desktopTabs = computed<TripSectionTab[]>(() => {
    this.i18n.currentLang();
    return TRIP_SECTIONS.map((s) => ({
      id: s,
      label: this.translate.instant(`trip.sections.${s}`),
      link: this.sectionLink(s),
    }));
  });

  /** Barra in basso su telefono: Oggi · Itinerario · [+] · Food · Spese. */
  protected readonly mobileBarItems = computed<TabBarItem[]>(() => {
    this.i18n.currentLang();
    return MOBILE_BAR_SECTIONS.map((s) => ({
      id: s,
      label: this.translate.instant(`trip.sections.${s}`),
      icon: SECTION_ICONS[s],
      link: this.sectionLink(s),
    }));
  });

  protected readonly mobileBarFab = computed<TabBarFab>(() => {
    this.i18n.currentLang();
    return { label: this.translate.instant('trip.add.fab') };
  });

  /** Riga sotto il nome: «Giorno 3 di 5 · sabato 14 novembre», o i giorni alla partenza e le date. */
  protected readonly headerMeta = computed(() => {
    const t = this.trip();
    const info = this.dayInfo();
    if (!t || !info) return null;
    const locale = this.i18n.currentLang() === 'en' ? 'en-GB' : 'it-IT';
    return tripHeaderMeta(
      info,
      formatLongDate(todayIso(this.clock.now()), locale),
      formatDateRange(t.startDate, t.endDate, locale),
    );
  });

  /** Membri del gruppo del viaggio: avatar della testata e sezione Gruppo. */
  protected readonly group = computed(() => {
    const t = this.trip();
    return t ? (this.groupService.getGroupById(t.groupId) ?? null) : null;
  });
  protected readonly groupMembers = computed(() => this.group()?.members ?? []);
  /** Giorno di oggi durante il viaggio, altrimenti il primo: l'Itinerario si apre lì (#231). */
  private readonly defaultDay = computed(() => {
    const info = this.dayInfo();
    return info?.state === 'during' ? info.dayNumber : 1;
  });
  protected readonly selectedDay = linkedSignal(() => this.defaultDay());
  protected readonly foodSearchQuery = signal('');

  // Modal state
  protected readonly isActivityModalOpen = signal(false);
  protected readonly isPlaceModalOpen = signal(false);
  protected readonly isEditTripModalOpen = signal(false);
  protected readonly isDayStartModalOpen = signal(false);
  /** "Suggerisci cosa visitare" (#183). */
  protected readonly suggestionsOpen = signal(false);
  protected readonly suggestionsState = signal<SuggestionsState>({
    kind: 'loading',
  });
  private suggestionsRequest?: Subscription;
  /** Attività / locale in modifica (#179); null = nuovo. */
  protected readonly editingActivity = signal<TripActivity | null>(null);
  protected readonly editingPlace = signal<TripPlaceToEat | null>(null);
  protected readonly isAssignModalOpen = signal(false);
  protected readonly isFlightsModalOpen = signal(false);
  protected readonly isTransfersModalOpen = signal(false);
  protected readonly isAccommodationModalOpen = signal(false);
  protected readonly isExpenseModalOpen = signal(false);
  private readonly team = inject(TripTeamStore);
  /** Regola del viaggio per le spese nuove (#234); senza regole caricate, in parti uguali come prima. */
  protected readonly splitEqually = computed(() => this.team.rules()?.splitEqually ?? true);
  protected readonly editingExpense = signal<TripExpense | null>(null);
  /** Tappa di cui è aperto il pannello "Sposta" (#112). */
  protected readonly movingStop = signal<StopRef | null>(null);

  // Expenses: group members (+ former members still referenced by expenses)
  protected readonly currentUserId = computed(
    () => this.authService.currentUser()?.id,
  );
  /** Admin del gruppo del viaggio: genera e revoca il codice per unirsi (#207). */
  protected readonly isGroupAdmin = computed(() => {
    const me = this.currentUserId();
    return (
      !!me && this.groupMembers().find((m) => m.id === me)?.role === 'admin'
    );
  });
  protected readonly expenseMembers = computed(() => {
    const t = this.trip();
    if (!t) return [];
    const group = this.groupService.getGroupById(t.groupId);
    return buildExpenseMembers(
      group?.members ?? [],
      t.expenses ?? [],
      group?.deletedMemberIds ?? [],
    );
  });
  protected readonly expensesCount = computed(
    () =>
      (this.trip()?.expenses ?? []).filter((e) => e.type !== 'settlement')
        .length,
  );

  // Assign Day state
  private readonly currentAssigningItem = signal<{
    item: TripActivity | TripPlaceToEat;
    type: 'activity' | 'food';
  } | null>(null);
  protected readonly assigningItemName = computed(
    () => this.currentAssigningItem()?.item.name ?? '',
  );
  protected readonly assignInitial = computed<AssignInitial>(() => {
    const ctx = this.currentAssigningItem();
    if (!ctx) return { day: this.selectedDay() };
    const { item } = ctx;
    return {
      day: item.assignedDay || this.selectedDay(),
      startTime: item.startTime,
      endTime: item.endTime,
      timeSlot: item.timeSlot,
      meal: ctx.type === 'food' ? mealOf(item as TripPlaceToEat) : null,
    };
  });

  // Days [1, 2, 3, ...]
  protected readonly tripDaysNumbers = computed(() => {
    const t = this.trip();
    if (!t || !t.startDate || !t.endDate) return [1, 2, 3];
    const s = new Date(t.startDate);
    const e = new Date(t.endDate);
    const diff =
      Math.ceil((e.getTime() - s.getTime()) / (1000 * 60 * 60 * 24)) + 1;
    const count = Math.max(1, Math.min(diff, 30));
    return Array.from({ length: count }, (_, i) => i + 1);
  });

  protected readonly currentTripStatus = computed<TripStatus>(() => {
    const t = this.trip();
    // Con l'ora dell'app (simulabile fuori produzione, vedi ClockService).
    return t ? deriveTripStatus(t, this.clock.now()) : 'planning';
  });

  /** Tappe del giorno in sequenza: ordine scelto, poi orari (pranzo e cena con l'orario indicativo). */
  protected readonly selectedDayTimelineItems = computed(() => {
    const t = this.trip();
    if (!t) return [];
    return buildDayTimeline(
      t.activities || [],
      t.placesToEat || [],
      this.selectedDay(),
    );
  });

  /**
   * Da recuperare (#112): tappe saltate, o non fatte nei giorni già passati (prima della partenza solo le
   * saltate; dopo la fine del viaggio nessuna). Il giorno di oggi viene dall'ora dell'app (ClockService).
   */
  protected readonly toRecover = computed(() => {
    const t = this.trip();
    if (!t) return [];
    const info = tripDayInfo(
      t.startDate,
      t.endDate,
      todayIso(this.clock.now()),
    );
    // A viaggio finito non ci sono più giorni in cui recuperarle.
    if (info.state === 'after') return [];
    return recoverStops(t, info.state === 'before' ? 0 : info.dayNumber);
  });

  /** Data di oggi dall'orologio dell'app (giorni dell'itinerario, scadenze dei voti). */
  protected readonly today = computed(() => todayIso(this.clock.now()));

  /** Voti del viaggio (#235) per le tappe «da decidere» dell'itinerario (#231); la guida di Oggi li carica da sé. */
  protected readonly polls = inject(TripPollsStore);
  private readonly loadPolls = effect(() => {
    const id = this.tripId();
    if (id && this.section() === 'itinerario')
      untracked(() => this.polls.load(id));
  });

  /** Punto di partenza della giornata selezionata (#181). */
  protected readonly selectedDayStart = computed<TripDayStart | null>(
    () =>
      this.trip()?.dayStarts?.find((s) => s.day === this.selectedDay()) ?? null,
  );

  /** Indicazioni dalla partenza alla prima tappa con il mezzo scelto (#181); null senza tappe o senza partenza. */
  protected readonly startDirectionsUrl = computed(() => {
    const start = this.selectedDayStart();
    const first = this.selectedDayTimelineItems()[0];
    if (!start || !first) return null;
    return this.maps.urlFrom(
      {
        name: first.name,
        address: first.address,
        coordinates: first.raw.coordinates ?? null,
      },
      {
        name: start.name,
        address: start.address,
        coordinates: start.coordinates ?? null,
      },
      start.travelMode,
    );
  });

  /** Scelte rapide per la partenza: l'alloggio e le partenze degli altri giorni (es. "Casa"), senza doppioni. */
  protected readonly dayStartPresets = computed<DayStartPreset[]>(() => {
    const t = this.trip();
    if (!t) return [];
    const presets: DayStartPreset[] = [];
    const seen = new Set<string>();
    const add = (p: DayStartPreset) => {
      const key = `${p.name}|${p.address}`.toLowerCase();
      if ((!p.name && !p.address) || seen.has(key)) return;
      seen.add(key);
      presets.push(p);
    };
    for (const s of t.dayStarts ?? []) {
      if (s.day === this.selectedDay()) continue;
      add({
        label: `Come il giorno ${s.day}: ${s.name || s.address}`,
        name: s.name,
        address: s.address,
        coordinates: s.coordinates,
        travelMode: s.travelMode,
      });
    }
    const hotel = t.accommodation;
    if (hotel?.name || hotel?.address) {
      add({
        label: `Alloggio: ${hotel.name || hotel.address}`,
        name: hotel.name ?? '',
        address: hotel.address ?? '',
        coordinates: hotel.coordinates,
      });
    }
    return presets;
  });

  /** Testi dei popup della mappa (#228), nella lingua scelta. */
  private readonly mapLabels = computed<DayMapLabels>(() => {
    this.i18n.currentLang();
    return dayMapLabels((key) => this.translate.instant(key));
  });

  /**
   * Mappa del giorno selezionato (#228): partenza (#181), alloggio e tappe con una posizione vera, numerate come
   * nell'itinerario e con il loro stato (fatta, saltata, da fare). Le tappe senza coordinate non si inventano.
   */
  protected readonly selectedDayMapStops = computed(() => {
    const t = this.trip();
    if (!t) return [];
    const start = this.selectedDayStart();
    const hotel = t.accommodation;
    return dayMapPoints({
      stops: this.selectedDayTimelineItems().map((item) => ({
        id: item.id,
        type: item.type,
        name: item.name,
        address: item.address,
        coordinates: item.raw.coordinates ?? null,
        timeLabel: item.timeLabel,
        details:
          item.type === 'food'
            ? (item.raw as TripPlaceToEat).specialties
            : item.raw.notes,
        state: pinStateFromItem(item),
      })),
      start: start
        ? {
            name: start.name,
            address: start.address,
            coordinates: start.coordinates ?? null,
          }
        : null,
      hotel: hotel
        ? {
            name: hotel.name,
            address: hotel.address,
            coordinates: hotel.coordinates ?? null,
          }
        : null,
      labels: this.mapLabels(),
    });
  });

  protected readonly mapCenter = computed<[number, number]>(() => {
    const t = this.trip();
    if (t?.accommodation?.coordinates) {
      return [t.accommodation.coordinates.lat, t.accommodation.coordinates.lng];
    }
    if (t?.destinationLat != null && t?.destinationLng != null) {
      return [t.destinationLat, t.destinationLng];
    }
    const dest = t?.destination.toLowerCase() ?? '';
    if (dest.includes('roma')) return [41.9028, 12.4964];
    if (dest.includes('tokyo')) return [35.6762, 139.6503];
    return [41.3851, 2.1734];
  });

  protected shareTrip(): void {
    const url = window.location.href;
    if (navigator.clipboard) {
      navigator.clipboard
        .writeText(url)
        .then(() => {
          this.toastService.success('Link del viaggio copiato negli appunti!');
        })
        .catch(() => {
          this.toastService.info('Link del viaggio: ' + url);
        });
    } else {
      this.toastService.info('Link del viaggio: ' + url);
    }
  }

  protected goToTrips(): void {
    this.router.navigate(['/trips']);
  }

  private childSection(): TripSection | null {
    return parseTripSection(this.route.snapshot.firstChild?.routeConfig?.path);
  }

  /** Foglio «+» del viaggio: apre la modale esistente della voce scelta. */
  protected addFromSheet(kind: TripAddKind): void {
    this.isAddSheetOpen.set(false);
    switch (kind) {
      case 'expense':
        this.openExpenseModal();
        break;
      case 'stop':
        this.openActivityModal();
        break;
      case 'place':
        this.openPlaceModal();
        break;
    }
  }

  protected editFromMenu(): void {
    this.isMenuOpen.set(false);
    this.isEditTripModalOpen.set(true);
  }

  protected shareFromMenu(): void {
    this.isMenuOpen.set(false);
    this.shareTrip();
  }

  /** «Apri la mappa»: la mappa del giorno nell'itinerario (durante il viaggio, quello di oggi). */
  protected openMap(): void {
    const info = this.dayInfo();
    if (info?.state === 'during') this.selectedDay.set(info.dayNumber);
    this.router
      .navigate(this.sectionLink('itinerario'))
      .then(() =>
        afterNextRender(
          () =>
            document
              .getElementById('trip-map')
              ?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
          { injector: this.injector },
        ),
      );
  }

  /** Nome e dettagli del viaggio (#179): il toast di conferma arriva dopo la risposta del server. */
  protected saveTripDetails(val: TripEditValue): void {
    const t = this.trip();
    if (!t) return;
    this.tripService.updateTrip(t.id, val, 'Viaggio aggiornato!');
    this.isEditTripModalOpen.set(false);
  }

  // Suggerimenti di cosa visitare (#183)
  protected openSuggestions(): void {
    this.suggestionsOpen.set(true);
    this.loadSuggestions();
  }

  protected loadSuggestions(): void {
    const t = this.trip();
    if (!t) return;
    this.suggestionsRequest?.unsubscribe();
    if (t.destinationLat == null || t.destinationLng == null) {
      this.suggestionsState.set({ kind: 'no-destination' });
      return;
    }
    this.suggestionsState.set({ kind: 'loading' });
    this.suggestionsRequest = this.tripService.getSuggestions(t.id).subscribe({
      next: (result) => this.suggestionsState.set({ kind: 'ready', result }),
      error: (err) => {
        console.warn('Suggerimenti non disponibili:', err?.status);
        this.suggestionsState.set({ kind: 'error' });
      },
    });
  }

  protected async addSuggested(places: PlaceSuggestion[]): Promise<void> {
    const t = this.trip();
    if (!t) return;
    this.suggestionsOpen.set(false);
    await this.tripService.addActivities(
      t.id,
      places.map(suggestionToActivity),
    );
  }

  // Punto di partenza della giornata (#181)
  protected saveDayStart(val: DayStartValue): void {
    const t = this.trip();
    if (!t) return;
    this.tripService.setDayStart(t.id, this.selectedDay(), val);
    this.isDayStartModalOpen.set(false);
  }

  protected removeDayStart(): void {
    const t = this.trip();
    if (
      t &&
      confirm(
        `Vuoi togliere il punto di partenza del giorno ${this.selectedDay()}?`,
      )
    ) {
      this.tripService.removeDayStart(t.id, this.selectedDay());
    }
  }

  // Activity actions
  protected openActivityModal(activity: TripActivity | null = null): void {
    this.editingActivity.set(activity);
    this.isActivityModalOpen.set(true);
  }

  protected saveActivity(val: NewActivityValue): void {
    const t = this.trip();
    if (!t) return;
    const editing = this.editingActivity();
    if (editing) {
      // Giorno, orario e ordine nella giornata restano: cambiano solo i dati del form (#179).
      this.tripService.updateActivity(t.id, editing.id, val);
    } else {
      // Solo coordinate vere (da un luogo suggerito): senza, la mappa usa una posizione approssimata.
      this.tripService.addActivity(t.id, {
        ...val,
        assignedDay: null,
      });
    }
    this.isActivityModalOpen.set(false);
  }

  protected deleteActivity(id: string): void {
    const t = this.trip();
    if (t && confirm('Vuoi rimuovere questa attrazione?')) {
      this.tripService.deleteActivity(t.id, id);
    }
  }

  // Food actions
  protected openPlaceModal(place: TripPlaceToEat | null = null): void {
    this.editingPlace.set(place);
    this.isPlaceModalOpen.set(true);
  }

  protected savePlaceToEat(val: NewPlaceValue): void {
    const t = this.trip();
    if (!t) return;
    const editing = this.editingPlace();
    if (editing) {
      this.tripService.updatePlaceToEat(t.id, editing.id, val);
    } else {
      this.tripService.addPlaceToEat(t.id, {
        ...val,
        assignedDay: null,
      });
    }
    this.isPlaceModalOpen.set(false);
  }

  protected deletePlaceToEat(id: string): void {
    const t = this.trip();
    if (t && confirm('Vuoi rimuovere questo locale?')) {
      this.tripService.deletePlaceToEat(t.id, id);
    }
  }

  // Assign to day actions
  protected openAssignDayModal(
    item: TripActivity | TripPlaceToEat,
    type: 'activity' | 'food',
  ): void {
    this.currentAssigningItem.set({ item, type });
    this.isAssignModalOpen.set(true);
  }

  /** «Aggiungi una tappa» dall'itinerario: le cose da vedere da pianificare sono in Piano. */
  protected openPlanFromBacklogModal(): void {
    this.router.navigate(this.sectionLink('piano'));
  }

  protected confirmAssignDay(result: AssignDayResult): void {
    const t = this.trip();
    const ctx = this.currentAssigningItem();
    if (!t || !ctx) return;

    const { item } = ctx;
    const moved =
      result.day !== (item.assignedDay ?? null) ||
      result.startTime !== (item.startTime ?? null) ||
      result.endTime !== (item.endTime ?? null);
    const changes = {
      assignedDay: result.day,
      startTime: result.startTime,
      endTime: result.endTime,
      timeSlot: result.timeSlot,
      // Cambiati giorno od orari: la tappa si reinserisce nella giornata in base all'orario.
      dayOrder: moved ? null : (item.dayOrder ?? null),
    };
    if (ctx.type === 'activity') {
      this.tripService.updateActivity(t.id, ctx.item.id, changes);
    } else {
      this.tripService.updatePlaceToEat(t.id, ctx.item.id, changes);
    }
    this.isAssignModalOpen.set(false);
  }

  protected unassignFromDay(item: TimelineItem): void {
    const t = this.trip();
    if (!t) return;

    const changes = {
      assignedDay: null,
      timeSlot: '',
      startTime: null,
      endTime: null,
      dayOrder: null,
    };
    if (item.type === 'activity') {
      this.tripService.updateActivity(t.id, item.id, changes);
    } else {
      this.tripService.updatePlaceToEat(t.id, item.id, changes);
    }
  }

  /**
   * Segno «Fatta» di una tappa dell'itinerario (#248): fatta, oppure di nuovo da fare (anche se era saltata).
   * Come nella guida Oggi: endpoint della singola tappa, aggiornamento subito e ripristino se il server rifiuta.
   */
  protected toggleStopDone(item: TimelineItem): void {
    const t = this.trip();
    if (!t) return;
    const done = !item.isCompleted;
    const message = this.translate.instant(done ? 'trip.itinerary.done_toast' : 'trip.itinerary.todo_toast', { name: item.name });
    if (item.type === 'activity') {
      this.tripService.updateActivity(t.id, item.id, { isCompleted: done, isSkipped: false }, message);
    } else {
      this.tripService.updatePlaceToEat(t.id, item.id, { isVisited: done, isSkipped: false }, message);
    }
  }

  /** Modifica della tappa dall'itinerario (#179): la modale dell'attività o del locale. */
  protected editStop(item: TimelineItem): void {
    if (item.type === 'activity')
      this.openActivityModal(item.raw as TripActivity);
    else this.openPlaceModal(item.raw as TripPlaceToEat);
  }

  /** Modifica dell'orario dall'itinerario: stessa modale della pianificazione. */
  protected editStopTime(item: TimelineItem): void {
    this.openAssignDayModal(item.raw, item.type);
  }

  /** Nuova sequenza della giornata (frecce o trascinamento): salvata in una volta. */
  protected reorderDay(items: TimelineItem[]): void {
    const t = this.trip();
    if (!t) return;
    this.tripService.reorderDayStops(
      t.id,
      this.selectedDay(),
      items.map((i) => ({ type: i.type, id: i.id })),
    );
  }

  /** Posizione trovata a posteriori ("Trova sulla mappa" nell'itinerario), confermata dall'utente. */
  protected locateStop(event: {
    item: TimelineItem;
    coordinates: GeoPoint;
  }): void {
    const t = this.trip();
    if (!t) return;
    const changes = { coordinates: event.coordinates };
    if (event.item.type === 'activity') {
      this.tripService.updateActivity(t.id, event.item.id, changes);
    } else {
      this.tripService.updatePlaceToEat(t.id, event.item.id, changes);
    }
  }

  // Logistics actions
  protected saveFlights(flights: FlightDetails): void {
    const t = this.trip();
    if (!t) return;
    this.tripService.updateFlights(t.id, flights);
    this.isFlightsModalOpen.set(false);
  }

  protected saveTransfers(transfers: AirportTransfer): void {
    const t = this.trip();
    if (!t) return;
    this.tripService.updateTransfers(t.id, transfers);
    this.isTransfersModalOpen.set(false);
  }

  protected saveAccommodation(val: AccommodationFormValue): void {
    const t = this.trip();
    if (!t) return;
    this.tripService.updateAccommodation(t.id, val);
    this.isAccommodationModalOpen.set(false);
  }

  // Expense actions
  protected openExpenseModal(expense: TripExpense | null = null): void {
    // #234 «Dividi le spese in parti uguali»: la regola del viaggio decide come parte una spesa nuova.
    const t = this.trip();
    if (t && !expense) this.team.loadRules(t.id);
    this.editingExpense.set(expense);
    this.isExpenseModalOpen.set(true);
  }

  protected saveExpense(val: ExpenseFormValue): void {
    const t = this.trip();
    if (!t) return;
    const editing = this.editingExpense();
    if (editing) {
      this.tripService.updateExpense(t.id, editing.id, val);
    } else {
      this.tripService.addExpense(t.id, val);
    }
    this.isExpenseModalOpen.set(false);
  }

  protected deleteExpense(id: string): void {
    const t = this.trip();
    if (t) this.tripService.deleteExpense(t.id, id);
  }

  protected settleTransfer(transfer: Transfer): void {
    const t = this.trip();
    if (!t) return;
    this.tripService.addExpense(t.id, {
      title: 'Pagamento',
      amount: transfer.amount,
      category: 'other',
      date: todayIso(),
      paidBy: transfer.from,
      splitAmong: [transfer.to],
      shares: { [transfer.to]: transfer.amount },
      type: 'settlement',
    });
  }
}
