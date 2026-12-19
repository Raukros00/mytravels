import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiService } from './api.service';
import { TripCodeJoinResult, TripCodePreview, TripJoinCode } from '../models/trip-code.model';

/**
 * Codici di viaggio (#206, #207): anteprima e richiesta di ingresso per chi ha il codice,
 * lettura per i membri, generazione e revoca per gli admin del gruppo del viaggio.
 */
@Injectable({ providedIn: 'root' })
export class TripCodeService {
  private readonly api = inject(ApiService);

  /** Link da condividere: aprendolo dal telefono si arriva all'anteprima senza digitare il codice. */
  link(code: string): string {
    return `${window.location.origin}/join/${encodeURIComponent(code)}`;
  }

  preview(code: string): Observable<TripCodePreview> {
    return this.api.get<TripCodePreview>(`/api/v1/trip-codes/${encodeURIComponent(code)}`);
  }

  join(code: string): Observable<TripCodeJoinResult> {
    return this.api.post<TripCodeJoinResult>(`/api/v1/trip-codes/${encodeURIComponent(code)}/join`, {});
  }

  current(tripId: string): Observable<TripJoinCode> {
    return this.api.get<TripJoinCode>(`/api/v1/trips/${tripId}/join-code`);
  }

  /** Genera o rigenera il codice: il vecchio smette subito di funzionare. */
  regenerate(tripId: string): Observable<TripJoinCode> {
    return this.api.post<TripJoinCode>(`/api/v1/trips/${tripId}/join-code`, {});
  }

  revoke(tripId: string): Observable<void> {
    return this.api.delete<void>(`/api/v1/trips/${tripId}/join-code`);
  }
}
