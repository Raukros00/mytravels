import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** Fondo della riga: `card` (bianca con filo), `soft` (lino, opzioni nel foglio dal basso), `dashed` (da decidere). */
export type ListRowSurface = 'card' | 'soft' | 'dashed';
/** Fondo del disco con l'icona a sinistra. */
export type ListRowIconTone = 'tint' | 'action' | 'crema' | 'food' | 'neutral' | 'dashed';

/**
 * Riga di lista Mercato (#190) su un elemento nativo: `<a app-list-row>`, `<button app-list-row>`,
 * `<div app-list-row>` o `<li app-list-row>`. Contenitore a raggio 24, altezza minima 64.
 *
 * Contenuto: `icon` (disco da 44) oppure lo slot `[rowStart]` (avatar, cifra dei giorni…), poi `title` e `meta`
 * (o contenuto libero), infine lo slot `[rowEnd]` (es. «Vota», un importo) o la freccia con `chevron`.
 */
@Component({
  selector: 'a[app-list-row], button[app-list-row], div[app-list-row], li[app-list-row]',
  templateUrl: './list-row.component.html',
  styleUrl: './list-row.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'mlr',
    '[class.mlr--soft]': "surface() === 'soft'",
    '[class.mlr--dashed]': "surface() === 'dashed'",
  },
})
export class ListRowComponent {
  readonly title = input('');
  readonly meta = input('');
  readonly icon = input('');
  readonly iconTone = input<ListRowIconTone>('tint');
  readonly surface = input<ListRowSurface>('card');
  /** Freccia a destra: per le righe che portano a un'altra schermata. */
  readonly chevron = input(false);
}
