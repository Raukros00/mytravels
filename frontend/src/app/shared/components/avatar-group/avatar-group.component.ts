import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { AvatarUser, UserAvatarComponent } from '../user-avatar/user-avatar.component';
import { avatarTone, splitAvatars } from '../../utils/ui.utils';

/**
 * Gruppo di avatar Mercato (#190): cerchi sovrapposti con anello del colore di fondo, toni alternati
 * (paprika, basilico, tinta), «+N» per chi non ci sta e, se `inviteLabel` è valorizzata, il posto libero
 * tratteggiato che emette `invite`.
 * L'anello prende `--avatar-ring` (default `--bg`): su un fondo diverso, ad es. l'hero, impostarla sul contenitore.
 */
@Component({
  selector: 'app-avatar-group',
  imports: [UserAvatarComponent],
  templateUrl: './avatar-group.component.html',
  styleUrl: './avatar-group.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AvatarGroupComponent {
  readonly users = input.required<readonly AvatarUser[]>();
  /** Numero massimo di cerchi (incluso il «+N», escluso il posto per invitare). */
  readonly max = input(4);
  readonly size = input(44);
  /** Testo accessibile del gruppo (es. «Partecipanti: Elena, Marco e altri 2»); di default i nomi. */
  readonly label = input('');
  /** Testo accessibile del «+N», già tradotto (es. «altre 2 persone»). */
  readonly moreLabel = input('');
  /** Se valorizzata mostra il posto libero «+» con questa etichetta accessibile. */
  readonly inviteLabel = input('');
  readonly invite = output<void>();

  protected readonly split = computed(() => splitAvatars(this.users(), this.max()));
  protected readonly items = computed(() =>
    this.split().visible.map((user, i) => ({ user, tone: avatarTone(i) })));
  protected readonly groupLabel = computed(() =>
    this.label() || this.users().map(u => u.name).filter(Boolean).join(', '));
  protected readonly overlap = computed(() => Math.round(this.size() * -0.23));
  protected readonly smallFont = computed(() => Math.round(this.size() * 0.3));
}
