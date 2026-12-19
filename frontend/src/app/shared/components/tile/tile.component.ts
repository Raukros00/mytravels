import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** Fondo della tessera: bianca, tinta basilico o piena paprika (al massimo una piena per gruppo). */
export type TileTone = 'card' | 'tint' | 'filled';
/** Colore del cerchio incastrato nell'angolo. */
export type TileBadgeTone = 'action' | 'accent' | 'secondary';

/**
 * Tessera ad angolo Mercato (#190): un numero in display e una riga che lo spiega, con un cerchio
 * incastrato nell'angolo in alto a destra. Su `<div app-tile>`, `<a app-tile>` o `<button app-tile>`.
 * Con `value` vuoto il corpo prende il contenuto proiettato (es. nome di un viaggio passato).
 */
@Component({
  selector: 'div[app-tile], a[app-tile], button[app-tile], li[app-tile]',
  template: `
    <span class="mti__body">
      @if (value()) {
        <span class="mti__value">{{ value() }}</span>
      }
      @if (text()) {
        <span class="mti__text">{{ text() }}</span>
      }
      <ng-content />
    </span>
    @if (badgeIcon()) {
      <span class="mti__badge mti__badge--{{ badgeTone() }}" aria-hidden="true">
        <span class="material-symbols-outlined">{{ badgeIcon() }}</span>
      </span>
    }
  `,
  styleUrl: './tile.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'mti',
    '[class.mti--tint]': "tone() === 'tint'",
    '[class.mti--filled]': "tone() === 'filled'",
    '[class.mti--badge]': '!!badgeIcon()',
  },
})
export class TileComponent {
  /** Il numero protagonista (es. «€ 86», «3»), già formattato. */
  readonly value = input('');
  readonly text = input('');
  readonly tone = input<TileTone>('card');
  /** Icona Material Symbols del cerchio nell'angolo; vuota = niente cerchio. */
  readonly badgeIcon = input('');
  readonly badgeTone = input<TileBadgeTone>('action');
}
