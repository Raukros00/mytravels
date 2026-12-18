import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';
import { ProposalApiError, ProposalOption, ProposalView } from '../../../../core/models/proposal.model';
import { AuthService } from '../../../../core/services/auth.service';
import { ClockService } from '../../../../core/services/clock.service';
import { GroupService } from '../../../../core/services/group.service';
import { NetworkStatusService } from '../../../../core/services/network-status.service';
import { ToastService } from '../../../../core/services/toast.service';
import { TripService } from '../../../../core/services/trip.service';
import { BannerComponent } from '../../../../shared/components/banner/banner.component';
import { ButtonComponent } from '../../../../shared/components/button/button.component';
import { EmptyStateComponent } from '../../../../shared/components/empty-state/empty-state.component';
import { IconButtonComponent } from '../../../../shared/components/icon-button/icon-button.component';
import { SkeletonComponent } from '../../../../shared/components/skeleton/skeleton.component';
import { TagComponent } from '../../../../shared/components/tag/tag.component';
import { formatTripRange } from '../../trip-list/trip-home.utils';
import { VoteOptionVm, VoteOptionsComponent } from '../components/vote-options/vote-options.component';
import { ProposalService } from '../data-access/proposal.service';
import {
  VoteSelection, canRemindNow, formatDeadlineShort, formatTime, missingVoteKinds, optionLabel, pendingText,
  voteOptionIds, votePercent, votedText,
} from '../proposal.utils';

/** Ogni quanto si ricaricano i conteggi mentre la votazione è aperta e la pagina è visibile. */
const REFRESH_MS = 20_000;

type LoadState = 'loading' | 'ready' | 'not-found' | 'error';

/**
 * Votazione di una proposta (#203, design `F_Voto`): titolo, scadenza, avanzamento, le opzioni di «Dove» e
 * «Quando» con i conteggi e il proprio voto, «Manca X. Ricordaglielo» e «Cambia il mio voto».
 * - Si vota toccando un'opzione per tipo (i tipi con una sola opzione non chiedono scelta) e poi «Vota»;
 *   il voto si salva sul server e solo dopo la risposta arriva il toast. Finché la votazione è aperta lo si cambia.
 * - I conteggi si aggiornano da soli (ogni 20 secondi e al ritorno sulla pagina); il server chiude la votazione
 *   alla scadenza e la schermata passa allo stato chiuso.
 * - Offline si vedono gli ultimi dati, ma votare e ricordare richiedono la connessione.
 * Funziona anche con le proposte nate prima del voto per opzione (una meta, una data, senza scadenza: vince la
 * maggioranza).
 */
@Component({
  selector: 'app-proposal-vote',
  imports: [
    RouterLink, BannerComponent, ButtonComponent, EmptyStateComponent, IconButtonComponent, SkeletonComponent,
    TagComponent, VoteOptionsComponent,
  ],
  templateUrl: './proposal-vote.component.html',
  styleUrl: './proposal-vote.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'mercato' },
})
export class ProposalVoteComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly proposals = inject(ProposalService);
  private readonly groupService = inject(GroupService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  private readonly clock = inject(ClockService);
  private readonly network = inject(NetworkStatusService);
  private readonly tripService = inject(TripService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly document = inject(DOCUMENT);

  private tripId = this.route.snapshot.paramMap.get('id') ?? '';
  private loading: Subscription | null = null;

  protected readonly view = signal<ProposalView | null>(null);
  protected readonly loadState = signal<LoadState>('loading');
  /** «Cambia il mio voto» premuto: le opzioni tornano da scegliere. */
  private readonly editing = signal(false);
  protected readonly selection = signal<VoteSelection>({ destination: null, dates: null });
  protected readonly saving = signal(false);
  protected readonly reminding = signal(false);
  protected readonly showVoters = signal(false);
  protected readonly offline = this.network.offline;

  private readonly me = computed(() => this.auth.currentUser()?.id ?? null);
  private readonly members = computed(() => {
    const groupId = this.view()?.groupId;
    return this.groupService.userGroups().find(g => g.id === groupId)?.members ?? [];
  });

  protected readonly isOpen = computed(() => {
    const v = this.view();
    return !!v && v.status === 'open' && !v.tripConfirmed;
  });
  protected readonly hasVoted = computed(() => {
    const v = this.view();
    const me = this.me();
    return !!v && !!me && !v.pendingMemberIds.includes(me);
  });
  /** Si sta scegliendo il voto: prima volta o dopo «Cambia il mio voto». */
  protected readonly voting = computed(() => this.isOpen() && (this.editing() || !this.hasVoted()));

  /** «Si vota fino a dom 20, 21:00»; le proposte senza scadenza si chiudono a maggioranza. */
  protected readonly deadlineText = computed(() => {
    const deadline = this.view()?.deadline;
    if (!deadline) return 'Senza scadenza';
    return `Si vota fino a ${formatDeadlineShort(new Date(deadline), this.clock.now())}`;
  });
  protected readonly votedLine = computed(() => {
    const v = this.view();
    return v ? votedText(v.votedCount, v.memberCount) : '';
  });

  protected readonly destinationRows = computed(() => this.rows(this.view()?.destinations ?? [], this.selection().destination));
  protected readonly datesRows = computed(() => this.rows(this.view()?.dates ?? [], this.selection().dates));

  /** Perché «Vota» è spento (vuoto = si può votare). */
  protected readonly voteBlocked = computed(() => {
    const v = this.view();
    if (!v) return '';
    if (this.offline()) return 'Serve la connessione per votare';
    const missing = missingVoteKinds(v, this.selection());
    if (missing.length === 2) return 'Scegli una meta e le date';
    if (missing[0] === 'destination') return 'Scegli una meta';
    if (missing[0] === 'dates') return 'Scegli le date';
    return '';
  });

  /** Chi non ha ancora votato, tranne l'utente (il suo voto lo chiede la schermata stessa). */
  private readonly pendingOthers = computed(() => {
    const me = this.me();
    return (this.view()?.pendingMemberIds ?? []).filter(id => id !== me);
  });
  protected readonly pendingLine = computed(() => (this.isOpen() ? pendingText(this.pendingOthers().map(id => this.nameOf(id))) : ''));
  protected readonly canRemind = computed(() => {
    const v = this.view();
    return !!v && this.isOpen() && this.pendingOthers().length > 0 && !this.offline() && canRemindNow(v.lastReminderAt, v.now);
  });
  /** «Promemoria inviato alle 15:42» nell'ora successiva al promemoria. */
  protected readonly remindedLine = computed(() => {
    const v = this.view();
    if (!v?.lastReminderAt || canRemindNow(v.lastReminderAt, v.now)) return '';
    return `Promemoria inviato alle ${formatTime(new Date(v.lastReminderAt))}.`;
  });

  constructor() {
    this.route.paramMap.pipe(takeUntilDestroyed()).subscribe(params => {
      const id = params.get('id') ?? '';
      if (id === this.tripId && this.view()) return;
      this.tripId = id;
      this.view.set(null);
      this.editing.set(false);
      this.loadState.set('loading');
      this.load();
    });

    // Conteggi aggiornati senza ricaricare a mano: a intervalli e al ritorno sulla pagina.
    const win = this.document.defaultView;
    if (win) {
      const timer = win.setInterval(() => this.refreshIfVisible(), REFRESH_MS);
      const onVisible = () => this.refreshIfVisible();
      this.document.addEventListener('visibilitychange', onVisible);
      this.destroyRef.onDestroy(() => {
        win.clearInterval(timer);
        this.document.removeEventListener('visibilitychange', onVisible);
      });
    }
  }

  protected nameOf(id: string): string {
    if (id === this.me()) return 'Tu';
    return this.members().find(m => m.id === id)?.name?.split(' ')[0] ?? 'Un membro';
  }

  private rows(options: readonly ProposalOption[], selected: string | null): VoteOptionVm[] {
    const v = this.view();
    const voting = this.voting();
    const showVoters = this.showVoters();
    return options.map(o => ({
      id: o.id,
      label: optionLabel(o, formatTripRange),
      sub: o.kind === 'destination' && o.country ? o.country : '',
      votes: o.votes,
      percent: votePercent(o.votes, v?.votedCount ?? 0),
      mine: o.mine,
      winner: o.winner,
      selectable: voting && options.length > 1,
      selected: voting && (options.length === 1 || o.id === selected),
      voters: showVoters ? (o.voterIds.length ? o.voterIds.map(id => this.nameOf(id)).join(', ') : 'Nessun voto') : '',
    }));
  }

  // ── Caricamento ──

  protected load(): void {
    this.loading?.unsubscribe();
    this.loading = this.proposals.get(this.tripId).subscribe({
      next: view => this.applyView(view),
      error: err => {
        console.warn('Could not load the proposal:', err?.status);
        if (err?.status === 404) this.loadState.set('not-found');
        else if (!this.view()) this.loadState.set('error');
      },
    });
  }

  private refreshIfVisible(): void {
    if (this.document.visibilityState !== 'visible' || this.saving() || this.offline()) return;
    if (this.loadState() === 'ready' && !this.isOpen()) return;
    this.load();
  }

  private applyView(view: ProposalView): void {
    const first = !this.view();
    const wasConfirmed = this.view()?.tripConfirmed;
    this.view.set(view);
    this.loadState.set('ready');
    // Prima apertura (o voto appena salvato): la scelta parte dal proprio voto.
    if (first) this.selection.set({ destination: view.myDestinationOptionId, dates: view.myDatesOptionId });
    if (view.status !== 'open' || view.tripConfirmed) this.editing.set(false);
    // Viaggio creato nel frattempo: la copia locale del viaggio va aggiornata (home, dettaglio).
    if (view.tripConfirmed && wasConfirmed === false) this.tripService.ensureTripLoaded(view.tripId);
  }

  // ── Voto ──

  protected pick(kind: 'destination' | 'dates', id: string): void {
    this.selection.update(s => ({ ...s, [kind]: id }));
  }

  protected startEditing(): void {
    const v = this.view();
    if (!v) return;
    this.selection.set({ destination: v.myDestinationOptionId, dates: v.myDatesOptionId });
    this.editing.set(true);
  }

  protected cancelEditing(): void {
    this.editing.set(false);
  }

  protected vote(): void {
    const v = this.view();
    if (!v || this.saving() || this.voteBlocked()) return;
    const ids = voteOptionIds(v, this.selection());
    if (!ids.length) return;
    const changed = this.hasVoted();
    this.saving.set(true);
    this.proposals.vote(v.tripId, ids).subscribe({
      next: saved => {
        this.saving.set(false);
        this.editing.set(false);
        this.view.set(saved);
        this.selection.set({ destination: saved.myDestinationOptionId, dates: saved.myDatesOptionId });
        this.toast.success(changed ? 'Voto cambiato.' : 'Voto registrato.');
        // «Votato» nella home.
        this.tripService.ensureTripLoaded(saved.tripId);
        if (saved.tripConfirmed) this.toast.success(`«${saved.title}» è stato scelto dal gruppo!`);
      },
      error: err => {
        this.saving.set(false);
        this.handleError(err, 'Non è stato possibile registrare il voto. Riprova.');
      },
    });
  }

  // ── Ricordaglielo ──

  protected remind(): void {
    const v = this.view();
    if (!v || this.reminding() || !this.canRemind()) return;
    const names = this.pendingOthers().map(id => this.nameOf(id));
    this.reminding.set(true);
    this.proposals.remind(v.tripId).subscribe({
      next: res => {
        this.reminding.set(false);
        this.view.update(cur => (cur ? { ...cur, lastReminderAt: res.lastReminderAt ?? cur.lastReminderAt } : cur));
        if (res.recipients === 0) this.toast.info('Hanno già votato tutti.');
        else this.toast.success(`Promemoria inviato a ${res.recipients === 1 && names.length === 1 ? names[0] : `${res.recipients} persone`}.`);
      },
      error: err => {
        this.reminding.set(false);
        const body = (err?.error ?? {}) as ProposalApiError;
        if (err?.status === 429) {
          console.warn('Reminder rejected: too soon');
          const minutes = Math.max(1, Math.ceil((body.retryAfterSeconds ?? 3600) / 60));
          this.toast.info(`Promemoria già inviato da poco: riprova tra ${minutes} ${minutes === 1 ? 'minuto' : 'minuti'}.`);
          this.load();
          return;
        }
        this.handleError(err, 'Non è stato possibile inviare il promemoria. Riprova.');
      },
    });
  }

  protected toggleVoters(): void {
    this.showVoters.update(v => !v);
  }

  protected exit(): void {
    this.router.navigate(['/trips']);
  }

  /** Errori delle azioni: votazione chiusa o viaggio creato nel frattempo → si ricarica; altrimenti toast. */
  private handleError(err: { status?: number; error?: ProposalApiError } | null, fallback: string): void {
    const body = (err?.error ?? {}) as ProposalApiError;
    console.warn('Proposal action failed:', err?.status, body.code);
    switch (body.code) {
      case 'PROPOSAL_CLOSED':
        this.toast.info('La votazione si è chiusa nel frattempo.');
        this.load();
        return;
      case 'PROPOSAL_ALREADY_CONFIRMED':
        this.toast.info('Il viaggio è già stato creato.');
        this.load();
        return;
    }
    if (err?.status === 404) {
      this.loadState.set('not-found');
      return;
    }
    this.toast.error(fallback);
  }
}
