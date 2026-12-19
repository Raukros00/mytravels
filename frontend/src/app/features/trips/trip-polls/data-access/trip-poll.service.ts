import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiService } from '../../../../core/services/api.service';
import { CreateMealPollRequest, PollRemindResponse, TripPoll, TripPollList } from '../../../../core/models/trip-poll.model';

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

  /** Nuovo voto del pasto (#232 «Proponi al gruppo»). */
  create(tripId: string, request: CreateMealPollRequest): Observable<TripPoll> {
    return this.api.post<TripPoll>(this.url(tripId), request);
  }

  /** Propone un posto in un voto del pasto aperto. */
  addPlace(tripId: string, pollId: string, placeId: string): Observable<TripPoll> {
    return this.api.post<TripPoll>(`${this.url(tripId)}/${encodeURIComponent(pollId)}/options`, { placeId });
  }

  /** Toglie una proposta (chi l'ha fatta o chi ha creato il voto). */
  removeOption(tripId: string, pollId: string, optionId: string): Observable<TripPoll> {
    return this.api.delete<TripPoll>(`${this.url(tripId)}/${encodeURIComponent(pollId)}/options/${encodeURIComponent(optionId)}`);
  }

  /** Chiude subito il voto (chi l'ha creato). */
  close(tripId: string, pollId: string): Observable<TripPoll> {
    return this.api.post<TripPoll>(`${this.url(tripId)}/${encodeURIComponent(pollId)}/close`, {});
  }

  /** Pareggio: sceglie l'opzione vincente. */
  choose(tripId: string, pollId: string, optionId: string): Observable<TripPoll> {
    return this.api.post<TripPoll>(`${this.url(tripId)}/${encodeURIComponent(pollId)}/choose`, { optionId });
  }

  /** «Ricordaglielo»: push a chi non ha ancora votato (una volta l'ora). */
  remind(tripId: string, pollId: string): Observable<PollRemindResponse> {
    return this.api.post<PollRemindResponse>(`${this.url(tripId)}/${encodeURIComponent(pollId)}/remind`, {});
  }

  private url(tripId: string): string {
    return `/api/v1/trips/${encodeURIComponent(tripId)}/polls`;
  }
}
