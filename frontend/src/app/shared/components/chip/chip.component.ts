import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/**
 * Filtro / chip selezionabile Mercato (#190) sul bottone nativo:
 * `<button app-chip [selected]="filter() === 'lunch'" (click)="filter.set('lunch')">Pranzi</button>`.
 * Lo stato va in `aria-pressed`; il selezionato è basilico chiaro con filo basilico
 * (il paprika resta all'azione principale). Altezze 40 (m, filtri) e 36 (s, scelte nei flussi).
 */
@Component({
  selector: 'button[app-chip]',
  template: `
    @if (icon()) {
      <span class="material-symbols-outlined mc__icon" aria-hidden="true">{{ icon() }}</span>
    }
    <ng-content />
  `,
  styleUrl: './chip.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'mc',
    type: 'button',
    '[attr.aria-pressed]': 'selected()',
    '[class.mc--s]': "size() === 's'",
  },
})
export class ChipComponent {
  readonly selected = input(false);
  readonly size = input<'m' | 's'>('m');
  /** Icona Material Symbols opzionale prima del testo. */
  readonly icon = input('');
}
