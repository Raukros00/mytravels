import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { ModalComponent } from '../../../../../shared/components/modal/modal.component';
import { ListRowComponent } from '../../../../../shared/components/list-row/list-row.component';

/**
 * Menu della testata del viaggio (#227): su telefono porta a Gruppo e Piano (#238), che non stanno nella barra in
 * basso; su desktop (dove sono schede) restano le azioni sul viaggio: modifica e condividi il link.
 */
@Component({
  selector: 'app-trip-menu-sheet',
  imports: [RouterLink, TranslatePipe, ModalComponent, ListRowComponent],
  template: `
    <app-modal variant="sheet" [title]="'trip.menu.title' | translate" [isOpen]="isOpen()" [hasFooter]="false"
      [closeLabel]="'trip.add.close' | translate" (close)="close.emit()">
      <ul class="tms">
        <li class="tms__section">
          <a app-list-row surface="soft" icon="group" iconTone="tint" [chevron]="true"
            [title]="'trip.sections.gruppo' | translate" [meta]="'trip.menu.group_meta' | translate"
            [routerLink]="groupLink()" (click)="close.emit()"></a>
        </li>
        <li class="tms__section">
          <a app-list-row surface="soft" icon="checklist" iconTone="crema" [chevron]="true"
            [title]="'trip.sections.piano' | translate" [meta]="'trip.menu.plan_meta' | translate"
            [routerLink]="planLink()" (click)="close.emit()"></a>
        </li>
        <li>
          <button app-list-row type="button" surface="soft" icon="edit" iconTone="neutral"
            [title]="'trip.menu.edit' | translate" (click)="edit.emit()"></button>
        </li>
        <li>
          <button app-list-row type="button" surface="soft" icon="share" iconTone="neutral"
            [title]="'trip.menu.share' | translate" (click)="share.emit()"></button>
        </li>
      </ul>
    </app-modal>
  `,
  styles: `
    .tms { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: var(--space-2); }
    @media (min-width: 768px) { .tms__section { display: none; } }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TripMenuSheetComponent {
  readonly isOpen = input(false);
  readonly groupLink = input.required<readonly unknown[]>();
  readonly planLink = input.required<readonly unknown[]>();
  readonly close = output<void>();
  readonly edit = output<void>();
  readonly share = output<void>();
}
