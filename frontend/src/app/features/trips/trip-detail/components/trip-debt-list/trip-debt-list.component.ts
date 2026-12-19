import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { AvatarUser, UserAvatarComponent } from '../../../../../shared/components/user-avatar/user-avatar.component';
import { ButtonComponent } from '../../../../../shared/components/button/button.component';
import { Transfer } from '../trip-expenses-tab/trip-expenses.utils';

/** Riga di «Chi deve a chi», con i testi già scritti. */
export interface DebtItem {
  key: string;
  kind: 'owed-me' | 'i-owe' | 'others' | 'even';
  /** «Marco ti deve € 18», «Devi € 18 a Giulia», «Luca è in pari». */
  text: string;
  /** «Tram e pastéis», «Nessun conto aperto». */
  meta: string;
  user: AvatarUser | null;
  /** «Ricorda» (#237): disponibile, già fatto da poco, non previsto. */
  remind: 'can' | 'done' | 'none';
  debtorName: string;
  transfer: Transfer | null;
}

/**
 * «Chi deve a chi» (#233) in stile Mercato: per persona, motivo, **Ricorda** per chi deve a te, «Segna come pagato»
 * per pareggiare i conti, «è in pari». Presentazionale.
 */
@Component({
  selector: 'app-trip-debt-list',
  imports: [TranslatePipe, UserAvatarComponent, ButtonComponent],
  template: `
    <ul class="tdl">
      @for (d of items(); track d.key) {
        <li class="tdl__row" data-cy="debt-row">
          @if (d.user) {
            <app-user-avatar variant="mercato" [user]="d.user" [size]="44" [tone]="d.kind === 'owed-me' ? 'filled' : 'secondary'" />
          } @else {
            <span class="tdl__disc" aria-hidden="true"><span class="material-symbols-outlined">check</span></span>
          }
          <span class="tdl__text">
            <span class="tdl__title">{{ d.text }}</span>
            @if (d.meta) { <span class="tdl__meta">{{ d.meta }}</span> }
          </span>
          <span class="tdl__actions">
            @switch (d.remind) {
              @case ('can') {
                <button app-button variant="text" size="s" type="button" [disabled]="busy().has(d.transfer?.from ?? '')"
                  (click)="remind.emit(d)" [attr.aria-label]="('trip.expenses.remind' | translate) + ': ' + d.debtorName">
                  {{ 'trip.expenses.remind' | translate }}
                </button>
              }
              @case ('done') {
                <span class="tdl__done">
                  <span class="material-symbols-outlined" aria-hidden="true">notifications_active</span>{{ 'trip.expenses.reminded_short' | translate }}
                </span>
              }
            }
            @if (d.transfer) {
              <button app-button variant="text" size="s" type="button" (click)="settle.emit(d.transfer)"
                [attr.aria-label]="('trip.expenses.settle' | translate) + ': ' + d.text">
                {{ 'trip.expenses.settle' | translate }}
              </button>
            }
          </span>
        </li>
      }
    </ul>
  `,
  styles: `
    :host { display: block; }
    .tdl { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: var(--space-2); }
    .tdl__row {
      display: flex; align-items: center; flex-wrap: wrap; gap: var(--space-3); min-height: 64px; padding: 10px 14px;
      border-radius: var(--radius-contenitore); background: var(--card); box-shadow: var(--shadow-0); font-family: var(--font-sans);
    }
    .tdl__disc { width: 44px; height: 44px; flex-shrink: 0; border-radius: var(--radius-icona); background: var(--tint); display: flex; align-items: center; justify-content: center; color: var(--ink); }
    .tdl__text { flex: 1 1 160px; min-width: 0; display: flex; flex-direction: column; gap: 3px; }
    .tdl__title { font: 600 15px/1.3 var(--font-sans); color: var(--ink); overflow-wrap: anywhere; }
    .tdl__meta { font: var(--type-didascalia); color: var(--ink-muted); overflow-wrap: anywhere; }
    .tdl__actions { display: flex; align-items: center; flex-wrap: wrap; gap: 4px; margin-left: auto; }
    .tdl__done { display: inline-flex; align-items: center; gap: 4px; font: var(--type-didascalia); color: var(--ink-muted); padding: 0 8px; }
    .tdl__done .material-symbols-outlined { font-size: 16px; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TripDebtListComponent {
  readonly items = input<readonly DebtItem[]>([]);
  /** Debitori con un promemoria in corso. */
  readonly busy = input<ReadonlySet<string>>(new Set());
  readonly remind = output<DebtItem>();
  readonly settle = output<Transfer>();
}
