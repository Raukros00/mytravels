import { Injectable, effect, inject, signal } from '@angular/core';
import { Observable } from 'rxjs';
import { TranslateService } from '@ngx-translate/core';
import { ApiService } from '../../../../core/services/api.service';
import { AuthService } from '../../../../core/services/auth.service';
import { ToastService } from '../../../../core/services/toast.service';
import { PlaceStatus, TripPlacesStatus } from '../models/place-status.model';
import { apiErrorKey } from '../trip-api-errors.utils';

/**
 * «Prenotato» e «provato» dei posti del Food (#236). Lo stato di partenza arriva con il viaggio (campi dei posti);
 * qui restano le risposte più recenti degli endpoint, che prevalgono. Modifiche ottimistiche con ripristino.
 */
@Injectable({ providedIn: 'root' })
export class TripFoodStore {
  private readonly api = inject(ApiService);
  private readonly toast = inject(ToastService);
  private readonly translate = inject(TranslateService);
  private readonly auth = inject(AuthService);

  private readonly _tripId = signal<string | null>(null);
  private readonly _statuses = signal<ReadonlyMap<string, PlaceStatus>>(new Map());
  private readonly _busy = signal<ReadonlySet<string>>(new Set());

  readonly statuses = this._statuses.asReadonly();
  readonly busy = this._busy.asReadonly();

  constructor() {
    effect(() => {
      if (!this.auth.currentUser()) this.reset();
    });
  }

  /** Stato aggiornato di tutti i posti del viaggio (il viaggio in cache può essere vecchio). */
  load(tripId: string): void {
    if (this._tripId() !== tripId) {
      this._tripId.set(tripId);
      this._statuses.set(new Map());
    }
    this.api.get<TripPlacesStatus>(`${this.base(tripId)}/status`).subscribe({
      next: res => {
        if (this._tripId() !== tripId) return;
        this._statuses.set(new Map((res.places ?? []).map(p => [p.placeId, p])));
      },
      error: err => console.warn('Stato dei posti non disponibile:', err?.status)
    });
  }

  reset(): void {
    this._tripId.set(null);
    this._statuses.set(new Map());
    this._busy.set(new Set());
  }

  /** Prenotato per `people` persone (1–99); `current` è lo stato mostrato ora, per l'aggiornamento immediato. */
  book(tripId: string, current: PlaceStatus, people: number): void {
    this.change(tripId, current, { ...current, booked: true, bookedFor: people },
      this.api.put<PlaceStatus>(`${this.base(tripId)}/${encodeURIComponent(current.placeId)}/booking`, { people }),
      'trip.food.status.booked_ok');
  }

  unbook(tripId: string, current: PlaceStatus): void {
    this.change(tripId, current, { ...current, booked: false, bookedFor: null },
      this.api.delete<PlaceStatus>(`${this.base(tripId)}/${encodeURIComponent(current.placeId)}/booking`),
      'trip.food.status.unbooked_ok');
  }

  setTried(tripId: string, current: PlaceStatus, tried: boolean): void {
    const url = `${this.base(tripId)}/${encodeURIComponent(current.placeId)}/tried`;
    this.change(tripId, current,
      { ...current, tried: tried || current.visited, triedManually: tried },
      tried ? this.api.put<PlaceStatus>(url, {}) : this.api.delete<PlaceStatus>(url),
      tried ? 'trip.food.status.tried_ok' : 'trip.food.status.untried_ok');
  }

  private change(tripId: string, before: PlaceStatus, optimistic: PlaceStatus, request: Observable<PlaceStatus>, success: string): void {
    const id = before.placeId;
    if (this._busy().has(id)) return;
    this._tripId.set(tripId);
    const previous = this._statuses().get(id);
    this.put(optimistic);
    this.setBusy(id, true);
    request.subscribe({
      next: saved => {
        this.setBusy(id, false);
        this.put(saved);
        this.toast.success(this.translate.instant(success));
      },
      error: err => {
        this.setBusy(id, false);
        this._statuses.update(map => {
          const next = new Map(map);
          if (previous) next.set(id, previous); else next.delete(id);
          return next;
        });
        console.warn('Stato del posto non salvato:', err?.status);
        this.toast.error(this.translate.instant(apiErrorKey(err)));
      }
    });
  }

  private put(status: PlaceStatus): void {
    this._statuses.update(map => new Map(map).set(status.placeId, status));
  }

  private setBusy(id: string, busy: boolean): void {
    this._busy.update(set => {
      const next = new Set(set);
      if (busy) next.add(id); else next.delete(id);
      return next;
    });
  }

  private base(tripId: string): string {
    return `/api/v1/trips/${encodeURIComponent(tripId)}/places-to-eat`;
  }
}
