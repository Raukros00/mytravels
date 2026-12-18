import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/**
 * Tono del bottone con sola icona:
 * - `surface`: cerchio bianco con filo (indietro, chiudi, mappa);
 * - `action` / `confirm` / `accent` / `danger`: azioni rapide piene (il rosso solo per «Elimina»);
 * - `fab`: il «+» flottante paprika con anello del colore di fondo.
 */
export type IconButtonTone = 'surface' | 'action' | 'confirm' | 'accent' | 'danger' | 'fab';

/**
 * Bottone tondo con sola icona (#190): `<button app-icon-button label="Chiudi" icon="close">`.
 * `label` è obbligatoria e diventa l'`aria-label`. L'icona è un nome Material Symbols, oppure
 * si proietta un contenuto proprio lasciando `icon` vuoto.
 * Dimensioni: 44 (m), 56 (l); il `fab` è sempre 64.
 */
@Component({
  selector: 'button[app-icon-button], a[app-icon-button]',
  template: `
    @if (icon()) {
      <span class="material-symbols-outlined mib__icon" aria-hidden="true">{{ icon() }}</span>
    }
    <ng-content />
  `,
  styleUrl: './icon-button.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'mib',
    '[attr.aria-label]': 'label()',
    '[attr.title]': 'showTitle() ? label() : null',
    '[class.mib--surface]': "tone() === 'surface'",
    '[class.mib--action]': "tone() === 'action'",
    '[class.mib--confirm]': "tone() === 'confirm'",
    '[class.mib--accent]': "tone() === 'accent'",
    '[class.mib--danger]': "tone() === 'danger'",
    '[class.mib--fab]': "tone() === 'fab'",
    '[class.mib--l]': "size() === 'l'",
    '[class.mib--flat]': 'flat()',
  },
})
export class IconButtonComponent {
  readonly label = input.required<string>();
  readonly icon = input('');
  readonly tone = input<IconButtonTone>('surface');
  readonly size = input<'m' | 'l'>('m');
  /** Senza filo né ombra (es. chiudi su fondo lino dentro il foglio dal basso). */
  readonly flat = input(false);
  /** Mostra l'etichetta come tooltip nativo (utile su desktop). */
  readonly showTitle = input(false);
}
