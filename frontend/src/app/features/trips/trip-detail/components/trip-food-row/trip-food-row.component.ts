import { ChangeDetectionStrategy, Component, computed, input, linkedSignal, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { TripPlaceToEat } from '../../../../../core/models/trip.model';
import { ButtonComponent } from '../../../../../shared/components/button/button.component';
import { TagComponent } from '../../../../../shared/components/tag/tag.component';
import { FoodPlaceState } from '../../trip-food.utils';

/** Attività vicina al posto, con la distanza già scritta. */
export interface FoodNearby {
  id: string;
  name: string;
  distance: string;
}

/**
 * Riga di un posto «In lista» (#232) in stile Mercato: pasto, zona, distanza da te, chi l'ha proposto, prenotato e
 * provato (#236). Un tocco la apre con i dettagli e le azioni: indicazioni, giorno (#179), prenota, provato, proponi
 * al voto del pasto (#235), modifica ed elimina. Presentazionale.
 */
@Component({
  selector: 'app-trip-food-row',
  imports: [TranslatePipe, ButtonComponent, TagComponent],
  templateUrl: './trip-food-row.component.html',
  styleUrl: './trip-food-row.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TripFoodRowComponent {
  readonly place = input.required<TripPlaceToEat>();
  readonly state = input.required<FoodPlaceState>();
  /** «350 m» dalla posizione del telefono; vuota senza posizione. */
  readonly distance = input('');
  /** Nome di chi l'ha aggiunto («tu» per sé); vuoto se non si sa. */
  readonly proposer = input('');
  readonly inVote = input(false);
  readonly expanded = input(false);
  readonly busy = input(false);
  readonly nearby = input<readonly FoodNearby[]>([]);
  readonly navigationUrl = input('');
  /** Persone proposte per la prenotazione (il gruppo). */
  readonly defaultPeople = input(2);

  readonly toggle = output<void>();
  readonly edit = output<void>();
  readonly remove = output<void>();
  readonly assign = output<void>();
  readonly book = output<number>();
  readonly unbook = output<void>();
  readonly tried = output<boolean>();
  readonly propose = output<void>();

  protected readonly people = linkedSignal(() => this.state().bookedFor ?? this.defaultPeople());
  protected readonly panelId = computed(() => `tfr-panel-${this.place().id}`);
  protected readonly area = computed(() => {
    const address = this.place().address ?? '';
    return address.split(',')[0].trim();
  });
  /** Il provato della tappa fatta non si toglie a mano (409 dal server). */
  protected readonly triedByVisit = computed(() => this.state().tried && !this.state().triedManually);

  protected setPeople(event: Event): void {
    const n = Math.round(Number((event.target as HTMLInputElement).value));
    this.people.set(Number.isFinite(n) ? Math.min(99, Math.max(1, n)) : 1);
  }
}
