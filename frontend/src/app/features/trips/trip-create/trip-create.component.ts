import {
  ChangeDetectionStrategy, Component, ElementRef, Injector, afterNextRender, computed, inject, linkedSignal, signal,
} from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { catchError, distinctUntilChanged, map, of, switchMap } from 'rxjs';
import { PublicUser } from '../../../core/models/invite.model';
import { AuthService } from '../../../core/services/auth.service';
import { ClockService } from '../../../core/services/clock.service';
import { CoverService, CoverSuggestion } from '../../../core/services/cover.service';
import { GroupInviteService } from '../../../core/services/group-invite.service';
import { GroupService } from '../../../core/services/group.service';
import { StorageService } from '../../../core/services/storage.service';
import { ToastService } from '../../../core/services/toast.service';
import { todayIso } from '../../../core/utils/date.utils';
import { ButtonComponent } from '../../../shared/components/button/button.component';
import { IconButtonComponent } from '../../../shared/components/icon-button/icon-button.component';
import { StepProgressComponent } from '../../../shared/components/step-progress/step-progress.component';
import { AvatarUser } from '../../../shared/components/user-avatar/user-avatar.component';
import { CreateDoneComponent } from './components/create-done/create-done.component';
import { CreateSummaryComponent, SummaryRow } from './components/create-summary/create-summary.component';
import { CreateWhenComponent } from './components/create-when/create-when.component';
import { CreateWhereComponent } from './components/create-where/create-where.component';
import { CreateWhoComponent } from './components/create-who/create-who.component';
import { TripCreateService } from './data-access/trip-create.service';
import {
  EMPTY_RANGE, RangePick, addUniqueName, dateRangeError, doneMessage, formatLongRange, formatShortRange, invitedSummary,
  isRangeComplete, joinNames, pushRecent, stayLength, whoSummary,
} from './trip-create.utils';
import { TITLE_MAX, WIZARD_STEPS, WizardMeta, WizardStep } from './trip-wizard.model';

/** Dati della schermata «Si parte per…!». */
interface DoneVm {
  tripId: string;
  title: string;
  destination: string;
  startDate: string;
  endDate: string;
  message: string;
  people: AvatarUser[];
  peopleText: string;
  inviteCode: string | null;
}

/**
 * Crea un viaggio da zero in 4 passi (#195): dove, quando, chi viene, riepilogo.
 * La pagina tiene tutto lo stato del flusso, così avanti e indietro non si perde nulla; i passi sono presentazionali.
 * Il viaggio si salva solo con «Crea il viaggio» e si apre quando il server lo ha salvato (#80).
 */
@Component({
  selector: 'app-trip-create',
  imports: [
    ButtonComponent, IconButtonComponent, StepProgressComponent,
    CreateWhereComponent, CreateWhenComponent, CreateWhoComponent, CreateSummaryComponent, CreateDoneComponent,
  ],
  templateUrl: './trip-create.component.html',
  styleUrl: './trip-create.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'mercato' },
})
export class TripCreateComponent {
  private readonly router = inject(Router);
  private readonly creator = inject(TripCreateService);
  private readonly groupService = inject(GroupService);
  private readonly invites = inject(GroupInviteService);
  private readonly toast = inject(ToastService);
  private readonly covers = inject(CoverService);
  private readonly clock = inject(ClockService);
  private readonly storage = inject(StorageService);
  private readonly host: ElementRef<HTMLElement> = inject(ElementRef);
  private readonly injector = inject(Injector);

  protected readonly totalSteps = WIZARD_STEPS;
  protected readonly step = signal<WizardStep>(1);
  protected readonly today = computed(() => todayIso(this.clock.now()));

  // ── Passo 1: dove ──
  protected readonly mete = signal<WizardMeta[]>([]);
  private readonly recentPlaces = signal(this.storage.getRecentPlaces());
  protected readonly recent = computed(() => {
    const chosen = new Set(this.mete().map(m => m.place?.id).filter(Boolean));
    return this.recentPlaces().filter(p => !chosen.has(p.id));
  });
  private readonly meteNames = computed(() => joinNames(this.mete().map(m => m.name)));

  // ── Passo 2: quando ──
  protected readonly range = signal<RangePick>(EMPTY_RANGE);

  // ── Passo 3: chi viene ──
  protected readonly groups = this.groupService.userGroups;
  /** Gruppo da cui si arriva («Nuovo viaggio» dal dettaglio gruppo: /trips/new?groupId=…), se è tra i propri. */
  private readonly requestedGroupId = inject(ActivatedRoute).snapshot.queryParamMap.get('groupId');
  private readonly requestedGroup = computed(() => {
    const id = this.requestedGroupId;
    return id && this.groups().some(g => g.id === id) ? id : null;
  });
  protected readonly groupId = linkedSignal(() => this.requestedGroup());
  /** Altre persone da invitare (utenti registrati). */
  protected readonly people = signal<PublicUser[]>([]);
  private readonly auth = inject(AuthService);
  protected readonly meId = computed(() => this.auth.currentUser()?.id ?? null);
  private readonly selectedGroup = computed(() => this.groups().find(g => g.id === this.groupId()) ?? null);

  // ── Passo 4: nome ──
  /** Nome scritto dall'utente; finché non lo tocca vale quello proposto dalle mete. */
  private readonly titleDraft = signal<string | null>(null);
  protected readonly title = computed(() => this.titleDraft() ?? this.meteNames().slice(0, TITLE_MAX));
  protected readonly titleError = signal('');
  protected readonly saving = signal(false);

  // ── Riepilogo (#198) ──
  /** Righe di meta e date, con «Modifica» che torna al passo. */
  protected readonly summaryRows = computed<SummaryRow[]>(() => {
    const mete = this.mete();
    const first = mete[0];
    const { start, end } = this.range();
    const rows: SummaryRow[] = [];
    if (first) {
      rows.push({
        step: 1, icon: 'location_on',
        title: mete.length === 1 && first.place ? `${first.name}, ${first.place.country}` : this.meteNames(),
        meta: mete.length === 1 ? '1 meta' : `${mete.length} mete`,
      });
    }
    if (start && end) rows.push({ step: 2, icon: 'event', title: formatLongRange(start, end), meta: stayLength(start, end) });
    return rows;
  });
  /** «Tu, Le Sardine e Sara». */
  protected readonly who = computed(() => whoSummary(this.selectedGroup()?.name ?? null, this.people().map(p => p.name)));
  protected readonly whoMeta = computed(() => {
    const invites = this.people().length;
    if (invites) return `${invites} ${invites === 1 ? 'invito' : 'inviti'} alla creazione`;
    const others = (this.selectedGroup()?.members.length ?? 1) - 1;
    if (others > 0) return `${others} ${others === 1 ? 'persona' : 'persone'} nel gruppo`;
    return 'Nessun invito per ora';
  });
  /** Avatar: io, gli altri membri del gruppo scelto e le persone invitate. */
  protected readonly whoAvatars = computed(() => {
    const me = this.auth.currentUser();
    const members = (this.selectedGroup()?.members ?? []).filter(m => m.id !== me?.id);
    return [...(me ? [me] : []), ...members, ...this.people()];
  });
  protected readonly summaryNote = computed(() => {
    const invites = this.people().length > 0;
    if (!this.selectedGroup()) {
      const group = `Creiamo il gruppo «${this.title().trim() || 'del viaggio'}» per questo viaggio.`;
      return invites ? `${group} Chi inviti riceve una notifica appena lo crei.` : group;
    }
    return invites ? 'Chi inviti riceve una notifica appena crei il viaggio.' : '';
  });

  /** Viaggio creato: schermata «Si parte per…!». */
  protected readonly done = signal<DoneVm | null>(null);

  /** Copertina proposta per la prima meta (Unsplash, tramite il backend), con il credito del fotografo. */
  private readonly cover = signal<CoverSuggestion | null>(null);

  protected readonly headerTitle = computed(() => {
    const { start, end } = this.range();
    switch (this.step()) {
      case 1: return 'Nuovo viaggio';
      case 2: return this.meteNames();
      case 3: return start ? `${this.meteNames()} · ${formatShortRange(start, end)}` : this.meteNames();
      default: return 'Riepilogo';
    }
  });

  /** Perché «Continua» è spento (vuoto = si può andare avanti). */
  protected readonly blockedReason = computed(() => {
    switch (this.step()) {
      case 1:
        return this.mete().length ? '' : 'Scegli una meta o aggiungi la tua per continuare';
      case 2: {
        const r = this.range();
        if (r.invalidEnd) return 'Correggi la data di ritorno per continuare';
        if (dateRangeError(r.start, r.end, this.today()) === 'past') return 'Scegli una partenza da oggi in poi';
        if (!r.start) return 'Scegli le date per continuare';
        if (!isRangeComplete(r, this.today())) return 'Scegli la data di ritorno per continuare';
        return '';
      }
      case 3:
        return this.groupId() || this.people().length ? '' : 'Scegli un gruppo o delle persone, oppure vai da solo';
      default:
        return this.title().trim() ? '' : 'Dai un nome al viaggio per crearlo';
    }
  });

  constructor() {
    // Copertina: si cerca quando cambia la prima meta (con il nome internazionale, se scelta dall'elenco).
    toObservable(computed(() => {
      const first = this.mete()[0];
      return first ? (first.place?.intlName || first.name) : '';
    })).pipe(
      distinctUntilChanged(),
      switchMap(term => term.length < 3
        ? of(null)
        : this.covers.search(term).pipe(
            map(res => (res.enabled ? res.results[0] ?? null : null)),
            catchError(() => of(null)))),
      takeUntilDestroyed(),
    ).subscribe(cover => this.cover.set(cover));
  }

  protected addMeta(meta: WizardMeta): void {
    this.mete.update(list => addUniqueName(list, meta));
    const place = meta.place;
    if (place) {
      const recent = pushRecent(this.recentPlaces(), place);
      this.recentPlaces.set(recent);
      this.storage.setRecentPlaces(recent);
    }
  }

  protected removeMeta(index: number): void {
    this.mete.update(list => list.filter((_, i) => i !== index));
  }

  protected addPerson(user: PublicUser): void {
    this.people.update(list => (list.some(p => p.id === user.id) ? list : [...list, user]));
  }

  protected removePerson(id: string): void {
    this.people.update(list => list.filter(p => p.id !== id));
  }

  /** «Per ora vado da solo»: niente gruppo né persone, si passa al riepilogo. */
  protected goSolo(): void {
    this.groupId.set(null);
    this.people.set([]);
    this.goTo(4);
  }

  /** Copia il link per entrare nel gruppo scelto (`/join/<codice>`). */
  protected copyGroupLink(code = this.selectedGroup()?.inviteCode): void {
    if (!code) return;
    const link = this.invites.inviteLink(code);
    const fail = () => this.toast.error('Non è stato possibile copiare il link: riprova.');
    try {
      navigator.clipboard.writeText(link).then(() => this.toast.success('Link copiato negli appunti.'), fail);
    } catch {
      fail();
    }
  }

  protected setTitle(value: string): void {
    this.titleDraft.set(value);
    if (value.trim()) this.titleError.set('');
  }

  protected back(): void {
    if (this.step() === 1) this.exit();
    else this.goTo((this.step() - 1) as WizardStep);
  }

  protected next(): void {
    if (this.blockedReason()) {
      if (this.step() === 4) this.titleError.set('Il viaggio ha bisogno di un nome.');
      return;
    }
    if (this.step() < WIZARD_STEPS) this.goTo((this.step() + 1) as WizardStep);
    else this.create();
  }

  protected exit(): void {
    const groupId = this.requestedGroup();
    this.router.navigate(groupId ? ['/groups', groupId] : ['/trips']);
  }

  protected goTo(step: WizardStep): void {
    this.step.set(step);
    this.focusTop('.tc-body h1');
  }

  /** Dopo un cambio di schermata si riparte dall'alto e il lettore di schermo legge il titolo. */
  private focusTop(selector: string): void {
    afterNextRender(() => {
      window.scrollTo({ top: 0 });
      this.host.nativeElement.querySelector<HTMLElement>(selector)?.focus({ preventScroll: true });
    }, { injector: this.injector });
  }

  private create(): void {
    const { start, end } = this.range();
    const mete = this.mete();
    if (this.saving() || !start || !end || !mete.length) return;
    const place = mete[0].place;
    const cover = this.cover();

    this.saving.set(true);
    this.creator.create({
      // Nessun gruppo scelto (da soli o solo persone singole): se ne crea uno per il viaggio.
      groupId: this.groupId(),
      people: this.people(),
      trip: {
        title: this.title().trim(),
        destination: this.meteNames(),
        country: place?.country ?? '',
        // #123: dal luogo scelto nell'elenco città; con il testo libero lo ricava il backend dal nome.
        countryCode: place?.countryCode || null,
        destinationPlaceId: place?.id ?? null,
        destinationIntlName: place?.intlName ?? null,
        destinationLat: place?.lat ?? null,
        destinationLng: place?.lng ?? null,
        startDate: start,
        endDate: end,
        coverUrl: cover?.url ?? '',
        coverCreditName: cover?.authorName ?? null,
        coverCreditUrl: cover?.authorUrl ?? null,
        tags: [],
      },
    }).subscribe({
      next: ({ trip, inviteCode, newGroup, invited }) => {
        // Linee guida Unsplash: la foto usata davvero va segnalata come «download».
        if (cover) this.covers.trackDownload(cover.downloadLocation);
        const group = newGroup ? null : this.selectedGroup();
        const me = this.auth.currentUser();
        const members = (group?.members ?? []).filter(m => m.id !== me?.id);
        this.saving.set(false);
        this.done.set({
          tripId: trip.id,
          title: trip.title,
          destination: trip.destination,
          startDate: trip.startDate,
          endDate: trip.endDate,
          message: doneMessage(group?.name ?? null, invited.map(p => p.name)),
          people: [...(me ? [me] : []), ...members, ...invited],
          peopleText: invitedSummary(members.length + invited.length, invited.length),
          inviteCode,
        });
        this.focusTop('.ok-title');
      },
      // L'errore l'ha già mostrato il servizio: i dati restano per riprovare.
      error: () => this.saving.set(false),
    });
  }
}
