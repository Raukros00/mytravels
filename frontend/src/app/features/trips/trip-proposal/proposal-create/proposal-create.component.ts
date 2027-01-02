import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, linkedSignal, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { catchError, map, of } from 'rxjs';
import { ProposalApiError } from '../../../../core/models/proposal.model';
import { ClockService } from '../../../../core/services/clock.service';
import { CoverService, CoverSuggestion } from '../../../../core/services/cover.service';
import { GroupService } from '../../../../core/services/group.service';
import { NetworkStatusService } from '../../../../core/services/network-status.service';
import { Place } from '../../../../core/services/place.service';
import { StorageService } from '../../../../core/services/storage.service';
import { ToastService } from '../../../../core/services/toast.service';
import { TripService } from '../../../../core/services/trip.service';
import { todayIso } from '../../../../core/utils/date.utils';
import { AvatarGroupComponent } from '../../../../shared/components/avatar-group/avatar-group.component';
import { BannerComponent } from '../../../../shared/components/banner/banner.component';
import { ButtonComponent } from '../../../../shared/components/button/button.component';
import { CityAutocompleteComponent } from '../../../../shared/components/city-autocomplete/city-autocomplete.component';
import { IconButtonComponent } from '../../../../shared/components/icon-button/icon-button.component';
import { ListRowComponent } from '../../../../shared/components/list-row/list-row.component';
import { ModalComponent } from '../../../../shared/components/modal/modal.component';
import { TextFieldComponent } from '../../../../shared/components/text-field/text-field.component';
import { CreateWhenComponent } from '../../trip-create/components/create-when/create-when.component';
import {
  EMPTY_RANGE, RangePick, addUniqueName, formatShortRange, isRangeComplete, pushRecent,
} from '../../trip-create/trip-create.utils';
import { TITLE_MAX, WizardMeta } from '../../trip-create/trip-wizard.model';
import { DeadlineFieldComponent } from '../components/deadline-field/deadline-field.component';
import { ProposalService } from '../data-access/proposal.service';
import {
  MAX_OPTIONS, addUniqueRange, deadlineError, deadlineErrorText, defaultDeadline, membersWithYou, suggestedTitle,
  toOffsetIso, votersSentence,
} from '../proposal.utils';

/** Date in gara. */
interface DatesPick {
  startDate: string;
  endDate: string;
}

/** Foglio aperto sopra la schermata. */
type Sheet = 'meta' | 'dates' | 'group' | null;

/**
 * «Proponi al gruppo» (#202, design `F_Proponi`): mete e date in gara (da 1 a 6 ciascuna), il gruppo che vota
 * («Cambia») e la scadenza del voto. Le mete si cercano come nel passo «Dove» (stessi suggerimenti di città, anche
 * a testo libero), le date si scelgono con il calendario del passo «Quando». Votano tutti i membri attuali del gruppo.
 * La proposta parte solo con «Invia la proposta», con la connessione; il toast di successo arriva dopo la risposta.
 */
@Component({
  selector: 'app-proposal-create',
  imports: [
    RouterLink, AvatarGroupComponent, BannerComponent, ButtonComponent, CityAutocompleteComponent, IconButtonComponent,
    ListRowComponent, ModalComponent, TextFieldComponent, CreateWhenComponent, DeadlineFieldComponent,
  ],
  templateUrl: './proposal-create.component.html',
  styleUrl: './proposal-create.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'mercato' },
})
export class ProposalCreateComponent {
  private readonly router = inject(Router);
  private readonly proposals = inject(ProposalService);
  private readonly groupService = inject(GroupService);
  private readonly tripService = inject(TripService);
  private readonly toast = inject(ToastService);
  private readonly covers = inject(CoverService);
  private readonly clock = inject(ClockService);
  private readonly storage = inject(StorageService);
  private readonly network = inject(NetworkStatusService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly maxOptions = MAX_OPTIONS;
  protected readonly titleMax = TITLE_MAX;
  protected readonly now = this.clock.now;
  protected readonly today = computed(() => todayIso(this.clock.now()));
  protected readonly offline = this.network.offline;
  protected readonly sheet = signal<Sheet>(null);

  // ── Mete ──
  protected readonly mete = signal<WizardMeta[]>([]);
  protected readonly metaQuery = new FormControl('', { nonNullable: true });
  private readonly recentPlaces = signal(this.storage.getRecentPlaces());
  protected readonly recent = computed(() => {
    const chosen = new Set(this.mete().map(m => m.place?.id).filter(Boolean));
    return this.recentPlaces().filter(p => !chosen.has(p.id)).slice(0, 4);
  });
  /** Copertina proposta per ogni meta (per nome), cercata quando la si aggiunge. */
  private readonly coverByName = signal<Record<string, CoverSuggestion | null>>({});

  // ── Date ──
  protected readonly dates = signal<DatesPick[]>([]);
  /** Intervallo che si sta scegliendo nel foglio «Aggiungi delle date». */
  protected readonly range = signal<RangePick>(EMPTY_RANGE);
  protected readonly rangeReady = computed(() => isRangeComplete(this.range(), this.today()));
  protected readonly rangeDuplicate = computed(() => {
    const { start, end } = this.range();
    return !!start && !!end && this.dates().some(d => d.startDate === start && d.endDate === end);
  });

  // ── Chi vota ──
  protected readonly groups = this.groupService.userGroups;
  /** Gruppo da cui si arriva (`/trips/propose?groupId=…`), se è tra i propri; altrimenti quello attivo o il primo. */
  private readonly requestedGroupId = inject(ActivatedRoute).snapshot.queryParamMap.get('groupId');
  protected readonly groupId = linkedSignal(() => {
    const groups = this.groups();
    const wanted = [this.requestedGroupId, this.groupService.activeGroup()?.id].find(id => id && groups.some(g => g.id === id));
    return wanted ?? groups[0]?.id ?? null;
  });
  protected readonly group = computed(() => this.groups().find(g => g.id === this.groupId()) ?? null);
  protected readonly groupMeta = computed(() => membersWithYou(this.group()?.members.length ?? 1));
  protected readonly subtitle = computed(() => votersSentence(this.group()?.name ?? null));

  // ── Nome e scadenza ──
  private readonly titleDraft = signal('');
  protected readonly suggested = computed(() => suggestedTitle(this.mete().map(m => m.name), TITLE_MAX));
  protected readonly title = computed(() => this.titleDraft().trim() || this.suggested());
  protected readonly deadline = signal<Date | null>(defaultDeadline(this.clock.now()));
  /** L'errore della scadenza si mostra dopo averla toccata o dopo aver provato a inviare. */
  private readonly deadlineTouched = signal(false);
  protected readonly deadlineError = computed(() => {
    const text = deadlineErrorText(deadlineError(this.deadline(), this.clock.now()));
    return this.deadlineTouched() ? text : null;
  });

  protected readonly saving = signal(false);

  /** Perché «Invia la proposta» è spento (vuoto = si può inviare). */
  protected readonly blockedReason = computed(() => {
    if (this.offline()) return 'Serve la connessione per inviare la proposta';
    if (!this.group()) return 'Scegli il gruppo che vota';
    if (!this.mete().length) return 'Aggiungi almeno una meta';
    if (!this.dates().length) return 'Aggiungi almeno delle date';
    const error = deadlineErrorText(deadlineError(this.deadline(), this.clock.now()));
    if (error) return 'Controlla fino a quando si vota';
    return '';
  });

  protected dateLabel(d: DatesPick): string {
    return formatShortRange(d.startDate, d.endDate);
  }

  protected openSheet(sheet: Exclude<Sheet, null>): void {
    if (sheet === 'dates') this.range.set(EMPTY_RANGE);
    if (sheet === 'meta') this.metaQuery.setValue('');
    this.sheet.set(sheet);
  }

  protected closeSheet(): void {
    this.sheet.set(null);
  }

  // ── Mete ──

  protected pickPlace(place: Place): void {
    this.addMeta({ name: place.name, place });
  }

  protected addTextMeta(text: string): void {
    this.addMeta({ name: text, place: null });
  }

  private addMeta(meta: WizardMeta): void {
    this.metaQuery.setValue('');
    this.closeSheet();
    if (this.mete().length >= MAX_OPTIONS) return;
    const before = this.mete().length;
    this.mete.update(list => addUniqueName(list, meta));
    if (this.mete().length === before) {
      // Il nome com'è in lista ("Matera"), non come è stato scritto ("matera").
      const same = this.mete().find(m => m.name.trim().toLocaleLowerCase('it-IT') === meta.name.trim().toLocaleLowerCase('it-IT'));
      this.toast.info(`${same?.name ?? meta.name} è già tra le mete in gara.`);
      return;
    }
    if (meta.place) {
      const recent = pushRecent(this.recentPlaces(), meta.place);
      this.recentPlaces.set(recent);
      this.storage.setRecentPlaces(recent);
    }
    this.findCover(meta);
  }

  protected removeMeta(index: number): void {
    this.mete.update(list => list.filter((_, i) => i !== index));
  }

  /** Copertina per la meta (Unsplash tramite il backend): se non arriva, la meta resta senza. */
  private findCover(meta: WizardMeta): void {
    const term = meta.place?.intlName || meta.name;
    if (term.trim().length < 3) return;
    this.covers.search(term).pipe(
      map(res => (res.enabled ? res.results[0] ?? null : null)),
      catchError(() => of(null)),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(cover => this.coverByName.update(all => ({ ...all, [meta.name]: cover })));
  }

  // ── Date ──

  protected addRange(): void {
    const { start, end } = this.range();
    if (!this.rangeReady() || !start || !end || this.dates().length >= MAX_OPTIONS) return;
    this.dates.update(list => addUniqueRange(list, { startDate: start, endDate: end })
      .sort((a, b) => a.startDate.localeCompare(b.startDate) || a.endDate.localeCompare(b.endDate)));
    this.closeSheet();
  }

  protected removeDates(index: number): void {
    this.dates.update(list => list.filter((_, i) => i !== index));
  }

  // ── Chi vota, nome, scadenza ──

  protected pickGroup(id: string): void {
    this.groupId.set(id);
    this.closeSheet();
  }

  protected setTitle(value: string): void {
    this.titleDraft.set(value);
  }

  protected setDeadline(value: Date | null): void {
    this.deadline.set(value);
    this.deadlineTouched.set(true);
  }

  // ── Invio ──

  protected exit(): void {
    this.router.navigate(this.requestedGroupId ? ['/groups', this.requestedGroupId] : ['/trips']);
  }

  protected submit(): void {
    this.deadlineTouched.set(true);
    const group = this.group();
    const deadline = this.deadline();
    if (this.saving() || this.blockedReason() || !group || !deadline) return;

    const covers = this.coverByName();
    const used = this.mete().map(m => covers[m.name] ?? null);
    this.saving.set(true);
    this.proposals.create(group.id, {
      title: this.title().slice(0, TITLE_MAX),
      destinations: this.mete().map((m, i) => ({
        destination: m.name,
        country: m.place?.country ?? null,
        countryCode: m.place?.countryCode || null,
        destinationPlaceId: m.place?.id ?? null,
        destinationIntlName: m.place?.intlName ?? null,
        destinationLat: m.place?.lat ?? null,
        destinationLng: m.place?.lng ?? null,
        coverUrl: used[i]?.url ?? null,
        coverCreditName: used[i]?.authorName ?? null,
        coverCreditUrl: used[i]?.authorUrl ?? null,
      })),
      dates: this.dates().map(d => ({ startDate: d.startDate, endDate: d.endDate })),
      deadline: toOffsetIso(deadline),
      currency: group.currency || 'EUR',
    }).subscribe({
      next: view => {
        // Linee guida Unsplash: le foto usate davvero vanno segnalate come «download».
        used.forEach(c => c && this.covers.trackDownload(c.downloadLocation));
        this.saving.set(false);
        // La proposta entra subito in «Da decidere»; chi l'ha creata vota per primo.
        this.tripService.ensureTripLoaded(view.tripId);
        this.toast.success(`Proposta inviata a ${group.name}: ora si vota.`);
        this.router.navigate(['/trips', view.tripId, 'vote'], { replaceUrl: true });
      },
      error: err => {
        this.saving.set(false);
        const body = (err?.error ?? {}) as ProposalApiError;
        console.warn('Could not create the proposal:', err?.status, body.code);
        if (err?.status === 400 && body.code === 'PROPOSAL_INVALID' && body.message) this.toast.error(body.message);
        else if (err?.status === 404) this.toast.error('Non fai più parte di questo gruppo: scegline un altro.');
        else this.toast.error('Non è stato possibile inviare la proposta. Riprova.');
      },
    });
  }
}
