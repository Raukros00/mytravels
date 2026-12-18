import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { FormControl } from '@angular/forms';
import { Place } from '../../../../../core/services/place.service';
import { CityAutocompleteComponent } from '../../../../../shared/components/city-autocomplete/city-autocomplete.component';
import { ChipComponent } from '../../../../../shared/components/chip/chip.component';
import { WizardMeta } from '../../trip-wizard.model';

/**
 * Passo 1 «Dove andate?» (#196): ricerca delle mete con i suggerimenti di città, mete scelte (si possono togliere)
 * e ricerche recenti. Presentazionale: le mete le tiene la pagina.
 */
@Component({
  selector: 'app-create-where',
  imports: [CityAutocompleteComponent, ChipComponent],
  templateUrl: './create-where.component.html',
  styleUrl: './create-where.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CreateWhereComponent {
  readonly mete = input.required<readonly WizardMeta[]>();
  /** Città scelte di recente su questo dispositivo, escluse quelle già nell'elenco. */
  readonly recent = input<readonly Place[]>([]);
  readonly added = output<WizardMeta>();
  readonly removed = output<number>();

  protected readonly query = new FormControl('', { nonNullable: true });

  protected pick(place: Place): void {
    this.query.setValue('');
    this.added.emit({ name: place.name, place });
  }

  protected addText(text: string): void {
    this.query.setValue('');
    this.added.emit({ name: text, place: null });
  }
}
