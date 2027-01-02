import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { TripActivity } from '../../../../../core/models/trip.model';
import { ButtonComponent } from '../../../../../shared/components/button/button.component';
import { TagComponent } from '../../../../../shared/components/tag/tag.component';

/**
 * Riga di una cosa da vedere nella sezione «Piano» (#238) in stile Mercato: categoria, zona, biglietto e giorno.
 * Un tocco la apre con i dettagli e le azioni: pianifica nei giorni, indicazioni, modifica (#179) ed elimina.
 * Presentazionale.
 */
@Component({
  selector: 'app-trip-activity-row',
  imports: [TranslatePipe, ButtonComponent, TagComponent],
  templateUrl: './trip-activity-row.component.html',
  styleUrl: './trip-activity-row.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TripActivityRowComponent {
  readonly activity = input.required<TripActivity>();
  readonly expanded = input(false);
  readonly navigationUrl = input('');

  readonly toggle = output<void>();
  readonly edit = output<void>();
  readonly remove = output<void>();
  readonly assign = output<void>();

  protected readonly panelId = computed(() => `tar-panel-${this.activity().id}`);
  /** La prima parte dell'indirizzo («Carrer de Montcada, 15» → «Carrer de Montcada»). */
  protected readonly area = computed(() => (this.activity().address ?? '').split(',')[0].trim());
  /** Orario nel giorno: «10:00–12:00», o il testo libero («mattina»). */
  protected readonly time = computed(() => {
    const a = this.activity();
    if (a.startTime) return a.endTime ? `${a.startTime}–${a.endTime}` : a.startTime;
    return a.timeSlot ?? '';
  });
  /** «€18» con il prezzo, altrimenti vuota (biglietto senza prezzo). */
  protected readonly price = computed(() => {
    const a = this.activity();
    return a.ticketsRequired && a.ticketPrice ? `€${a.ticketPrice}` : '';
  });
}
