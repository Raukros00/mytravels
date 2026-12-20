import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';

export interface TripSectionTab {
  id: string;
  /** Etichetta visibile, già tradotta. */
  label: string;
  link: readonly unknown[];
}

/**
 * Schede delle sezioni del viaggio su desktop (#227): controllo segmentato Mercato, la sezione attiva piena
 * paprika con `aria-current="page"`. Su telefono non c'è (le sezioni sono nella barra in basso e nel menu).
 */
@Component({
  selector: 'app-trip-section-tabs',
  imports: [RouterLink, RouterLinkActive],
  template: `
    <nav class="mts" [attr.aria-label]="label()">
      @for (tab of tabs(); track tab.id) {
        <a class="mts__tab" [routerLink]="tab.link" routerLinkActive #rla="routerLinkActive"
          [attr.aria-current]="rla.isActive ? 'page' : null">{{ tab.label }}</a>
      }
    </nav>
  `,
  styleUrl: './trip-section-tabs.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TripSectionTabsComponent {
  readonly tabs = input.required<readonly TripSectionTab[]>();
  /** Nome accessibile della navigazione (es. «Sezioni del viaggio»). */
  readonly label = input.required<string>();
}
