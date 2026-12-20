import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { AvatarUser } from '../../../../../shared/components/user-avatar/user-avatar.component';
import { AvatarGroupComponent } from '../../../../../shared/components/avatar-group/avatar-group.component';
import { IconButtonComponent } from '../../../../../shared/components/icon-button/icon-button.component';
import { ButtonComponent } from '../../../../../shared/components/button/button.component';

/**
 * Testata del viaggio Mercato (#227): torna ai viaggi, nome del viaggio, riga «Giorno X di N · data», avatar del
 * gruppo (porta alla sezione Gruppo), «Aggiungi» (desktop), «Apri la mappa» e il menu con Gruppo, Piano e le
 * azioni sul viaggio. Le schede delle sezioni (desktop) arrivano dallo slot `[tripTabs]`.
 */
@Component({
  selector: 'app-trip-header',
  imports: [RouterLink, TranslatePipe, AvatarGroupComponent, IconButtonComponent, ButtonComponent],
  templateUrl: './trip-header.component.html',
  styleUrl: './trip-header.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TripHeaderComponent {
  readonly title = input.required<string>();
  /** Riga sotto il nome, già tradotta (es. «Giorno 3 di 5 · sabato 14 novembre»). */
  readonly meta = input('');
  readonly members = input<readonly AvatarUser[]>([]);
  /** Rotta della sezione Gruppo, aperta dagli avatar. */
  readonly groupLink = input<readonly unknown[] | null>(null);
  /** Menu della testata aperto (per `aria-expanded`). */
  readonly menuOpen = input(false);
  readonly openMap = output<void>();
  readonly openMenu = output<void>();
  readonly add = output<void>();

  protected readonly memberNames = computed(() => this.members().map(m => m.name).filter(Boolean).join(', '));
}
