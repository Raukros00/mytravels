import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** Stili del bottone Mercato. Il primario è l'azione principale: uno per schermata. */
export type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'confirm' | 'accent' | 'text';
export type ButtonSize = 'm' | 's';

/**
 * Bottone Mercato (#190) sull'elemento nativo: `<button app-button>` o `<a app-button>`.
 * Icona ed etichetta arrivano per proiezione: `<button app-button><span class="material-symbols-outlined" aria-hidden="true">add</span>Crea viaggio</button>`.
 * Altezze 52 (m) e 44 (s); `danger` colora il testo di rosso (solo per «Elimina»).
 */
@Component({
  selector: 'button[app-button], a[app-button]',
  template: '<ng-content />',
  styleUrl: './button.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'mb',
    '[class.mb--primary]': "variant() === 'primary'",
    '[class.mb--secondary]': "variant() === 'secondary'",
    '[class.mb--outline]': "variant() === 'outline'",
    '[class.mb--confirm]': "variant() === 'confirm'",
    '[class.mb--accent]': "variant() === 'accent'",
    '[class.mb--text]': "variant() === 'text'",
    '[class.mb--s]': "size() === 's'",
    '[class.mb--block]': 'block()',
    '[class.mb--danger]': 'danger()',
  },
})
export class ButtonComponent {
  readonly variant = input<ButtonVariant>('primary');
  readonly size = input<ButtonSize>('m');
  /** Larghezza piena (piè di pagina dei flussi, dialoghi). */
  readonly block = input(false);
  readonly danger = input(false);
}
