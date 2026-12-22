import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { TripRules, TripRulesChange } from '../../models/trip-team.model';

type SwitchRule = 'splitEqually' | 'autoCloseVotes' | 'notifyOnProposals';

/**
 * «Regole del viaggio» (#234, backend #237): tre interruttori. Chi può cambiarle lo dice il server (`canEdit`:
 * organizzatore e admin del gruppo); gli altri le vedono disattivate con la spiegazione. Presentazionale.
 */
@Component({
  selector: 'app-trip-rules',
  imports: [TranslatePipe],
  template: `
    <ul class="trl">
      @for (r of switches; track r) {
        <li class="trl__row">
          <span class="trl__text">
            <span class="trl__title" [id]="'trl-' + r">{{ 'trip.crew.rules.' + r | translate }}</span>
            <span class="trl__meta">{{ 'trip.crew.rules.' + r + '_meta' | translate: { hours: rules().autoCloseHours } }}</span>
          </span>
          <button type="button" class="trl__switch" role="switch" [attr.aria-checked]="rules()[r]" [attr.aria-labelledby]="'trl-' + r"
            [disabled]="!rules().canEdit || saving()" (click)="change.emit(toggle(r))" [attr.data-cy]="'rule-' + r"></button>
        </li>
      }
    </ul>
    @if (!rules().canEdit) {
      <p class="trl__hint" data-cy="rules-readonly">{{ 'trip.crew.rules.readonly' | translate }}</p>
    }
  `,
  styles: `
    :host { display: block; }
    .trl { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: var(--space-2); font-family: var(--font-sans); }
    .trl__row { display: flex; align-items: center; gap: var(--space-3); min-height: 64px; padding: 10px 14px; border-radius: var(--radius-contenitore); background: var(--card); box-shadow: var(--shadow-0); }
    .trl__text { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px; }
    .trl__title { font: 600 15px/1.3 var(--font-sans); color: var(--ink); }
    .trl__meta { font: var(--type-didascalia); color: var(--ink-muted); }
    .trl__switch {
      position: relative; flex-shrink: 0; width: 52px; height: 32px; padding: 4px; border: none; border-radius: var(--radius-controllo);
      background: var(--lino-500); display: inline-flex; justify-content: flex-start; cursor: pointer;
      transition: background-color var(--motion-stato) var(--ease-uscita);
    }
    /* Area di tocco ≥44 */
    .trl__switch::before { content: ""; position: absolute; inset: -6px -2px; }
    .trl__switch::after { content: ""; width: 24px; height: 24px; border-radius: var(--radius-icona); background: var(--card); }
    .trl__switch[aria-checked="true"] { background: var(--confirm); justify-content: flex-end; }
    .trl__switch:disabled { opacity: 0.55; cursor: not-allowed; }
    .trl__switch:focus-visible { outline: var(--ring-focus) solid var(--focus); outline-offset: 3px; }
    .trl__hint { margin: var(--space-2) 0 0; font: var(--type-didascalia); color: var(--ink-muted); }
    @media (prefers-reduced-motion: reduce) { .trl__switch { transition: none; } }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TripRulesComponent {
  readonly rules = input.required<TripRules>();
  readonly saving = input(false);
  readonly change = output<TripRulesChange>();

  protected readonly switches: readonly SwitchRule[] = ['splitEqually', 'autoCloseVotes', 'notifyOnProposals'];

  protected toggle(rule: SwitchRule): TripRulesChange {
    return { [rule]: !this.rules()[rule] };
  }
}
