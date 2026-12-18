import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { SkeletonComponent } from '../../../../shared/components/skeleton/skeleton.component';

/**
 * Scheletri della home «I tuoi viaggi» durante il primo caricamento (#194), al posto delle sezioni:
 * il viaggio in corso, due righe dei prossimi e due tessere dei già vissuti. Su desktop seguono la griglia.
 * Le altezze che cambiano col layout passano da variabili CSS (lo scheletro le applica in linea).
 */
@Component({
  selector: 'app-trip-list-skeleton',
  imports: [SkeletonComponent],
  template: `
    <div class="tls" role="status" [attr.aria-label]="label()" data-cy="trips-loading">
      <app-skeleton class="tls__hero" shape="surface" height="var(--tls-hero)" />
      <div class="tls__col">
        <app-skeleton class="tls__head" shape="line" width="40%" />
        <app-skeleton [height]="64" />
        <app-skeleton [height]="64" />
      </div>
      <div class="tls__col tls__past">
        <app-skeleton class="tls__head" shape="line" width="35%" />
        <div class="tls__tiles">
          <app-skeleton class="tls__tile" height="var(--tls-tile)" />
          <app-skeleton class="tls__tile" height="var(--tls-tile)" />
        </div>
      </div>
    </div>
  `,
  styles: `
    :host { display: block; }
    .tls { --tls-hero: 196px; --tls-tile: 84px; display: flex; flex-direction: column; gap: var(--space-3); }
    .tls__col { display: flex; flex-direction: column; gap: var(--space-3); }
    .tls__head { margin-top: 14px; }
    .tls__tiles { display: flex; gap: var(--space-3); }
    .tls__tile { flex: 1; }
    @media (min-width: 768px) {
      .tls { --tls-hero: 320px; --tls-tile: 120px; display: grid; grid-template-columns: repeat(12, minmax(0, 1fr)); gap: 24px; }
      .tls__hero { grid-column: span 8; }
      .tls__col { grid-column: span 4; }
      .tls__col .tls__head { margin-top: 0; }
      .tls__past { grid-column: 1 / -1; }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TripListSkeletonComponent {
  /** Etichetta per i lettori di schermo, già tradotta. */
  readonly label = input.required<string>();
}
