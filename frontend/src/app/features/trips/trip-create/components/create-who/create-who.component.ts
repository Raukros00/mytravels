import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { Group } from '../../../../../core/models/group.model';
import { PublicUser } from '../../../../../core/models/invite.model';
import { AvatarGroupComponent } from '../../../../../shared/components/avatar-group/avatar-group.component';
import { ListRowComponent } from '../../../../../shared/components/list-row/list-row.component';
import { UserAvatarComponent } from '../../../../../shared/components/user-avatar/user-avatar.component';
import { UserSearchComponent } from '../../../../../shared/components/user-search/user-search.component';

/**
 * Passo 3 «Chi viene?» (#197): un gruppo tra i propri (selezione con spunta) e/o altre persone già iscritte, cercate
 * per nome o email; il link per entrare nel gruppo scelto da copiare. Niente inviti via email a chi non ha un account:
 * oggi l'app non li gestisce. Presentazionale: le scelte le tiene la pagina.
 */
@Component({
  selector: 'app-create-who',
  imports: [AvatarGroupComponent, ListRowComponent, UserAvatarComponent, UserSearchComponent],
  templateUrl: './create-who.component.html',
  styleUrl: './create-who.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CreateWhoComponent {
  readonly groups = input.required<readonly Group[]>();
  readonly groupId = input<string | null>(null);
  readonly people = input<readonly PublicUser[]>([]);
  /** Utente collegato: non si invita da solo. */
  readonly meId = input<string | null>(null);
  readonly groupChange = output<string | null>();
  readonly personAdded = output<PublicUser>();
  readonly personRemoved = output<string>();
  /** «Copia» il link per entrare nel gruppo scelto. */
  readonly copyLink = output<void>();

  protected readonly rows = computed(() => this.groups().map(g => ({
    group: g,
    names: g.members.map(m => m.name.split(' ')[0]).join(', '),
    selected: g.id === this.groupId(),
  })));
  protected readonly selectedGroup = computed(() => this.groups().find(g => g.id === this.groupId()) ?? null);
  /** Non si propongono sé stessi né chi è già nel gruppo scelto. */
  protected readonly excludeIds = computed(() => [
    ...(this.meId() ? [this.meId() as string] : []),
    ...(this.selectedGroup()?.members.map(m => m.id) ?? []),
  ]);
  protected readonly peopleIds = computed(() => this.people().map(p => p.id));

  protected toggle(id: string): void {
    this.groupChange.emit(id === this.groupId() ? null : id);
  }
}
