import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { AvatarTone, initials } from '../../utils/ui.utils';

export interface AvatarUser {
  name?: string;
  color?: string;
  avatar?: string;
  profileImage?: string | null;
}

/**
 * Avatar dell'utente: foto profilo se c'è, altrimenti l'emoji scelta, altrimenti l'iniziale.
 *
 * `variant="mercato"` (#190) applica lo stile Mercato: cerchio con anello del colore di fondo
 * (personalizzabile con la variabile CSS `--avatar-ring`), iniziali (due lettere) su paprika,
 * basilico o tinta secondo `tone` invece del colore dell'utente. Senza `variant` resta identico a prima.
 */
@Component({
  selector: 'app-user-avatar',
  template: `
    @if (user()?.profileImage; as photo) {
      <img class="ua ua-photo" [class.ua--mercato]="mercato()" [src]="photo" [alt]="user()?.name || 'Foto profilo'"
        [style.width.px]="size()" [style.height.px]="size()">
    } @else if (mercato()) {
      <span class="ua ua--mercato ua--{{ tone() }}" aria-hidden="true"
        [style.width.px]="size()" [style.height.px]="size()" [style.font-size.px]="mercatoFontSize()">{{ mercatoText() }}</span>
    } @else {
      <span class="ua" aria-hidden="true"
        [style.width.px]="size()" [style.height.px]="size()" [style.font-size.px]="size() * 0.48"
        [style.background-color]="user()?.color || '#ab2f0a'">{{ fallback() }}</span>
    }
  `,
  styles: [`
    :host { display: inline-flex; }
    .ua {
      display: inline-flex; align-items: center; justify-content: center;
      border-radius: 9999px; color: #fff; font-weight: 700; line-height: 1;
      overflow: hidden; flex-shrink: 0;
    }
    .ua-photo { object-fit: cover; background: #eee; }
    .ua--mercato {
      box-sizing: border-box;
      border: 3px solid var(--avatar-ring, var(--bg));
      border-radius: var(--radius-icona);
      font-family: var(--font-sans);
      font-weight: 800;
      letter-spacing: 0;
    }
    .ua--filled { background: var(--action); color: var(--on-action); }
    .ua--secondary { background: var(--secondary); color: var(--on-secondary); }
    .ua--tint { background: var(--tint); color: var(--ink); }
    img.ua--mercato { background: var(--lino-100); }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class UserAvatarComponent {
  readonly user = input<AvatarUser | null | undefined>();
  readonly size = input(36);
  /** `classic` (default, schermate non migrate) o `mercato`. */
  readonly variant = input<'classic' | 'mercato'>('classic');
  /** Fondo dell'avatar Mercato. */
  readonly tone = input<AvatarTone>('secondary');

  protected readonly mercato = computed(() => this.variant() === 'mercato');

  protected readonly fallback = computed(() => {
    const u = this.user();
    return u?.avatar || u?.name?.charAt(0)?.toUpperCase() || 'U';
  });

  /** Mercato: l'emoji scelta dall'utente se c'è, altrimenti le iniziali. */
  protected readonly mercatoText = computed(() => {
    const u = this.user();
    return u?.avatar || initials(u?.name, 'U');
  });

  /** Due lettere stanno nel cerchio a ~30% del diametro (13px su 44), un'emoji a ~45%. */
  protected readonly mercatoFontSize = computed(() =>
    Math.round(this.size() * (this.user()?.avatar ? 0.45 : 0.3)));
}
