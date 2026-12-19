import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { AuthService } from '../../../../core/services/auth.service';
import { ToastService } from '../../../../core/services/toast.service';
import { TripPoll } from '../../../../core/models/trip-poll.model';
import { TripPollService } from './trip-poll.service';
import { applyMyVote, isWaitingForMe } from '../trip-poll.utils';

/**
 * Voti del viaggio (#235) per le sezioni Oggi e Itinerario: elenco per viaggio, voto e ritiro ottimistici con
 * rollback. Senza rete o con il servizio non disponibile le sezioni restano senza voti (avviso in console).
 */
@Injectable({ providedIn: 'root' })
export class TripPollsStore {
  private readonly api = inject(TripPollService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  private readonly translate = inject(TranslateService);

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
