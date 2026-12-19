import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ModalComponent } from '../modal/modal.component';
import { ListRowComponent } from '../list-row/list-row.component';

/**
 * Foglio «Nuovo viaggio» (#193), aperto dal «+» della barra: le tre strade per partire.
 * Le tre strade sono attive: «Crea da zero», «Proponilo al gruppo» (#202, `/trips/propose`) e
 * «Unisciti con un codice» (#207, `/join`).
 */
@Component({
  selector: 'app-new-trip-sheet',
  imports: [RouterLink, ModalComponent, ListRowComponent],
  templateUrl: './new-trip-sheet.component.html',
  styleUrl: './new-trip-sheet.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NewTripSheetComponent {
  readonly isOpen = input(false);
  readonly close = output<void>();
}
