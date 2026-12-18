import {
  ChangeDetectionStrategy, Component, ElementRef, Injector, afterNextRender, computed, inject, linkedSignal, signal,
} from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { catchError, distinctUntilChanged, map, of, switchMap } from 'rxjs';
import { ClockService } from '../../../core/services/clock.service';
import { CoverService, CoverSuggestion } from '../../../core/services/cover.service';
import { GroupService } from '../../../core/services/group.service';
import { StorageService } from '../../../core/services/storage.service';
import { TripService } from '../../../core/services/trip.service';
import { todayIso } from '../../../core/utils/date.utils';
import { ButtonComponent } from '../../../shared/components/button/button.component';
import { IconButtonComponent } from '../../../shared/components/icon-button/icon-button.component';
import { StepProgressComponent } from '../../../shared/components/step-progress/step-progress.component';
import { CreateSummaryComponent } from './components/create-summary/create-summary.component';
import { CreateWhenComponent } from './components/create-when/create-when.component';
import { CreateWhereComponent } from './components/create-where/create-where.component';
import { CreateWhoComponent } from './components/create-who/create-who.component';
import {
  EMPTY_RANGE, RangePick, addUniqueName, dateRangeError, formatShortRange, isRangeComplete, joinNames, pushRecent,
} from './trip-create.utils';
import { TITLE_MAX, WIZARD_STEPS, WizardMeta, WizardStep } from './trip-wizard.model';

/**
 * Crea un viaggio da zero in 4 passi (#195): dove, quando, chi viene, riepilogo.
 * La pagina tiene tutto lo stato del flusso, così avanti e indietro non si perde nulla; i passi sono presentazionali.
 * Il viaggio si salva solo con «Crea il viaggio» e si apre quando il server lo ha salvato (#80).
 */
@Component({
  selector: 'app-trip-create',
  imports: [
    ButtonComponent, IconButtonComponent, StepProgressComponent,
    CreateWhereComponent, CreateWhenComponent, CreateWhoComponent, CreateSummaryComponent,
  ],
  templateUrl: './trip-create.component.html',
  styleUrl: './trip-create.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'mercato' },
})
export class TripCreateComponent {
  private readonly router = inject(Router);
  private readonly tripService = inject(TripService);
  private readonly groupService = inject(GroupService);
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

  // ── Passo 4: nome ──
  /** Nome scritto dall'utente; finché non lo tocca vale quello proposto dalle mete. */
  private readonly titleDraft = signal<string | null>(null);
  protected readonly title = computed(() => this.titleDraft() ?? this.meteNames().slice(0, TITLE_MAX));
  protected readonly titleError = signal('');
  protected readonly saving = signal(false);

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
        return this.groupId() ? '' : 'Scegli un gruppo per continuare';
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

  private goTo(step: WizardStep): void {
    this.step.set(step);
    // Nuovo passo: si riparte dall'alto e il lettore di schermo legge la domanda del passo.
    afterNextRender(() => {
      window.scrollTo({ top: 0 });
      this.host.nativeElement.querySelector<HTMLElement>('.tc-body h1')?.focus({ preventScroll: true });
    }, { injector: this.injector });
  }

  private create(): void {
    const groupId = this.groupId();
    const { start, end } = this.range();
    const mete = this.mete();
    if (this.saving() || !groupId || !start || !end || !mete.length) return;
    const place = mete[0].place;
    const cover = this.cover();
    const group = this.groupService.getGroupById(groupId);

    this.saving.set(true);
    this.tripService.createTrip({
      groupId,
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
      currency: group?.currency || 'EUR',
      tags: [],
    }).subscribe({
      next: created => {
        // Linee guida Unsplash: la foto usata davvero va segnalata come «download».
        if (cover) this.covers.trackDownload(cover.downloadLocation);
        this.router.navigate(['/trips', created.id]);
      },
      // L'errore l'ha già mostrato il servizio: i dati restano per riprovare.
      error: () => this.saving.set(false),
    });
  }
}
