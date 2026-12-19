import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ModalComponent } from '../../../../../shared/components/modal/modal.component';
import { ListRowComponent } from '../../../../../shared/components/list-row/list-row.component';

/** Cosa si aggiunge dal «+» del viaggio. */
export type TripAddKind = 'expense' | 'stop' | 'place';

/**
 * Foglio «+» del viaggio (#227), dalla barra in basso o da «Aggiungi» su desktop: spesa, tappa e posto da mangiare
 * aprono le modali esistenti. La «proposta» da votare arriverà con i voti sui posti (#235).
 */
@Component({
  selector: 'app-trip-add-sheet',
  imports: [TranslatePipe, ModalComponent, ListRowComponent],
  template: `
    <app-modal variant="sheet" [title]="'trip.add.title' | translate" [isOpen]="isOpen()" [hasFooter]="false"
      [closeLabel]="'trip.add.close' | translate" (close)="close.emit()">
      <ul class="tas">
        <li>
          <button app-list-row type="button" surface="soft" icon="payments" iconTone="action" [chevron]="true"
            [title]="'trip.add.expense' | translate" [meta]="'trip.add.expense_meta' | translate"
            (click)="picked.emit('expense')"></button>
        </li>
        <li>
          <button app-list-row type="button" surface="soft" icon="add_location_alt" iconTone="tint" [chevron]="true"
            [title]="'trip.add.stop' | translate" [meta]="'trip.add.stop_meta' | translate"
            (click)="picked.emit('stop')"></button>
        </li>
        <li>
          <button app-list-row type="button" surface="soft" icon="restaurant" iconTone="food" [chevron]="true"
            [title]="'trip.add.place' | translate" [meta]="'trip.add.place_meta' | translate"
            (click)="picked.emit('place')"></button>
        </li>
      </ul>
    </app-modal>
  `,
  styles: `.tas { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: var(--space-2); }`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TripAddSheetComponent {
  readonly isOpen = input(false);
  readonly close = output<void>();
  readonly picked = output<TripAddKind>();
}
