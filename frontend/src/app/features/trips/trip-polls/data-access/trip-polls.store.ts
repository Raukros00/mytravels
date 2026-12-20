import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { Observable } from 'rxjs';
import { TranslateService } from '@ngx-translate/core';
import { AuthService } from '../../../../core/services/auth.service';
import { ToastService } from '../../../../core/services/toast.service';
import { TripPoll } from '../../../../core/models/trip-poll.model';
import { TripService } from '../../../../core/services/trip.service';
import { TripPollService } from './trip-poll.service';
import { applyMyVote, isWaitingForMe, upsertPoll } from '../trip-poll.utils';
import { apiErrorInfo, apiErrorKey } from '../../trip-detail/trip-api-errors.utils';

/** Proposta di un posto per un pasto (#232): nuovo voto o posto aggiunto a quello aperto. */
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
 * Voti del viaggio (#235) per le sezioni Oggi, Itinerario, Food e Gruppo: elenco per viaggio, voto e ritiro
 * ottimistici con rollback; chiusura, scelta del pareggio, proposte e promemoria con toast dopo la risposta.
 * Senza rete o con il servizio non disponibile le sezioni restano senza voti (avviso in console).
 */
@Injectable({ providedIn: 'root' })
export class TripPollsStore {
  private readonly api = inject(TripPollService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  private readonly translate = inject(TranslateService);
  private readonly trips = inject(TripService);

  private readonly byTrip = signal<Readonly<Record<string, readonly TripPoll[]>>>({});
  /** Voti in corso di salvataggio (per disabilitare i bottoni). */
  private readonly saving = signal<ReadonlySet<string>>(new Set());

  /** Logout: niente voti di un altro utente. */
  private readonly resetOnLogout = effect(() => {
    if (!this.auth.currentUser()) this.byTrip.set({});
  });

  polls(tripId: string | null | undefined): readonly TripPoll[] {
    return tripId ? this.byTrip()[tripId] ?? [] : [];
  }

  /** Voti aperti del viaggio in cui l'utente non ha ancora votato. */
  waiting(tripId: string | null | undefined): TripPoll[] {
    return this.polls(tripId).filter(isWaitingForMe);
  }

  readonly isSaving = computed(() => {
    const set = this.saving();
    return (pollId: string) => set.has(pollId);
  });

  /** Ricarica i voti del viaggio (aperti e chiusi: le tappe «da decidere» comprendono i pareggi). */
  load(tripId: string): void {
    this.api.list(tripId, 'all').subscribe({
      next: list => this.setPolls(tripId, list.polls ?? []),
      error: err => console.warn('Voti del viaggio non disponibili:', err?.status)
    });
  }

  /** Vota (o cambia voto); `optionId` null ritira il voto. */
  vote(tripId: string, pollId: string, optionId: string | null): void {
    const before = this.polls(tripId);
    const poll = before.find(p => p.id === pollId);
    if (!poll || poll.status !== 'open' || this.saving().has(pollId)) return;
    this.replace(tripId, applyMyVote(poll, optionId, this.auth.currentUser()?.id));
    this.markSaving(pollId, true);
    const request = optionId ? this.api.vote(tripId, pollId, optionId) : this.api.withdraw(tripId, pollId);
    request.subscribe({
      next: saved => {
        this.markSaving(pollId, false);
        this.replace(tripId, saved);
        this.toast.success(this.translate.instant(optionId ? 'trip.polls.voted' : 'trip.polls.withdrawn'));
      },
      error: err => {
        this.markSaving(pollId, false);
        console.warn('Voto non salvato:', err?.status);
        this.setPolls(tripId, before);
        const closed = err?.error?.code === 'POLL_CLOSED';
        this.toast.error(this.translate.instant(closed ? 'trip.polls.closed_error' : 'trip.polls.vote_error'));
        if (closed) this.load(tripId);
      }
    });
  }

  /** Chiude subito il voto (chi l'ha creato o un admin). */
  close(tripId: string, pollId: string): void {
    this.run(tripId, pollId, this.api.close(tripId, pollId), 'trip.food.poll.closed_ok');
  }

  /** Pareggio: sceglie l'opzione vincente (il posto diventa la tappa). */
  choose(tripId: string, pollId: string, optionId: string): void {
    this.run(tripId, pollId, this.api.choose(tripId, pollId, optionId), 'trip.food.poll.chosen');
  }

  /** Toglie una proposta (chi l'ha fatta o chi ha creato il voto). */
  removeOption(tripId: string, pollId: string, optionId: string): void {
    this.run(tripId, pollId, this.api.removeOption(tripId, pollId, optionId), 'trip.food.poll.option_removed');
  }

  /** «Ricordaglielo»: push a chi non ha ancora votato (una volta l'ora). */
  remind(tripId: string, pollId: string): void {
    if (this.saving().has(pollId)) return;
    this.markSaving(pollId, true);
    this.api.remind(tripId, pollId).subscribe({
      next: res => {
        this.markSaving(pollId, false);
        this.setPolls(tripId, this.polls(tripId).map(p => p.id === pollId ? { ...p, lastReminderAt: res.lastReminderAt } : p));
        this.toast.success(this.translate.instant('trip.food.poll.reminded', { count: res.sent }));
      },
      error: err => {
        this.markSaving(pollId, false);
        console.warn('Promemoria del voto non inviato:', err?.status);
        this.toast.error(this.translate.instant(apiErrorKey(err)));
      }
    });
  }

  /**
   * Propone un posto per un pasto (#232): se c'è già un voto aperto per quel giorno e pasto lo aggiunge, altrimenti
   * apre il voto. Senza scadenza vale la chiusura automatica delle regole; se il server non può calcolarla risponde
   * `deadline` e chi chiama la chiede.
   */
  propose(tripId: string, req: ProposePlaceRequest): Promise<ProposeOutcome> {
    const open = this.polls(tripId).find(p => p.kind === 'meal' && p.status === 'open' && p.day === req.day && p.meal === req.meal);
    const request = open
      ? this.api.addPlace(tripId, open.id, req.placeId)
      : this.api.create(tripId, {
        kind: 'meal', day: req.day, meal: req.meal, startTime: req.startTime || null,
        deadline: req.deadline || null, options: [{ placeId: req.placeId }]
      });
    return new Promise(resolve => {
      request.subscribe({
        next: poll => {
          this.setPolls(tripId, upsertPoll(this.polls(tripId), poll));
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
          // Un voto aperto nel frattempo da un altro membro: si ricarica (riprovando ci si aggiunge).
          if (info.code === 'POLL_MEAL_ALREADY_OPEN') this.load(tripId);
          this.toast.error(this.translate.instant(apiErrorKey(err)));
          resolve('error');
        }
      });
    });
  }

  private run(tripId: string, pollId: string, request: Observable<TripPoll>, success: string): void {
    if (this.saving().has(pollId)) return;
    this.markSaving(pollId, true);
    request.subscribe({
      next: poll => {
        this.markSaving(pollId, false);
        this.replace(tripId, poll);
        // Voto deciso: il posto vincente è diventato una tappa, il viaggio va riletto.
        if (poll.status === 'decided') this.trips.ensureTripLoaded(tripId);
        this.toast.success(this.translate.instant(success));
      },
      error: err => {
        this.markSaving(pollId, false);
        const info = apiErrorInfo(err);
        console.warn('Voto non aggiornato:', info.status, info.code);
        this.toast.error(this.translate.instant(apiErrorKey(err)));
        // Chiuso o cambiato nel frattempo: si rilegge lo stato vero.
        if (info.status === 409 || info.status === 404) this.load(tripId);
      }
    });
  }

  private setPolls(tripId: string, polls: readonly TripPoll[]): void {
    this.byTrip.update(map => ({ ...map, [tripId]: polls }));
  }

  private replace(tripId: string, poll: TripPoll): void {
    this.setPolls(tripId, this.polls(tripId).map(p => (p.id === poll.id ? poll : p)));
  }

  private markSaving(pollId: string, on: boolean): void {
    this.saving.update(set => {
      const next = new Set(set);
      if (on) next.add(pollId);
      else next.delete(pollId);
      return next;
    });
  }
}
