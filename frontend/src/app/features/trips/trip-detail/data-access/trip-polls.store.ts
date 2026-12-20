import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { Observable } from 'rxjs';
import { TranslateService } from '@ngx-translate/core';
import { AuthService } from '../../../../core/services/auth.service';
import { ToastService } from '../../../../core/services/toast.service';
import { TripService } from '../../../../core/services/trip.service';
import { LoadStatus } from '../../../../core/models/load-status.model';
import { TripPoll } from '../models/trip-poll.model';
import { applyLocalVote, upsertPoll } from '../trip-polls.utils';
import { apiErrorInfo, apiErrorKey } from '../trip-api-errors.utils';
import { TripPollsApi } from './trip-polls.api';

/** Proposta di un posto per un pasto: nuovo voto o posto aggiunto a quello aperto. */
export interface ProposePlaceRequest {
  placeId: string;
  day: number;
  meal: string;
  startTime: string | null;
  /** Scadenza ISO con fuso; null = quella automatica delle regole del viaggio (#237). */
  deadline: string | null;
}

/** Esito della proposta: `deadline` = il server vuole una scadenza esplicita (chiusura automatica non possibile). */
export type ProposeOutcome = 'ok' | 'deadline' | 'error';

/**
 * Voti del viaggio aperto (#235) per Food (voto del pasto) e Gruppo (decisioni aperte). Signals privati, mutazioni
 * solo dai metodi; il voto è ottimistico con ripristino e toast d'errore, i toast di conferma dopo la risposta.
 */
@Injectable({ providedIn: 'root' })
export class TripPollsStore {
  private readonly api = inject(TripPollsApi);
  private readonly toast = inject(ToastService);
  private readonly translate = inject(TranslateService);
  private readonly auth = inject(AuthService);
  private readonly trips = inject(TripService);

  private readonly _tripId = signal<string | null>(null);
  private readonly _polls = signal<TripPoll[]>([]);
  private readonly _status = signal<LoadStatus>('idle');
  /** Voti con una richiesta in corso (bottoni disattivati). */
  private readonly _busy = signal<ReadonlySet<string>>(new Set());

  readonly tripId = this._tripId.asReadonly();
  readonly polls = this._polls.asReadonly();
  readonly status = this._status.asReadonly();
  readonly busy = this._busy.asReadonly();
  /** «2 voti che aspettano te». */
  readonly waitingForMe = computed(() => this._polls().filter(p => p.status === 'open' && p.myOptionId == null).length);

  constructor() {
    // Logout: niente voti dell'utente precedente.
    effect(() => {
      if (!this.auth.currentUser()) this.reset();
    });
  }

  /** Carica (o ricarica) i voti del viaggio; cambiando viaggio si parte da vuoto. */
  load(tripId: string): void {
    if (this._tripId() !== tripId) {
      this._tripId.set(tripId);
      this._polls.set([]);
    }
    this._status.set(this._polls().length ? 'loaded' : 'loading');
    this.api.list(tripId).subscribe({
      next: res => {
        if (this._tripId() !== tripId) return;
        this._polls.set(res.polls ?? []);
        this._status.set('loaded');
      },
      error: err => {
        if (this._tripId() !== tripId) return;
        console.warn('Voti del viaggio non disponibili:', err?.status);
        this._status.set('error');
      }
    });
  }

  reset(): void {
    this._tripId.set(null);
    this._polls.set([]);
    this._status.set('idle');
    this._busy.set(new Set());
  }

  /** Vota (o cambia voto); `null` ritira il voto. */
  vote(pollId: string, optionId: string | null): void {
    const tripId = this._tripId();
    const me = this.auth.currentUser()?.id;
    const poll = this._polls().find(p => p.id === pollId);
    if (!tripId || !me || !poll || this._busy().has(pollId)) return;
    this._polls.update(list => upsertPoll(list, applyLocalVote(poll, optionId, me)));
    const request = optionId ? this.api.vote(tripId, pollId, optionId) : this.api.unvote(tripId, pollId);
    this.run(pollId, request, {
      success: optionId ? 'trip.food.poll.voted' : 'trip.food.poll.withdrawn',
      rollback: () => this._polls.update(list => upsertPoll(list, poll))
    });
  }

  /** Chiude subito il voto (chi l'ha creato o un admin). */
  close(pollId: string): void {
    const tripId = this._tripId();
    if (!tripId) return;
    this.run(pollId, this.api.close(tripId, pollId), { success: 'trip.food.poll.closed_ok' });
  }

  /** Pareggio: sceglie il posto vincente. */
  choose(pollId: string, optionId: string): void {
    const tripId = this._tripId();
    if (!tripId) return;
    this.run(pollId, this.api.choose(tripId, pollId, optionId), { success: 'trip.food.poll.chosen' });
  }

  /** Toglie un posto proposto (chi l'ha proposto o chi ha creato il voto). */
  removeOption(pollId: string, optionId: string): void {
    const tripId = this._tripId();
    if (!tripId) return;
    this.run(pollId, this.api.removeOption(tripId, pollId, optionId), { success: 'trip.food.poll.option_removed' });
  }

  /** «Ricordaglielo»: push a chi non ha ancora votato (una volta l'ora). */
  remind(pollId: string): void {
    const tripId = this._tripId();
    if (!tripId || this._busy().has(pollId)) return;
    this.setBusy(pollId, true);
    this.api.remind(tripId, pollId).subscribe({
      next: res => {
        this.setBusy(pollId, false);
        this._polls.update(list => list.map(p => p.id === pollId ? { ...p, lastReminderAt: res.lastReminderAt } : p));
        this.toast.success(this.translate.instant('trip.food.poll.reminded', { count: res.sent }));
      },
      error: err => {
        this.setBusy(pollId, false);
        console.warn('Promemoria del voto non inviato:', err?.status);
        this.toast.error(this.translate.instant(apiErrorKey(err)));
      }
    });
  }

  /**
   * Propone un posto per un pasto: se c'è già un voto aperto per quel giorno e pasto lo aggiunge, altrimenti apre
   * il voto. Senza scadenza vale la chiusura automatica delle regole; se il server non può calcolarla risponde
   * `deadline` e la modale la chiede.
   */
  propose(req: ProposePlaceRequest): Promise<ProposeOutcome> {
    const tripId = this._tripId();
    if (!tripId) return Promise.resolve('error');
    const open = this._polls().find(p => p.kind === 'meal' && p.status === 'open' && p.day === req.day && p.meal === req.meal);
    const request = open
      ? this.api.addPlace(tripId, open.id, req.placeId)
      : this.api.create(tripId, {
        kind: 'meal', day: req.day, meal: req.meal, startTime: req.startTime || null,
        deadline: req.deadline || null, options: [{ placeId: req.placeId }]
      });
    return new Promise(resolve => {
      request.subscribe({
        next: poll => {
          this._polls.update(list => upsertPoll(list, poll));
          this.toast.success(this.translate.instant(open ? 'trip.food.propose.added' : 'trip.food.propose.created'));
          resolve('ok');
        },
        error: err => {
          const info = apiErrorInfo(err);
          console.warn('Proposta non salvata:', info.status, info.code);
          if (info.status === 400 && info.code === 'POLL_INVALID' && info.field === 'deadline') {
            resolve('deadline');
            return;
          }
          // Un voto aperto nel frattempo da un altro membro: si ricarica e si riprova ad aggiungere.
          if (info.code === 'POLL_MEAL_ALREADY_OPEN') this.load(tripId);
          this.toast.error(this.translate.instant(apiErrorKey(err)));
          resolve('error');
        }
      });
    });
  }

  private run(pollId: string, request: Observable<TripPoll>, opts: { success: string; rollback?: () => void }): void {
    const tripId = this._tripId();
    if (!tripId) return;
    this.setBusy(pollId, true);
    request.subscribe({
      next: poll => {
        this.setBusy(pollId, false);
        if (this._tripId() !== tripId) return;
        this._polls.update(list => upsertPoll(list, poll));
        // Voto deciso: il posto vincente è diventato una tappa, il viaggio va riletto.
        if (poll.status === 'decided') this.trips.ensureTripLoaded(tripId);
        this.toast.success(this.translate.instant(opts.success));
      },
      error: err => {
        this.setBusy(pollId, false);
        opts.rollback?.();
        const info = apiErrorInfo(err);
        console.warn('Voto non aggiornato:', info.status, info.code);
        this.toast.error(this.translate.instant(apiErrorKey(err)));
        // Chiuso o cambiato nel frattempo: si rilegge lo stato vero.
        if (info.status === 409 || info.status === 404) this.load(tripId);
      }
    });
  }

  private setBusy(pollId: string, busy: boolean): void {
    this._busy.update(set => {
      const next = new Set(set);
      if (busy) next.add(pollId); else next.delete(pollId);
      return next;
    });
  }
}
