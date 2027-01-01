import { Injectable, effect, inject, signal } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { ApiService } from '../../../../core/services/api.service';
import { AuthService } from '../../../../core/services/auth.service';
import { ToastService } from '../../../../core/services/toast.service';
import { GroupFoodStats, TripCrew, TripRules, TripRulesChange } from '../models/trip-team.model';
import { apiErrorKey } from '../trip-api-errors.utils';

/**
 * Gruppo del viaggio (#234): ruoli (#237 `GET …/crew`), regole (`GET/PUT …/rules`) e conteggi del gruppo
 * (#236 `GET /groups/{g}/food-stats`). Le regole si cambiano in modo ottimistico con ripristino e toast d'errore.
 */
@Injectable({ providedIn: 'root' })
export class TripTeamStore {
  private readonly api = inject(ApiService);
  private readonly toast = inject(ToastService);
  private readonly translate = inject(TranslateService);
  private readonly auth = inject(AuthService);

  private readonly _tripId = signal<string | null>(null);
  private readonly _crew = signal<TripCrew | null>(null);
  private readonly _rules = signal<TripRules | null>(null);
  private readonly _stats = signal<GroupFoodStats | null>(null);
  private readonly _saving = signal(false);

  readonly crew = this._crew.asReadonly();
  readonly rules = this._rules.asReadonly();
  readonly stats = this._stats.asReadonly();
  readonly saving = this._saving.asReadonly();

  constructor() {
    effect(() => {
      if (!this.auth.currentUser()) this.reset();
    });
  }

  /** Ruoli, regole e conteggi del gruppo del viaggio. */
  load(tripId: string, groupId: string | null): void {
    this.select(tripId);
    this.api.get<TripCrew>(`${this.base(tripId)}/crew`).subscribe({
      next: crew => { if (this._tripId() === tripId) this._crew.set(crew); },
      error: err => console.warn('Ruoli del viaggio non disponibili:', err?.status)
    });
    this.loadRules(tripId);
    if (groupId) {
      this.api.get<GroupFoodStats>(`/api/v1/groups/${encodeURIComponent(groupId)}/food-stats`).subscribe({
        next: stats => { if (this._tripId() === tripId) this._stats.set(stats); },
        error: err => console.warn('Conteggi del gruppo non disponibili:', err?.status)
      });
    }
  }

  /** Solo le regole (es. «Dividi le spese in parti uguali» per la modale delle spese). */
  loadRules(tripId: string): void {
    this.select(tripId);
    this.api.get<TripRules>(`${this.base(tripId)}/rules`).subscribe({
      next: rules => { if (this._tripId() === tripId) this._rules.set(rules); },
      error: err => console.warn('Regole del viaggio non disponibili:', err?.status)
    });
  }

  /** Cambia una regola: subito in locale, poi la risposta del server; in caso d'errore si torna indietro. */
  updateRules(tripId: string, change: TripRulesChange): void {
    const before = this._rules();
    if (!before || !before.canEdit || this._saving()) return;
    this._rules.set({ ...before, ...change });
    this._saving.set(true);
    this.api.put<TripRules>(`${this.base(tripId)}/rules`, change).subscribe({
      next: saved => {
        this._saving.set(false);
        if (this._tripId() === tripId) this._rules.set(saved);
        this.toast.success(this.translate.instant('trip.crew.rules.saved'));
      },
      error: err => {
        this._saving.set(false);
        if (this._tripId() === tripId) this._rules.set(before);
        console.warn('Regole non salvate:', err?.status);
        this.toast.error(this.translate.instant(apiErrorKey(err)));
      }
    });
  }

  reset(): void {
    this._tripId.set(null);
    this._crew.set(null);
    this._rules.set(null);
    this._stats.set(null);
    this._saving.set(false);
  }

  private select(tripId: string): void {
    if (this._tripId() === tripId) return;
    this._tripId.set(tripId);
    this._crew.set(null);
    this._rules.set(null);
    this._stats.set(null);
  }

  private base(tripId: string): string {
    return `/api/v1/trips/${encodeURIComponent(tripId)}`;
  }
}
