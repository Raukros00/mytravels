import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/**
 * Tipo di etichetta Mercato:
 * - categorie, ognuna con la sua forma fissa (il colore non è mai l'unico segnale):
 *   `food` cerchio, `activity` rombo, `transport` triangolo, `stay` quadrato, `expense` esagono;
 * - `now`: zafferano, per ciò che succede adesso (tappa in corso, voto aperto);
 * - `countdown`: paprika pieno («Si parte tra 3 giorni»);
 * - `neutral`: lino, senza forma.
 */
export type TagKind = 'food' | 'activity' | 'transport' | 'stay' | 'expense' | 'now' | 'countdown' | 'neutral';

const SHAPED: ReadonlySet<TagKind> = new Set<TagKind>(['food', 'activity', 'transport', 'stay', 'expense']);

/** Etichetta (#190): `<app-tag kind="food">{{ 'food.title' | translate }}</app-tag>`. Altezza 30 (m) o 36 (l). */
@Component({
  selector: 'app-tag',
  template: `
    @if (hasShape()) {
      <span class="mt__shape mt__shape--{{ kind() }}" aria-hidden="true"></span>
    }
    <ng-content />
  `,
  styleUrl: './tag.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'mt',
    '[class]': "'mt--' + kind()",
    '[class.mt--l]': "size() === 'l'",
  },
})
export class TagComponent {
  readonly kind = input<TagKind>('neutral');
  readonly size = input<'m' | 'l'>('m');

  protected readonly hasShape = computed(() => SHAPED.has(this.kind()));
}
