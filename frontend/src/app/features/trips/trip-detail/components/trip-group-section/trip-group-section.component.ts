import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { GroupMember } from '../../../../../core/models/group.model';
import { UserAvatarComponent } from '../../../../../shared/components/user-avatar/user-avatar.component';
import { ListRowComponent } from '../../../../../shared/components/list-row/list-row.component';
import { ButtonComponent } from '../../../../../shared/components/button/button.component';
import { TripJoinCodeComponent } from '../trip-join-code/trip-join-code.component';

/**
 * Sezione Gruppo del viaggio (#227): chi c'è (i membri del gruppo, con chi amministra), il codice per far entrare
 * altre persone (#207) e il collegamento alla pagina del gruppo. Ridisegnata da #234.
 */
@Component({
  selector: 'app-trip-group-section',
  imports: [RouterLink, TranslatePipe, UserAvatarComponent, ListRowComponent, ButtonComponent, TripJoinCodeComponent],
  template: `
    <section class="tgs" aria-labelledby="tgs-title" data-cy="trip-group">
      <div class="tgs__head">
        <h2 class="tgs__title" id="tgs-title">{{ 'trip.group.title' | translate }}</h2>
        <span class="tgs__meta">{{ 'trip.group.count' | translate: { count: members().length } }}</span>
      </div>
      <ul class="tgs__list">
        @for (m of members(); track m.id) {
          <li app-list-row [title]="m.name + (m.id === currentUserId() ? (' · ' + ('trip.group.you' | translate)) : '')"
            [meta]="(m.role === 'admin' ? 'trip.group.admin' : 'trip.group.member') | translate">
            <app-user-avatar rowStart variant="mercato" [user]="m" [size]="44" />
          </li>
        }
      </ul>
      @if (groupId()) {
        <a app-button variant="secondary" size="s" class="tgs__open" [routerLink]="['/groups', groupId()]">
          {{ 'trip.group.open' | translate: { name: groupName() } }}
        </a>
      }
    </section>

    <!-- #207: codice per far entrare altre persone (gli admin lo generano, i membri lo condividono) -->
    @defer (on idle) {
      <app-trip-join-code [tripId]="tripId()" [isAdmin]="isAdmin()" />
    } @placeholder {
      <div aria-hidden="true"></div>
    }
  `,
  styles: `
    :host { display: block; }
    .tgs { margin-bottom: var(--space-6); font-family: var(--font-sans); color: var(--ink); }
    .tgs__head { display: flex; align-items: baseline; justify-content: space-between; gap: var(--space-3); margin-bottom: var(--space-3); }
    .tgs__title { margin: 0; font: var(--type-titolo-2); letter-spacing: var(--tracking-titolo); }
    .tgs__meta { font: var(--type-didascalia); color: var(--ink-muted); }
    .tgs__list { list-style: none; margin: 0 0 var(--space-4); padding: 0; display: flex; flex-direction: column; gap: var(--space-2); }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TripGroupSectionComponent {
  readonly tripId = input.required<string>();
  readonly members = input<readonly GroupMember[]>([]);
  readonly groupId = input<string | null>(null);
  readonly groupName = input('');
  readonly currentUserId = input<string | undefined>(undefined);
  /** Admin del gruppo: genera e revoca il codice per unirsi (#207). */
  readonly isAdmin = input(false);
}
