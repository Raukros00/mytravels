import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiService } from '../../../../core/services/api.service';
import { TripPoll, TripPollList } from '../../../../core/models/trip-poll.model';

/** API dei voti del viaggio (#235). Solo le chiamate: stato, rollback e toast sono in `TripPollsStore`. */
@Injectable({ providedIn: 'root' })
export class TripPollService {
  private readonly api = inject(ApiService);

  /** I voti del viaggio (`open`, `closed` o `all`) e quanti aspettano il voto dell'utente. */
  list(tripId: string, status: 'open' | 'closed' | 'all' = 'all'): Observable<TripPollList> {
    return this.api.get<TripPollList>(this.url(tripId), { status });
  }

  /** Vota o cambia voto (uno a testa). */
  vote(tripId: string, pollId: string, optionId: string): Observable<TripPoll> {
    return this.api.put<TripPoll>(`${this.url(tripId)}/${encodeURIComponent(pollId)}/vote`, { optionId });
  }

  /** Ritira il voto (idempotente). */
  withdraw(tripId: string, pollId: string): Observable<TripPoll> {
    return this.api.delete<TripPoll>(`${this.url(tripId)}/${encodeURIComponent(pollId)}/vote`);
  }

  private url(tripId: string): string {
    return `/api/v1/trips/${encodeURIComponent(tripId)}/polls`;
  }
}
