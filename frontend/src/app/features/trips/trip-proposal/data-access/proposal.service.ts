import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { CreateProposalRequest, ProposalView } from '../../../../core/models/proposal.model';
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
}
