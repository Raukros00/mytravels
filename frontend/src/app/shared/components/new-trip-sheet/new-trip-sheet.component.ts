import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ModalComponent } from '../modal/modal.component';
import { ListRowComponent } from '../list-row/list-row.component';
import { TagComponent } from '../tag/tag.component';

/**
 * Foglio «Nuovo viaggio» (#193), aperto dal «+» della barra: le tre strade per partire.
 * «Crea da zero» e «Unisciti con un codice» (#207, `/join`) sono attive; «Proponilo al gruppo» resta spenta con
 * l'etichetta «In arrivo» finché non c'è la sua schermata (epica #200): nessun link rotto.
 */
@Component({
  selector: 'app-new-trip-sheet',
  imports: [RouterLink, ModalComponent, ListRowComponent, TagComponent],
  templateUrl: './new-trip-sheet.component.html',
  styleUrl: './new-trip-sheet.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NewTripSheetComponent {
  readonly isOpen = input(false);
  readonly close = output<void>();
}
