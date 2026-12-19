import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { TripExpense } from '../../../../../core/models/trip.model';
import { TagComponent, TagKind } from '../../../../../shared/components/tag/tag.component';

/** Riga di «Tutte le spese», con i testi già scritti. */
export interface ExpenseItem {
  expense: TripExpense;
  title: string;
  icon: string;
  tag: TagKind;
  category: string;
  /** «sab 14 nov · pagato da te». */
  meta: string;
  amount: string;
  /** «tu devi € 30», «ti spettano € 60»… */
  impact: string;
  impactKind: 'owe' | 'receive' | 'self' | 'none';
  settlement: boolean;
}

/**
 * «Tutte le spese» (#233) in stile Mercato: categoria, data, chi ha pagato, importo e cosa significa per te;
 * modifica ed elimina. Su desktop righe a colonne. Presentazionale.
 */
@Component({
  selector: 'app-trip-expense-list',
  imports: [TranslatePipe, TagComponent],
  template: `
    <ul class="tel">
      @for (e of items(); track e.expense.id) {
        <li class="tel__row" [class.tel__row--settlement]="e.settlement" data-cy="expense-row">
          <span class="tel__disc" [class.tel__disc--food]="e.tag === 'food'" aria-hidden="true">
            <span class="material-symbols-outlined">{{ e.icon }}</span>
          </span>
          <span class="tel__main">
            <span class="tel__title" data-cy="expense-title">{{ e.title }}</span>
            <span class="tel__line">
              @if (!e.settlement) { <app-tag [kind]="e.tag">{{ e.category }}</app-tag> }
              <span class="tel__meta">{{ e.meta }}</span>
            </span>
          </span>
          <span class="tel__side">
            <span class="tel__amount" data-cy="expense-amount">{{ e.amount }}</span>
            @if (e.impact) {
              <span class="tel__impact" [class.tel__impact--owe]="e.impactKind === 'owe'" [class.tel__impact--receive]="e.impactKind === 'receive'">{{ e.impact }}</span>
            }
          </span>
          <span class="tel__actions">
            @if (!e.settlement) {
              <button type="button" class="tel__icon" (click)="edit.emit(e.expense)" [attr.aria-label]="'trip.expenses.edit' | translate" [title]="'trip.expenses.edit' | translate">
                <span class="material-symbols-outlined" aria-hidden="true">edit</span>
              </button>
            }
            <button type="button" class="tel__icon tel__icon--danger" (click)="remove.emit(e.expense)" [attr.aria-label]="'trip.expenses.delete' | translate" [title]="'trip.expenses.delete' | translate">
              <span class="material-symbols-outlined" aria-hidden="true">delete</span>
            </button>
          </span>
        </li>
      }
    </ul>
  `,
  styles: `
    :host { display: block; }
    .tel { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: var(--space-2); }
    .tel__row {
      display: grid; grid-template-columns: 44px minmax(0, 1fr) auto; grid-template-areas: "disc main side" "disc main actions";
      align-items: center; column-gap: var(--space-3); row-gap: 2px; min-height: 64px; padding: 10px 14px;
      border-radius: var(--radius-contenitore); background: var(--card); box-shadow: var(--shadow-0); font-family: var(--font-sans);
    }
    .tel__row--settlement { background: var(--lino-100); box-shadow: none; }
    .tel__disc { grid-area: disc; width: 44px; height: 44px; border-radius: var(--radius-icona); background: var(--cat-spese); display: flex; align-items: center; justify-content: center; color: var(--ink); }
    .tel__disc--food { background: var(--cat-food); }
    .tel__disc .material-symbols-outlined { font-size: 22px; }
    .tel__main { grid-area: main; min-width: 0; display: flex; flex-direction: column; gap: 4px; }
    .tel__title { font: 600 15px/1.3 var(--font-sans); color: var(--ink); overflow-wrap: anywhere; }
    .tel__line { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; }
    .tel__meta { font: var(--type-didascalia); color: var(--ink-muted); }
    .tel__side { grid-area: side; display: flex; flex-direction: column; align-items: flex-end; gap: 2px; }
    .tel__amount { font: 800 18px var(--font-display); letter-spacing: -0.03em; color: var(--ink); white-space: nowrap; }
    .tel__impact { font: var(--type-micro); color: var(--ink-muted); white-space: nowrap; }
    .tel__impact--owe { color: var(--danger-ink); }
    .tel__impact--receive { color: var(--confirm); }
    .tel__actions { grid-area: actions; display: flex; justify-content: flex-end; gap: 2px; }
    .tel__icon {
      width: 44px; height: 36px; border: none; border-radius: var(--radius-controllo); background: none; color: var(--ink-muted);
      display: inline-flex; align-items: center; justify-content: center; cursor: pointer;
    }
    .tel__icon .material-symbols-outlined { font-size: 20px; }
    .tel__icon:focus-visible { outline: var(--ring-focus) solid var(--focus); }
    .tel__icon--danger:hover { color: var(--danger); }
    @media (min-width: 900px) {
      .tel__row { grid-template-columns: 44px minmax(0, 1fr) auto auto; grid-template-areas: "disc main side actions"; }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TripExpenseListComponent {
  readonly items = input<readonly ExpenseItem[]>([]);
  readonly edit = output<TripExpense>();
  readonly remove = output<TripExpense>();
}
