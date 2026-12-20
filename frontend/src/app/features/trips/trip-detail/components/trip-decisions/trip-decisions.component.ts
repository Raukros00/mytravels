import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { ChipComponent } from '../../../../../shared/components/chip/chip.component';

/** Una decisione aperta, con i testi già scritti. */
export interface DecisionItem {
  pollId: string;
  kind: 'meal' | 'poll';
  title: string;
  /** «3 proposte · si chiude alle 18», «2 voti su 4 · Hai votato», «Pareggio: scegli tu». */
  meta: string;
  waitingForMe: boolean;
  /** `link`: si vota nella sezione Food; `vote`: risposte qui (sondaggio); `choose`: pareggio da risolvere qui. */
  mode: 'link' | 'vote' | 'choose';
  options: { id: string; name: string; mine: boolean }[];
}

/**
 * «Decisioni aperte» del gruppo del viaggio (#234, voti #235): i voti che aspettano te in cima. I voti del pasto
 * portano al Food; i sondaggi si votano qui con le risposte a pillola (di nuovo sulla tua per ritirare il voto).
 * Presentazionale.
 */
@Component({
  selector: 'app-trip-decisions',
  imports: [NgTemplateOutlet, RouterLink, TranslatePipe, ChipComponent],
  template: `
    @if (items().length) {
      <ul class="tdc">
        @for (d of items(); track d.pollId) {
          <li class="tdc__item" data-cy="decision">
            @if (d.mode === 'link') {
              <a class="tdc__row tdc__row--link" [routerLink]="foodLink()">
                <ng-container [ngTemplateOutlet]="head" />
                <span class="material-symbols-outlined tdc__chevron" aria-hidden="true">chevron_right</span>
              </a>
            } @else {
              <div class="tdc__row">
                <ng-container [ngTemplateOutlet]="head" />
              </div>
              <div class="tdc__options" role="group" [attr.aria-label]="d.title">
                @for (o of d.options; track o.id) {
                  <button app-chip size="s" [selected]="o.mine" [disabled]="busy()(d.pollId)"
                    (click)="d.mode === 'choose' ? choose.emit({ pollId: d.pollId, optionId: o.id }) : vote.emit({ pollId: d.pollId, optionId: o.mine ? null : o.id })">
                    {{ d.mode === 'choose' ? ('trip.crew.decisions.choose' | translate: { name: o.name }) : o.name }}
                  </button>
                }
              </div>
            }
            <ng-template #head>
              <span class="tdc__disc" [class.tdc__disc--now]="d.waitingForMe" aria-hidden="true">
                <span class="material-symbols-outlined">{{ d.kind === 'meal' ? 'restaurant' : 'how_to_vote' }}</span>
              </span>
              <span class="tdc__text">
                <span class="tdc__title">{{ d.title }}</span>
                <span class="tdc__meta">{{ d.meta }}</span>
              </span>
            </ng-template>
          </li>
        }
      </ul>
    } @else {
      <p class="tdc__empty" data-cy="decisions-empty">{{ 'trip.crew.decisions.empty' | translate }}</p>
    }
  `,
  styles: `
    :host { display: block; }
    .tdc { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: var(--space-2); }
    .tdc__item { border-radius: var(--radius-contenitore); background: var(--card); box-shadow: var(--shadow-0); font-family: var(--font-sans); }
    .tdc__row { display: flex; align-items: center; gap: var(--space-3); min-height: 64px; padding: 10px 14px; border-radius: var(--radius-contenitore); color: var(--ink); text-decoration: none; }
    .tdc__row--link:hover { color: var(--ink); background: var(--lino-50); }
    .tdc__row--link:focus-visible { outline: var(--ring-focus) solid var(--focus); outline-offset: 2px; }
    .tdc__disc { width: 44px; height: 44px; flex-shrink: 0; border-radius: var(--radius-icona); background: var(--tint); display: flex; align-items: center; justify-content: center; }
    .tdc__disc--now { background: var(--accent); color: var(--on-accent); }
    .tdc__text { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px; }
    .tdc__title { font: 600 15px/1.3 var(--font-sans); overflow-wrap: anywhere; }
    .tdc__meta { font: var(--type-didascalia); color: var(--ink-muted); }
    .tdc__chevron { color: var(--ink-muted); }
    .tdc__options { display: flex; flex-wrap: wrap; gap: var(--space-2); padding: 0 14px 14px 70px; }
    @media (max-width: 480px) { .tdc__options { padding-left: 14px; } }
    .tdc__empty { margin: 0; padding: var(--space-4); border-radius: var(--radius-contenitore); background: var(--crema); font: var(--type-testo-m); color: var(--ink-body); }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TripDecisionsComponent {
  readonly items = input<readonly DecisionItem[]>([]);
  readonly foodLink = input<readonly unknown[]>([]);
  readonly busy = input<(pollId: string) => boolean>(() => false);
  readonly vote = output<{ pollId: string; optionId: string | null }>();
  readonly choose = output<{ pollId: string; optionId: string }>();
}
