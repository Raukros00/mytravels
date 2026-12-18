import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonComponent } from '../../../../shared/components/button/button.component';
import { EmptyStateComponent } from '../../../../shared/components/empty-state/empty-state.component';
import { ListRowComponent } from '../../../../shared/components/list-row/list-row.component';

/**
 * Primo accesso alla home (#194): nessun viaggio. «Crea un viaggio», «Ho un codice» e i suggerimenti per
 * cominciare (crea il gruppo, solo a chi non ne ha ancora uno; cerca ispirazione in Esplora).
 */
@Component({
  selector: 'app-trip-list-empty',
  imports: [RouterLink, TranslatePipe, ButtonComponent, EmptyStateComponent, ListRowComponent],
  templateUrl: './trip-list-empty.component.html',
  styleUrl: './trip-list-empty.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TripListEmptyComponent {
  /** L'utente è già in un gruppo: niente suggerimento «Crea il tuo gruppo». */
  readonly hasGroups = input(false);
  /** «Ho un codice». */
  readonly code = output<void>();
}
