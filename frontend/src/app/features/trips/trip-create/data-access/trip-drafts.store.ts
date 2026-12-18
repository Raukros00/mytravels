import { Injectable, inject, linkedSignal } from '@angular/core';
import { AuthService } from '../../../../core/services/auth.service';
import { StorageService } from '../../../../core/services/storage.service';
import { parseDrafts, upsertDraft } from '../trip-create.utils';
import { TripDraft } from '../trip-wizard.model';

/**
 * Bozze dei viaggi lasciati a metà (#199). Scelta prudente in attesa di una decisione sul backend: restano **solo su
 * questo dispositivo**, separate per utente (nessuna bozza visibile ad altri) e si cancellano al logout insieme agli
 * altri dati della sessione. Nessuna cancellazione automatica delle bozze vecchie.
 */
@Injectable({ providedIn: 'root' })
export class TripDraftsStore {
  private readonly storage = inject(StorageService);
  private readonly auth = inject(AuthService);

  /** Bozze dell'utente collegato, la più recente in cima; si ricaricano quando cambia l'utente. */
  private readonly _drafts = linkedSignal<string | null, TripDraft[]>({
    source: () => this.auth.currentUser()?.id ?? null,
    computation: id => (id ? parseDrafts(this.storage.getTripDrafts(id)) : []),
  });
  readonly drafts = this._drafts.asReadonly();

  get(id: string): TripDraft | null {
    return this._drafts().find(d => d.id === id) ?? null;
  }

  /** Salva (o aggiorna) una bozza. Falso se non è stato possibile scriverla sul dispositivo. */
  save(draft: TripDraft): boolean {
    const id = this.auth.currentUser()?.id;
    if (!id) return false;
    const next = upsertDraft(this._drafts(), draft);
    if (!this.storage.setTripDrafts(id, next)) return false;
    this._drafts.set(next);
    return true;
  }

  remove(draftId: string): void {
    const id = this.auth.currentUser()?.id;
    if (!id) return;
    const before = this._drafts();
    const next = before.filter(d => d.id !== draftId);
    if (next.length === before.length) return;
    this._drafts.set(next);
    this.storage.setTripDrafts(id, next);
  }
}
