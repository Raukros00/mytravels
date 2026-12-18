import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { TripService } from '../../../core/services/trip.service';
import { GroupService } from '../../../core/services/group.service';
import { AuthService } from '../../../core/services/auth.service';
import { ClockService } from '../../../core/services/clock.service';
import { NotificationService } from '../../../core/services/notification.service';
import { NetworkStatusService, TRIP_LIST_SAVED_ID } from '../../../core/services/network-status.service';
import { TranslatePipe } from '@ngx-translate/core';
import { BannerComponent } from '../../../shared/components/banner/banner.component';
import { ButtonComponent } from '../../../shared/components/button/button.component';
import { AvatarGroupComponent } from '../../../shared/components/avatar-group/avatar-group.component';
import { IconButtonComponent } from '../../../shared/components/icon-button/icon-button.component';
import { ListRowComponent } from '../../../shared/components/list-row/list-row.component';
import { ModalComponent } from '../../../shared/components/modal/modal.component';
import { NotificationListComponent } from '../../../shared/components/notification-list/notification-list.component';
import { TileComponent } from '../../../shared/components/tile/tile.component';
import { AvatarUser } from '../../../shared/components/user-avatar/user-avatar.component';
import { TripRecapCardComponent } from './trip-recap-card/trip-recap-card.component';
import { TripDraftsComponent } from '../trip-drafts/trip-drafts.component';
import { TripListSkeletonComponent } from './trip-list-skeleton/trip-list-skeleton.component';
import { TripListEmptyComponent } from './trip-list-empty/trip-list-empty.component';
import { TripCodeSheetComponent } from './trip-code-sheet/trip-code-sheet.component';
import { Trip } from '../../../core/models/trip.model';
import { todayIso } from '../../../core/utils/date.utils';
import { clockLabel } from '../../../core/utils/offline-queue.utils';
import {
  combineLoad, daysBetween, homeView, formatPastMonth, formatTripRange, nextStopToday, proposalsToVote, splitHomeSections, tripDayOf,
  triedPlacesCount,
} from './trip-home.utils';

interface HeroVm {
  trip: Trip;
  /** «In viaggio · giorno 3 di 5». */
  tag: string;
  dates: string;
  /** «prossima tappa alle 13:30 · Taberna do Largo», se c'è. */
  next: string | null;
  members: AvatarUser[];
}

interface ProposalVm {
  trip: Trip;
  meta: string;
  voted: boolean;
}

interface UpcomingVm {
  trip: Trip;
  days: number;
  /** «tra 46 giorni» / «domani». */
  countdown: string;
  dates: string;
  /** «30 dic – 2 gen · in 6». */
  meta: string;
}

interface PastVm {
  trip: Trip;
  meta: string;
}

/** Quante tessere di «Già vissuti» si vedono nella home: le altre sono dietro «Vedi tutti». */
const PAST_TILES = 4;

/**
 * Home «I tuoi viaggi» (#192), design Mercato: il viaggio in corso, le proposte da votare, i prossimi e i già
 * vissuti. L'elenco completo con ricerca, filtri ed elimina è in `trip-all` (`/trips/all`, «Vedi tutti»).
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-trip-list',
  imports: [
    RouterLink, AvatarGroupComponent, ButtonComponent, EmptyStateComponent, IconButtonComponent, ListRowComponent, ModalComponent,
    NotificationListComponent, TileComponent, TripDraftsComponent, TripRecapCardComponent,
    TranslatePipe, BannerComponent, TripListSkeletonComponent, TripListEmptyComponent, TripCodeSheetComponent,
  ],
  templateUrl: './trip-list.component.html',
  styleUrl: './trip-list.component.css'
})
export class TripListComponent {
  private router = inject(Router);
  private tripService = inject(TripService);
  private groupService = inject(GroupService);
  private authService = inject(AuthService);
  private clock = inject(ClockService);
  protected notifService = inject(NotificationService);
  private network = inject(NetworkStatusService);

  /** Pannello delle notifiche aperto dalla campanella. */
  protected readonly isNotifOpen = signal(false);
  /** Foglio «Ho un codice» del primo accesso. */
  protected readonly isCodeOpen = signal(false);

  /** Server irraggiungibile (#109): si vedono i viaggi salvati sul dispositivo. */
  protected readonly offline = this.network.offline;

  constructor() {
    // I viaggi si caricano per gruppo: servono quelli di tutti i gruppi dell'utente, non solo l'attivo.
    effect(() => {
      for (const group of this.groupService.userGroups()) {
        this.tripService.loadTripsByGroup(group.id);
      }
    });
  }

  private readonly today = computed(() => todayIso(this.clock.now()));

  private readonly groupsById = computed(() => new Map(this.groupService.userGroups().map(g => [g.id, g])));

  /** Viaggi e proposte dei gruppi dell'utente. */
  private readonly allTrips = computed(() =>
    this.tripService.trips().filter(t => this.groupsById().has(t.groupId)));

  private readonly sections = computed(() => splitHomeSections(this.allTrips(), this.today()));

  protected readonly hasTrips = computed(() => this.allTrips().length > 0);

  // ── Stati della lista (#194) ──
  /** Esito del caricamento di gruppi e viaggi (tutti i gruppi dell'utente). */
  private readonly load = computed(() => {
    const byGroup = this.tripService.listStatus();
    const trips = this.groupService.userGroups().map(g => byGroup[g.id] ?? 'idle');
    return { groups: this.groupService.loadStatus(), trips, all: combineLoad([this.groupService.loadStatus(), ...trips]) };
  });

  /** Scheletri, errore, primo accesso o le sezioni. */
  protected readonly view = computed(() => homeView(this.hasTrips(), this.load().groups, this.load().trips));

  protected readonly hasGroups = computed(() => this.groupService.userGroups().length > 0);

  /** Ora dell'ultimo salvataggio dei viaggi sul dispositivo («15:42»), per il banner offline. */
  protected readonly savedAt = computed(() => {
    const at = this.network.savedAt()[TRIP_LIST_SAVED_ID];
    return at ? clockLabel(at) : '';
  });

  /** Online, con i viaggi salvati, ma l'aggiornamento dal server è fallito. */
  protected readonly refreshFailed = computed(() => this.view() === 'content' && !this.offline() && this.load().all === 'error');

  private membersOf(groupId: string): AvatarUser[] {
    return (this.groupsById().get(groupId)?.members ?? [])
      .map(m => ({ name: m.name, color: m.color, avatar: m.avatar, profileImage: m.profileImage }));
  }

  protected readonly hero = computed<HeroVm | null>(() => {
    const trip = this.sections().ongoing;
    if (!trip) return null;
    const { day, total } = tripDayOf(trip.startDate, trip.endDate, this.today());
    const now = this.clock.now();
    const hm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    const next = nextStopToday(trip, day, hm);
    return {
      trip,
      tag: `In viaggio · giorno ${day} di ${total}`,
      dates: formatTripRange(trip.startDate, trip.endDate),
      next: next ? `prossima tappa alle ${next.time} · ${next.name}` : null,
      members: this.membersOf(trip.groupId),
    };
  });

  protected readonly proposals = computed<ProposalVm[]>(() => {
    const me = this.authService.currentUser()?.id;
    return this.sections().proposals.map(trip => ({
      trip,
      meta: [formatTripRange(trip.startDate, trip.endDate), this.groupsById().get(trip.groupId)?.name]
        .filter(Boolean).join(' · '),
      voted: !!me && (trip.votes ?? []).includes(me),
    }));
  });

  /** «1 voto per te»: quante proposte aspettano il voto dell'utente. */
  protected readonly toVoteLabel = computed(() => {
    const n = proposalsToVote(this.sections().proposals, this.authService.currentUser()?.id);
    return n === 0 ? '' : n === 1 ? '1 voto per te' : `${n} voti per te`;
  });

  protected readonly upcoming = computed<UpcomingVm[]>(() =>
    this.sections().upcoming.map(trip => {
      const days = daysBetween(this.today(), trip.startDate);
      const people = this.groupsById().get(trip.groupId)?.members.length ?? 0;
      const dates = formatTripRange(trip.startDate, trip.endDate);
      return {
        trip,
        days,
        countdown: days <= 1 ? 'domani' : `tra ${days} giorni`,
        dates,
        meta: people > 0 ? `${dates} · in ${people}` : dates,
      };
    }));

  protected readonly pastAll = computed(() => this.sections().past);

  protected readonly past = computed<PastVm[]>(() =>
    this.pastAll().slice(0, PAST_TILES).map(trip => {
      const tried = triedPlacesCount(trip);
      return {
        trip,
        meta: [formatPastMonth(trip.endDate, this.today()), tried > 0 ? `${tried} ${tried === 1 ? 'locale' : 'locali'}` : null]
          .filter(Boolean).join(' · '),
      };
    }));

  /** Riga di riepilogo in testata su desktop: «1 in corso · 2 in programma · 2 da decidere». */
  protected readonly summary = computed(() => [
    this.sections().ongoing ? '1 in corso' : '',
    this.upcoming().length ? `${this.upcoming().length} in programma` : '',
    this.proposals().length ? `${this.proposals().length} da decidere` : '',
  ].filter(Boolean).join(' · '));

  protected openNotifications(): void {
    this.isNotifOpen.set(true);
    this.notifService.markAllRead();
  }

  /** «Riprova»: ricarica i gruppi (i viaggi seguono, vedi il costruttore) o, se ci sono già, i viaggi. */
  protected retry(): void {
    if (this.groupService.loadStatus() !== 'loaded') {
      this.groupService.loadGroups();
      return;
    }
    for (const group of this.groupService.userGroups()) {
      this.tripService.loadTripsByGroup(group.id);
    }
  }

  /** «Ho un codice»: oggi è il codice d'invito di un gruppo, che porta all'anteprima e alla richiesta di accesso. */
  protected joinWithCode(code: string): void {
    this.isCodeOpen.set(false);
    this.router.navigate(['/join', code]);
  }
}
