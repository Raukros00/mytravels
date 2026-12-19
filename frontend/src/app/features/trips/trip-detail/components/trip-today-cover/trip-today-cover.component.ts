import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { Trip, TripStatus } from '../../../../../core/models/trip.model';
import { TripDayInfo } from '../../../../../core/utils/live-day.utils';
import { TripHeroComponent } from '../trip-hero/trip-hero.component';
import { ButtonComponent } from '../../../../../shared/components/button/button.component';

/**
 * Oggi prima della partenza e dopo il ritorno (#227, decisione del proprietario sull'epica #226): il nome del viaggio
 * con la foto di copertina (l'hero di sempre, con modifica e condividi) e due righe su quando si parte o com'è finita.
 * Durante il viaggio Oggi mostra invece la guida della giornata.
 */
@Component({
  selector: 'app-trip-today-cover',
  imports: [RouterLink, TranslatePipe, TripHeroComponent, ButtonComponent],
  template: `
    <app-trip-hero [trip]="trip()" [status]="status()" (share)="share.emit()" (edit)="edit.emit()" />

    @if (info(); as i) {
      @if (i.state === 'before') {
        <section class="ttc" data-cy="live-not-started">
          <span class="material-symbols-outlined ttc__icon" aria-hidden="true">luggage</span>
          <h2 class="ttc__title">{{ 'trip.today.before_title' | translate }}</h2>
          <p class="ttc__text">
            {{ (i.daysToStart === 1 ? 'trip.today.tomorrow' : 'trip.today.days_to_start') | translate: { days: i.daysToStart } }}
            {{ 'trip.today.before_hint' | translate }}
          </p>
          <a app-button variant="secondary" size="s" [routerLink]="itineraryLink()">{{ 'trip.today.open_itinerary' | translate }}</a>
        </section>
      } @else if (i.state === 'after') {
        <section class="ttc" data-cy="live-ended">
          <span class="material-symbols-outlined ttc__icon" aria-hidden="true">flag</span>
          <h2 class="ttc__title">{{ 'trip.today.after_title' | translate }}</h2>
          <p class="ttc__text">{{ 'trip.today.after_hint' | translate }}</p>
          <a app-button variant="secondary" size="s" [routerLink]="itineraryLink()">{{ 'trip.today.open_itinerary' | translate }}</a>
        </section>
      }
    }
  `,
  styles: `
    :host { display: block; }
    .ttc {
      display: flex; flex-direction: column; align-items: flex-start; gap: var(--space-2);
      margin-top: var(--space-4); padding: var(--space-6) var(--space-5);
      border-radius: var(--radius-contenitore); background: var(--card); box-shadow: var(--shadow-0);
      font-family: var(--font-sans); color: var(--ink);
    }
    .ttc__icon { font-size: 28px; color: var(--action); }
    .ttc__title { margin: 0; font: var(--type-titolo-2); letter-spacing: var(--tracking-titolo); }
    .ttc__text { margin: 0 0 var(--space-2); font: var(--type-testo-m); color: var(--ink-body); }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TripTodayCoverComponent {
  readonly trip = input.required<Trip>();
  readonly status = input.required<TripStatus>();
  readonly info = input<TripDayInfo | null>(null);
  readonly itineraryLink = input.required<readonly unknown[]>();
  readonly edit = output<void>();
  readonly share = output<void>();
}
