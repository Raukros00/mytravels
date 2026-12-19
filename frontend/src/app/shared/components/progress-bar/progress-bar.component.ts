import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { clampPercent } from '../../utils/ui.utils';

/** Colore del valore: paprika (azione), basilico (conferma, es. spese saldate), zafferano-700 (voti). */
export type ProgressBarTone = 'action' | 'confirm' | 'accent';

/**
 * Avanzamento a barra Mercato (#190): traccia lino, valore pieno. `label` (già tradotta, es.
 * «Spese saldate») è obbligatoria perché la barra da sola non dice cosa misura.
 */
@Component({
  selector: 'app-progress-bar',
  template: `<span class="mpb__value mpb__value--{{ tone() }}" [style.width.%]="percent()"></span>`,
  styles: [`
    :host { display: block; height: 10px; border-radius: var(--radius-controllo); background: var(--lino-100); overflow: hidden; }
    .mpb__value { display: block; height: 100%; border-radius: var(--radius-controllo); transition: width var(--motion-pannello) var(--ease-uscita); }
    .mpb__value--action { background: var(--action); }
    .mpb__value--confirm { background: var(--confirm); }
    .mpb__value--accent { background: var(--accent-strong); }
    @media (prefers-reduced-motion: reduce) { .mpb__value { transition: none; } }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    role: 'progressbar',
    'aria-valuemin': '0',
    'aria-valuemax': '100',
    '[attr.aria-valuenow]': 'percent()',
    '[attr.aria-label]': 'label()',
  },
})
export class ProgressBarComponent {
  /** Percentuale 0–100 (i valori fuori intervallo vengono riportati nei limiti). */
  readonly value = input.required<number>();
  readonly label = input.required<string>();
  readonly tone = input<ProgressBarTone>('action');

  protected readonly percent = computed(() => Math.round(clampPercent(this.value())));
}
