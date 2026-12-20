import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiService } from '../../../../core/services/api.service';
import { CreateMealPollRequest, PollRemindResponse, TripPoll, TripPollList } from '../models/trip-poll.model';

/** API dei voti del viaggio (#235). Solo le chiamate: stato, errori e toast li gestisce `TripPollsStore`. */
@Injectable({ providedIn: 'root' })
export class TripPollsApi {
  private readonly api = inject(ApiService);

  list(tripId: string): Observable<TripPollList> {
    return this.api.get<TripPollList>(this.base(tripId), { status: 'all' });
  }

  create(tripId: string, request: CreateMealPollRequest): Observable<TripPoll> {
    return this.api.post<TripPoll>(this.base(tripId), request);
  }

  vote(tripId: string, pollId: string, optionId: string): Observable<TripPoll> {
    return this.api.put<TripPoll>(`${this.poll(tripId, pollId)}/vote`, { optionId });
  }

  unvote(tripId: string, pollId: string): Observable<TripPoll> {
    return this.api.delete<TripPoll>(`${this.poll(tripId, pollId)}/vote`);
  }

  addPlace(tripId: string, pollId: string, placeId: string): Observable<TripPoll> {
    return this.api.post<TripPoll>(`${this.poll(tripId, pollId)}/options`, { placeId });
  }

  removeOption(tripId: string, pollId: string, optionId: string): Observable<TripPoll> {
    return this.api.delete<TripPoll>(`${this.poll(tripId, pollId)}/options/${encodeURIComponent(optionId)}`);
  }

  close(tripId: string, pollId: string): Observable<TripPoll> {
    return this.api.post<TripPoll>(`${this.poll(tripId, pollId)}/close`, {});
  }

  choose(tripId: string, pollId: string, optionId: string): Observable<TripPoll> {
    return this.api.post<TripPoll>(`${this.poll(tripId, pollId)}/choose`, { optionId });
  }

  remind(tripId: string, pollId: string): Observable<PollRemindResponse> {
    return this.api.post<PollRemindResponse>(`${this.poll(tripId, pollId)}/remind`, {});
  }

  private base(tripId: string): string {
    return `/api/v1/trips/${encodeURIComponent(tripId)}/polls`;
  }

  private poll(tripId: string, pollId: string): string {
    return `${this.base(tripId)}/${encodeURIComponent(pollId)}`;
  }
}
