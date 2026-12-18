import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { CreateProposalRequest, ProposalView, RemindResponse } from '../../../../core/models/proposal.model';
import { ApiService } from '../../../../core/services/api.service';

/**
 * API delle proposte con voto per opzione (#201). Solo le chiamate: errori, toast e stato li gestiscono le pagine
 * (ognuna sa cosa ripristinare e cosa dire all'utente).
 */
@Injectable({ providedIn: 'root' })
export class ProposalService {
  private readonly api = inject(ApiService);

  /** Nuova proposta nel gruppo: 201 con la votazione appena aperta. */
  create(groupId: string, request: CreateProposalRequest): Observable<ProposalView> {
    return this.api.post<ProposalView>(`/api/v1/groups/${encodeURIComponent(groupId)}/proposals`, request);
  }

  /** La votazione (il server la chiude se la scadenza è passata). */
  get(tripId: string): Observable<ProposalView> {
    return this.api.get<ProposalView>(this.url(tripId));
  }

  /** Vota o cambia voto: una meta, delle date o entrambe (al massimo una per tipo). */
  vote(tripId: string, optionIds: string[]): Observable<ProposalView> {
    return this.api.put<ProposalView>(`${this.url(tripId)}/vote`, { optionIds });
  }

  /** «Ricordaglielo»: push a chi non ha ancora votato (al massimo una volta l'ora per proposta). */
  remind(tripId: string): Observable<RemindResponse> {
    return this.api.post<RemindResponse>(`${this.url(tripId)}/remind`, {});
  }

  /** Chiude subito la votazione (chi l'ha creata): vince la più votata, con un pareggio si sceglie. */
  close(tripId: string): Observable<ProposalView> {
    return this.api.post<ProposalView>(`${this.url(tripId)}/close`, {});
  }

  /** Riapre una votazione chiusa o decisa con una nuova scadenza (ISO-8601 con fuso); i voti restano. */
  reopen(tripId: string, deadline: string): Observable<ProposalView> {
    return this.api.post<ProposalView>(`${this.url(tripId)}/reopen`, { deadline });
  }

  /** Risolve il pareggio: per ogni tipo a pari merito una delle opzioni in testa. */
  choose(tripId: string, choice: { destinationOptionId?: string | null; datesOptionId?: string | null }): Observable<ProposalView> {
    return this.api.post<ProposalView>(`${this.url(tripId)}/choose`, choice);
  }

  /** «Crea il viaggio»: la meta e le date vincenti diventano quelle del viaggio. */
  confirm(tripId: string): Observable<ProposalView> {
    return this.api.post<ProposalView>(`${this.url(tripId)}/confirm`, {});
  }

  private url(tripId: string): string {
    return `/api/v1/trips/${encodeURIComponent(tripId)}/proposal`;
  }
}
