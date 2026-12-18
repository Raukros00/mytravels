import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { stepSegments } from '../../utils/ui.utils';

/**
 * Progresso a passi Mercato (#190) dei flussi guidati (es. crea viaggio): un segmento per passo,
 * paprika fino al passo corrente. Il testo visibile («Passo 2 di 4») lo mette la pagina;
 * qui `valueText` lo ripete per i lettori di schermo.
 */
@Component({
  selector: 'app-step-progress',
  template: `
    @for (on of segments(); track $index) {
      <span class="msp__seg" [class.msp__seg--on]="on"></span>
    }
  `,
  styles: [`
    :host { display: flex; gap: 6px; }
    .msp__seg { flex: 1; height: 6px; border-radius: var(--radius-controllo); background: var(--lino-200); transition: background-color var(--motion-stato) var(--ease-uscita); }
    .msp__seg--on { background: var(--action); }
    @media (prefers-reduced-motion: reduce) { .msp__seg { transition: none; } }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    role: 'progressbar',
    'aria-valuemin': '1',
    '[attr.aria-valuemax]': 'total()',
    '[attr.aria-valuenow]': 'current()',
    '[attr.aria-valuetext]': 'valueText() || null',
    '[attr.aria-label]': 'label() || null',
  },
})
export class StepProgressComponent {
  /** Passo corrente, da 1. */
  readonly current = input.required<number>();
  readonly total = input.required<number>();
  /** Es. «Passo 2 di 4», già tradotto. */
  readonly valueText = input('');
  /** Nome del flusso (es. «Nuovo viaggio»). */
  readonly label = input('');

  protected readonly segments = computed(() => stepSegments(this.current(), this.total()));
}
