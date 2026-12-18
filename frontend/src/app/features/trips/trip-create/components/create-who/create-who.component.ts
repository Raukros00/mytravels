import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Group } from '../../../../../core/models/group.model';
import { AvatarGroupComponent } from '../../../../../shared/components/avatar-group/avatar-group.component';
import { ButtonComponent } from '../../../../../shared/components/button/button.component';
import { ListRowComponent } from '../../../../../shared/components/list-row/list-row.component';

/**
 * Passo 3 «Chi viene?»: il gruppo del viaggio tra i propri gruppi (selezione con spunta).
 * Presentazionale: la scelta la tiene la pagina.
 */
@Component({
  selector: 'app-create-who',
  imports: [RouterLink, AvatarGroupComponent, ButtonComponent, ListRowComponent],
  templateUrl: './create-who.component.html',
  styleUrl: './create-who.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CreateWhoComponent {
  readonly groups = input.required<readonly Group[]>();
  readonly groupId = input<string | null>(null);
  readonly groupChange = output<string | null>();

  protected readonly rows = computed(() => this.groups().map(g => ({
    group: g,
    names: g.members.map(m => m.name.split(' ')[0]).join(', '),
    selected: g.id === this.groupId(),
  })));

  protected toggle(id: string): void {
    this.groupChange.emit(id === this.groupId() ? null : id);
  }
}
