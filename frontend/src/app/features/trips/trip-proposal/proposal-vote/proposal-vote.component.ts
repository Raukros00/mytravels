import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';
import { ProposalApiError, ProposalOption, ProposalOptionKind, ProposalView } from '../../../../core/models/proposal.model';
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
import { ModalComponent } from '../../../../shared/components/modal/modal.component';
import { SkeletonComponent } from '../../../../shared/components/skeleton/skeleton.component';
import { TagComponent } from '../../../../shared/components/tag/tag.component';
import { formatTripRange } from '../../trip-list/trip-home.utils';
import { DeadlineFieldComponent } from '../components/deadline-field/deadline-field.component';
import { VoteOptionVm, VoteOptionsComponent } from '../components/vote-options/vote-options.component';
import { ProposalService } from '../data-access/proposal.service';
import {
  TieGroup, VoteSelection, canRemindNow, chooserText, creatorText, deadlineError, deadlineErrorText, decidedSummary,
  defaultDeadline, formatDeadlineShort, formatTime, missingVoteKinds, optionLabel, pendingText, tieMessage, toOffsetIso,
  voteOptionIds, votePercent, votedText,
} from '../proposal.utils';

/** Ogni quanto si ricaricano i conteggi mentre la votazione è aperta e la pagina è visibile. */
const REFRESH_MS = 20_000;

type LoadState = 'loading' | 'ready' | 'not-found' | 'error';

/** Dialogo aperto: riapertura con la nuova scadenza o conferma della chiusura anticipata. */
type Dialog = 'reopen' | 'close' | null;

/** Pareggio su un solo tipo tra due opzioni: i bottoni del design «Scegli A e crea il viaggio» / «Scegli B». */
interface TiePair {
  kind: ProposalOptionKind;
  a: { id: string; label: string };
  b: { id: string; label: string };
}

/**
 * Votazione di una proposta (#203, design `F_Voto`): titolo, scadenza, avanzamento, le opzioni di «Dove» e
 * «Quando» con i conteggi e il proprio voto, «Manca X. Ricordaglielo» e «Cambia il mio voto».
 * - Si vota toccando un'opzione per tipo (i tipi con una sola opzione non chiedono scelta) e poi «Vota»;
 *   il voto si salva sul server e solo dopo la risposta arriva il toast. Finché la votazione è aperta lo si cambia.
 * - I conteggi si aggiornano da soli (ogni 20 secondi e al ritorno sulla pagina); il server chiude la votazione
 *   alla scadenza e la schermata passa allo stato chiuso.
 * - Offline si vedono gli ultimi dati, ma votare e ricordare richiedono la connessione.
 * Votazione chiusa (#204, design `F_Voto_Pareggio`, `F_Voto_Deciso`):
 * - pareggio: messaggio calcolato dai dati su chi decide; solo chi ha creato la proposta (o un admin, se l'autore ha
 *   lasciato il gruppo) sceglie tra le opzioni a pari merito e crea il viaggio, oppure riapre il voto con una nuova
 *   scadenza (i voti restano); gli altri vedono lo stato in sola lettura;
 * - decisa: esito in basilico e «Crea il viaggio a …» (il viaggio non nasce da solo);
 * - chi può gestire la votazione la chiude anche prima della scadenza.
 * Funziona anche con le proposte nate prima del voto per opzione (una meta, una data, senza scadenza: vince la
 * maggioranza).
 */
@Component({
  selector: 'app-proposal-vote',
  imports: [
    RouterLink, BannerComponent, ButtonComponent, DeadlineFieldComponent, EmptyStateComponent, IconButtonComponent,
    ModalComponent, SkeletonComponent, TagComponent, VoteOptionsComponent,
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
  /** Azione di gestione in corso (chiudi, riapri, scegli, crea il viaggio). */
  protected readonly managing = signal(false);
  protected readonly dialog = signal<Dialog>(null);
  /** Scelta tra le opzioni a pari merito (pareggio con più di due opzioni o su entrambi i tipi). */
  protected readonly choice = signal<VoteSelection>({ destination: null, dates: null });
  protected readonly now = this.clock.now;
  /** Nuova scadenza nel dialogo «Riapri il voto». */
  protected readonly reopenDeadline = signal<Date | null>(null);
  protected readonly reopenError = computed(() => deadlineErrorText(deadlineError(this.reopenDeadline(), this.clock.now())));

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

  // ── Votazione chiusa (#204) ──

  /** Chiusa con un pareggio da risolvere. */
  protected readonly isTie = computed(() => {
    const v = this.view();
    return !!v && v.status === 'closed' && !v.tripConfirmed;
  });
  /** Decisa: manca solo «Crea il viaggio». */
  protected readonly isDecided = computed(() => {
    const v = this.view();
    return !!v && v.status === 'decided' && !v.tripConfirmed;
  });
  protected readonly canManage = computed(() => !!this.view()?.canManage);
  /** Nome di chi ha creato la proposta, se è ancora nel gruppo (altrimenti decide un admin). */
  private readonly authorName = computed(() => {
    const author = this.view()?.proposedBy;
    const member = author ? this.members().find(m => m.id === author) : null;
    return member ? member.name.split(' ')[0] : null;
  });
  private readonly tiedKinds = computed<ProposalOptionKind[]>(() => {
    const v = this.view();
    if (!v || !this.isTie()) return [];
    return [...(v.destinationTied ? ['destination' as const] : []), ...(v.datesTied ? ['dates' as const] : [])];
  });
  protected readonly tieText = computed(() => {
    if (!this.isTie()) return '';
    const message = tieMessage(this.tieGroup('destination'), this.tieGroup('dates'));
    return `${message} ${chooserText(this.canManage(), this.authorName())}`;
  });
  /** Pareggio su un solo tipo tra due opzioni (il caso del design): due bottoni, senza dover toccare le righe. */
  protected readonly tiePair = computed<TiePair | null>(() => {
    const v = this.view();
    const kinds = this.tiedKinds();
    if (!v || !this.canManage() || kinds.length !== 1) return null;
    const kind = kinds[0];
    const leaders = (kind === 'destination' ? v.destinations : v.dates).filter(o => o.leading);
    if (leaders.length !== 2) return null;
    const item = (o: ProposalOption) => ({ id: o.id, label: optionLabel(o, formatTripRange) });
    return { kind, a: item(leaders[0]), b: item(leaders[1]) };
  });
  /** Si sceglie toccando le righe a pari merito (più di due opzioni, o pareggio su entrambi i tipi). */
  private readonly choosing = computed(() => this.isTie() && this.canManage() && !this.tiePair());
  protected readonly chooseBlocked = computed(() => {
    if (!this.choosing()) return '';
    if (this.offline()) return 'Serve la connessione';
    const c = this.choice();
    const missing = this.tiedKinds().filter(k => !c[k]);
    if (missing.length === 2) return 'Tocca una meta e delle date a pari merito';
    if (missing[0] === 'destination') return 'Tocca una delle mete a pari merito';
    if (missing[0] === 'dates') return 'Tocca una delle date a pari merito';
    return '';
  });
  /** Meta vincente (decisa) o scelta in corso: per «Crea il viaggio a Lecce». */
  protected readonly winnerDestination = computed(() => {
    const v = this.view();
    const id = v?.winnerDestinationId ?? this.choice().destination;
    return v?.destinations.find(d => d.id === id)?.destination ?? '';
  });
  protected readonly decidedText = computed(() => {
    const v = this.view();
    if (!v || !this.isDecided()) return '';
    const dates = v.dates.find(d => d.id === v.winnerDatesId);
    return decidedSummary(this.winnerDestination(), dates ? optionLabel(dates, formatTripRange) : '', v.votedCount, v.memberCount);
  });
  protected readonly creatorLine = computed(() => (this.isDecided() && !this.canManage() ? creatorText(this.authorName()) : ''));

  protected readonly destinationRows = computed(() => this.rows(this.view()?.destinations ?? [], 'destination'));
  protected readonly datesRows = computed(() => this.rows(this.view()?.dates ?? [], 'dates'));
  protected readonly destinationStatus = computed(() => this.sectionStatus('destination'));
  protected readonly datesStatus = computed(() => this.sectionStatus('dates'));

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

  /** Opzioni a pari merito di un tipo, con i loro voti (per il messaggio del pareggio). */
  private tieGroup(kind: ProposalOptionKind): TieGroup | null {
    const v = this.view();
    if (!v || !this.tiedKinds().includes(kind)) return null;
    const leaders = (kind === 'destination' ? v.destinations : v.dates).filter(o => o.leading);
    return { labels: leaders.map(o => optionLabel(o, formatTripRange)), votes: leaders[0]?.votes ?? 0 };
  }

  /** Stato delle sezioni nella votazione chiusa: «Pareggio» o, per il tipo già deciso, «Deciso insieme». */
  private sectionStatus(kind: ProposalOptionKind): { text: string; decided: boolean } {
    if (!this.isTie()) return { text: '', decided: false };
    return this.tiedKinds().includes(kind) ? { text: 'Pareggio', decided: false } : { text: 'Deciso insieme', decided: true };
  }

  private rows(options: readonly ProposalOption[], kind: ProposalOptionKind): VoteOptionVm[] {
    const v = this.view();
    const voting = this.voting();
    const showVoters = this.showVoters();
    const selected = this.selection()[kind];
    // Pareggio con la scelta sulle righe: si toccano solo le opzioni in testa del tipo a pari merito.
    const choosing = this.choosing() && this.tiedKinds().includes(kind);
    const chosen = this.choice()[kind];
    return options.map(o => ({
      id: o.id,
      label: optionLabel(o, formatTripRange),
      sub: o.kind === 'destination' && o.country ? o.country : '',
      votes: o.votes,
      percent: votePercent(o.votes, v?.votedCount ?? 0),
      mine: o.mine,
      winner: o.winner,
      selectable: choosing ? o.leading : voting && options.length > 1,
      selected: choosing ? o.id === chosen : voting && (options.length === 1 || o.id === selected),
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
    if (view.status !== 'closed') this.choice.set({ destination: null, dates: null });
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

  // ── Gestione: chiudi, riapri, scegli, crea il viaggio (#204) ──

  /** Tocco di una riga: voto (votazione aperta) o scelta nel pareggio. */
  protected pickOption(kind: ProposalOptionKind, id: string): void {
    if (this.choosing()) this.choice.update(c => ({ ...c, [kind]: id }));
    else this.pick(kind, id);
  }

  protected openReopen(): void {
    this.reopenDeadline.set(defaultDeadline(this.clock.now()));
    this.dialog.set('reopen');
  }

  protected closeDialog(): void {
    this.dialog.set(null);
  }

  /** Chiude la votazione adesso: stesso calcolo della scadenza. */
  protected closeNow(): void {
    const v = this.view();
    if (!v || this.managing()) return;
    this.managing.set(true);
    this.proposals.close(v.tripId).subscribe({
      next: closed => {
        this.managing.set(false);
        this.dialog.set(null);
        this.applyView(closed);
        this.toast.success(closed.status === 'closed' ? 'Votazione chiusa: c’è un pareggio da risolvere.' : 'Votazione chiusa.');
      },
      error: err => {
        this.managing.set(false);
        this.dialog.set(null);
        this.handleError(err, 'Non è stato possibile chiudere la votazione. Riprova.');
      },
    });
  }

  /** Riapre il voto con la nuova scadenza: i voti già dati restano. */
  protected reopen(): void {
    const v = this.view();
    const deadline = this.reopenDeadline();
    if (!v || !deadline || this.managing() || this.reopenError()) return;
    this.managing.set(true);
    this.proposals.reopen(v.tripId, toOffsetIso(deadline)).subscribe({
      next: reopened => {
        this.managing.set(false);
        this.dialog.set(null);
        this.applyView(reopened);
        this.selection.set({ destination: reopened.myDestinationOptionId, dates: reopened.myDatesOptionId });
        this.toast.success('Voto riaperto: i voti già dati restano, ognuno può cambiarli.');
      },
      error: err => {
        this.managing.set(false);
        const body = (err?.error ?? {}) as ProposalApiError;
        if (err?.status === 400 && body.code === 'PROPOSAL_INVALID' && body.message) {
          console.warn('Reopen rejected:', body.code, body.field);
          this.toast.error(body.message);
          return;
        }
        this.dialog.set(null);
        this.handleError(err, 'Non è stato possibile riaprire il voto. Riprova.');
      },
    });
  }

  /** Pareggio tra due opzioni: «Scegli A e crea il viaggio» (o «Scegli B»). */
  protected choosePair(id: string): void {
    const pair = this.tiePair();
    if (!pair) return;
    this.chooseAndCreate(pair.kind === 'destination' ? { destinationOptionId: id } : { datesOptionId: id });
  }

  /** Pareggio con la scelta sulle righe. */
  protected chooseSelected(): void {
    if (this.chooseBlocked()) return;
    const c = this.choice();
    const kinds = this.tiedKinds();
    this.chooseAndCreate({
      destinationOptionId: kinds.includes('destination') ? c.destination : null,
      datesOptionId: kinds.includes('dates') ? c.dates : null,
    });
  }

  /** Risolve il pareggio e poi crea il viaggio: se la seconda parte non riesce, la scelta resta e si riprova da lì. */
  private chooseAndCreate(choice: { destinationOptionId?: string | null; datesOptionId?: string | null }): void {
    const v = this.view();
    if (!v || this.managing() || this.offline()) return;
    this.managing.set(true);
    this.proposals.choose(v.tripId, choice).subscribe({
      next: decided => {
        this.applyView(decided);
        this.confirmTrip(decided.tripId, true);
      },
      error: err => {
        this.managing.set(false);
        this.handleError(err, 'Non è stato possibile salvare la scelta. Riprova.');
      },
    });
  }

  /** «Crea il viaggio»: la votazione decisa diventa un viaggio del gruppo. */
  protected createTrip(): void {
    const v = this.view();
    if (!v || this.managing() || this.offline()) return;
    this.managing.set(true);
    this.confirmTrip(v.tripId, false);
  }

  private confirmTrip(tripId: string, afterChoice: boolean): void {
    this.proposals.confirm(tripId).subscribe({
      next: confirmed => {
        this.managing.set(false);
        this.applyView(confirmed);
        this.tripService.ensureTripLoaded(confirmed.tripId);
        const where = confirmed.destinations.find(d => d.id === confirmed.winnerDestinationId)?.destination;
        this.toast.success(where ? `Viaggio creato: si va a ${where}!` : 'Viaggio creato!');
      },
      error: err => {
        this.managing.set(false);
        this.handleError(err, afterChoice
          ? 'Scelta salvata, ma non è stato possibile creare il viaggio. Riprova.'
          : 'Non è stato possibile creare il viaggio. Riprova.');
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
      case 'PROPOSAL_AUTHOR_ONLY':
        this.toast.error('Solo chi ha creato la proposta può farlo.');
        this.load();
        return;
      case 'PROPOSAL_STILL_OPEN':
      case 'PROPOSAL_NOT_TIED':
      case 'PROPOSAL_NOT_DECIDED':
      case 'PROPOSAL_CHOICE_INVALID':
        // Lo stato è cambiato nel frattempo (riaperta, decisa da altri…): si mostra quello attuale.
        this.toast.info('La votazione è cambiata nel frattempo: ecco lo stato aggiornato.');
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
