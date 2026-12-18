import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ModalComponent } from '../modal/modal.component';
import { ListRowComponent } from '../list-row/list-row.component';
import { TagComponent } from '../tag/tag.component';

/**
 * Foglio «Nuovo viaggio» (#193), aperto dal «+» della barra: le tre strade per partire.
 * «Crea da zero» è attiva; «Proponilo al gruppo» e «Unisciti con un codice» restano spente con
 * l'etichetta «In arrivo» finché non ci sono le loro schermate (epiche #200 e #205): nessun link rotto.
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
