import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/** Forma dello scheletro: segue le quattro regole dei raggi. */
export type SkeletonShape = 'block' | 'line' | 'circle' | 'surface';

/**
 * Scheletro di caricamento Mercato (#190): un blocco lino che pulsa piano (fermo con «riduci movimento»).
 * È decorativo (`aria-hidden`): il contenitore che lo raccoglie porta `role="status"` e un'etichetta
 * («Caricamento dei viaggi»).
 */
@Component({
  selector: 'app-skeleton',
  template: '',
  styles: [`
    :host {
      display: block;
      flex-shrink: 0;
      max-width: 100%;
      background: var(--lino-100);
      border-radius: var(--radius-contenitore);
      animation: msk-pulse 1.4s ease-in-out infinite;
    }
    :host(.msk--line) { border-radius: var(--radius-controllo); }
    :host(.msk--circle) { border-radius: var(--radius-icona); }
    :host(.msk--surface) { border-radius: var(--radius-superficie); }
    @keyframes msk-pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.55; } }
    @media (prefers-reduced-motion: reduce) { :host { animation: none; } }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    'aria-hidden': 'true',
    '[class]': "'msk msk--' + shape()",
    '[style.width]': 'cssWidth()',
    '[style.height]': 'cssHeight()',
  },
})
export class SkeletonComponent {
  readonly shape = input<SkeletonShape>('block');
  /** Larghezza: numero in px o valore CSS (default 100%; per `circle` uguale all'altezza). */
  readonly width = input<number | string | null>(null);
  /** Altezza: numero in px o valore CSS (default 64; 18 per `line`). */
  readonly height = input<number | string | null>(null);

  protected readonly cssHeight = computed(() => {
    const h = this.height();
    return h != null ? toCss(h) : this.shape() === 'line' ? '18px' : '64px';
  });
  protected readonly cssWidth = computed(() => {
    const w = this.width();
    if (w != null) return toCss(w);
    return this.shape() === 'circle' ? this.cssHeight() : '100%';
  });
}

function toCss(v: number | string): string {
  return typeof v === 'number' ? `${v}px` : v;
}
