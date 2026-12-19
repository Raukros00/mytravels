import { Injectable, effect, inject, signal } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { ApiService } from '../../../../core/services/api.service';
import { AuthService } from '../../../../core/services/auth.service';
import { ToastService } from '../../../../core/services/toast.service';
import { RemindAllResult, TripBalances, TripDebt } from '../models/trip-team.model';
import { apiErrorKey } from '../trip-api-errors.utils';

/**
 * Saldi del viaggio dal server e promemoria di pagamento (#237): «Ricorda» e «Chiedi i soldi». Gli importi mostrati
 * li calcola l'app con lo stesso algoritmo (funzionano anche offline e subito dopo una spesa); dal server arrivano
 * chi si può ricordare e quando.
 */
@Injectable({ providedIn: 'root' })
export class TripPaymentsStore {
  private readonly api = inject(ApiService);
  private readonly toast = inject(ToastService);
  private readonly translate = inject(TranslateService);
  private readonly auth = inject(AuthService);

  private readonly _tripId = signal<string | null>(null);
  private readonly _balances = signal<TripBalances | null>(null);
  private readonly _busy = signal<ReadonlySet<string>>(new Set());

  readonly balances = this._balances.asReadonly();
  readonly busy = this._busy.asReadonly();

  constructor() {
    effect(() => {
      if (!this.auth.currentUser()) this.reset();
    });
  }

  load(tripId: string): void {
    if (this._tripId() !== tripId) {
      this._tripId.set(tripId);
      this._balances.set(null);
    }
    this.api.get<TripBalances>(this.base(tripId)).subscribe({
      next: res => {
        if (this._tripId() === tripId) this._balances.set(res);
      },
      error: err => console.warn('Saldi del viaggio non disponibili:', err?.status)
    });
  }

  reset(): void {
    this._tripId.set(null);
    this._balances.set(null);
    this._busy.set(new Set());
  }

  /** Debito del server da `from` a `to` (per sapere se si può ricordare). */
  debt(from: string, to: string): TripDebt | null {
    return this._balances()?.debts.find(d => d.from === from && d.to === to) ?? null;
  }

  /** «Ricorda»: push al debitore (una volta ogni 24 ore). */
  remind(tripId: string, debtorId: string, name: string): void {
    if (this._busy().has(debtorId)) return;
    this.setBusy(debtorId, true);
    this.api.post<{ debtorId: string; amount: number; sentAt: string }>(`${this.base(tripId)}/remind`, { debtorId }).subscribe({
      next: res => {
        this.setBusy(debtorId, false);
        this.markReminded([res.debtorId], res.sentAt);
        this.toast.success(this.translate.instant('trip.expenses.reminded', { name }));
      },
      error: err => {
        this.setBusy(debtorId, false);
        console.warn('Promemoria di pagamento non inviato:', err?.status);
        this.toast.error(this.translate.instant(apiErrorKey(err)));
        this.load(tripId);
      }
    });
  }

  /** «Chiedi i soldi»: promemoria a tutti quelli che devono qualcosa all'utente (salta chi è stato avvisato da poco). */
  remindAll(tripId: string): void {
    if (this._busy().has('*')) return;
    this.setBusy('*', true);
    this.api.post<RemindAllResult>(`${this.base(tripId)}/remind-all`, {}).subscribe({
      next: res => {
        this.setBusy('*', false);
        const sentAt = res.sent[0]?.sentAt ?? new Date().toISOString();
        this.markReminded(res.sent.map(s => s.debtorId), sentAt);
        const sent = res.sent.length;
        if (sent) {
          this.toast.success(this.translate.instant(sent === 1 ? 'trip.expenses.asked_one' : 'trip.expenses.asked_other', { count: sent }));
        } else {
          this.toast.info(this.translate.instant('trip.expenses.asked_none'));
        }
      },
      error: err => {
        this.setBusy('*', false);
        console.warn('Richiesta dei soldi non inviata:', err?.status);
        this.toast.error(this.translate.instant(apiErrorKey(err)));
        this.load(tripId);
      }
    });
  }

  private markReminded(debtorIds: string[], sentAt: string): void {
    const ids = new Set(debtorIds);
    this._balances.update(b => b && {
      ...b,
      debts: b.debts.map(d => ids.has(d.from) ? { ...d, canRemind: false, lastReminderAt: sentAt, retryAfterSeconds: 24 * 3600 } : d)
    });
  }

  private setBusy(id: string, busy: boolean): void {
    this._busy.update(set => {
      const next = new Set(set);
      if (busy) next.add(id); else next.delete(id);
      return next;
    });
  }

  private base(tripId: string): string {
    return `/api/v1/trips/${encodeURIComponent(tripId)}/balances`;
  }
}
