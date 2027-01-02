import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { Trip, TripActivity } from '../../../../../core/models/trip.model';
import { I18nService } from '../../../../../core/services/i18n.service';
import { ButtonComponent } from '../../../../../shared/components/button/button.component';
import { ListRowComponent } from '../../../../../shared/components/list-row/list-row.component';
import { TripActivityRowComponent } from '../../components/trip-activity-row/trip-activity-row.component';
import { TripPlanLogisticsComponent } from '../../components/trip-plan-logistics/trip-plan-logistics.component';
import { getNavigationUrl } from '../../trip-detail.utils';
import { groupActivities } from '../../trip-plan.utils';

/**
 * Sezione «Piano» del viaggio (#238, decisione del proprietario sull'epica #226) in stile Mercato: la logistica
 * (voli, alloggio, spostamenti) e le cose da vedere, prima quelle da pianificare e poi quelle già nei giorni.
 * Aggiunta, modifica, giorno, eliminazione e suggerimenti (#183) restano alle modali della pagina (output).
 */
@Component({
  selector: 'app-trip-plan-section',
  imports: [TranslatePipe, ButtonComponent, ListRowComponent, TripActivityRowComponent, TripPlanLogisticsComponent],
  templateUrl: './trip-plan-section.component.html',
  styleUrl: './trip-plan-section.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TripPlanSectionComponent {
  private readonly i18n = inject(I18nService);

  readonly trip = input.required<Trip>();

  readonly editFlights = output<void>();
  readonly editHotel = output<void>();
  readonly editTransfers = output<void>();
  readonly addActivity = output<void>();
  /** «Suggerisci cosa visitare» (#183). */
  readonly suggest = output<void>();
  readonly editActivity = output<TripActivity>();
  readonly assignActivity = output<TripActivity>();
  readonly deleteActivity = output<string>();

  protected readonly query = signal('');
  protected readonly expandedId = signal<string | null>(null);

  protected readonly locale = computed(() => this.i18n.currentLang() === 'en' ? 'en-GB' : 'it-IT');

  private readonly all = computed(() => groupActivities(this.trip().activities));
  /** Totali senza ricerca, per i contatori della testata. */
  protected readonly counts = computed(() => ({ toPlan: this.all().toPlan.length, total: this.all().toPlan.length + this.all().planned.length }));
  protected readonly groups = computed(() => groupActivities(this.trip().activities, this.query()));

  protected navUrl(a: TripActivity): string {
    return getNavigationUrl(a.name, a.address);
  }

  protected onQuery(event: Event): void {
    this.query.set((event.target as HTMLInputElement).value);
  }

  protected toggle(id: string): void {
    this.expandedId.update(current => current === id ? null : id);
  }
}
