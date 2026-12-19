import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ToastService } from '../../../core/services/toast.service';
import { IconButtonComponent } from '../../../shared/components/icon-button/icon-button.component';
import { ListRowComponent } from '../../../shared/components/list-row/list-row.component';
import { TripDraftsStore } from '../trip-create/data-access/trip-drafts.store';
import { draftSummary } from '../trip-create/trip-create.utils';

/**
 * Bozze dei viaggi lasciati a metà, in cima a «I tuoi viaggi» (#199): toccandone una si riprende dal passo in cui ci si
 * era fermati; si può eliminare. Non mostra nulla se non ci sono bozze.
 */
@Component({
  selector: 'app-trip-drafts',
  imports: [RouterLink, IconButtonComponent, ListRowComponent],
  template: `
    @if (rows().length) {
      <section class="td" aria-labelledby="td-title">
        <h2 class="td-title" id="td-title">{{ rows().length === 1 ? 'Bozza' : 'Bozze' }}</h2>
        <ul class="td-list">
          @for (r of rows(); track r.id) {
            <li class="td-item">
              <a app-list-row surface="dashed" icon="edit_note" iconTone="dashed" [chevron]="true"
                [title]="r.title" [meta]="r.meta" routerLink="/trips/new" [queryParams]="{ draft: r.id }"></a>
              <button app-icon-button type="button" icon="delete" [label]="'Elimina la bozza ' + r.title"
                [flat]="true" (click)="remove(r.id, r.title)"></button>
            </li>
          }
        </ul>
      </section>
    }
  `,
  styles: [`
    :host { display: block; }
    .td { margin-bottom: var(--space-5); }
    .td-title { margin: 0 0 10px; font: 800 20px/1.2 var(--font-display); letter-spacing: -0.03em; }
    .td-list { margin: 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: var(--space-2); }
    .td-item { display: flex; align-items: center; gap: var(--space-2); }
    .td-item > a { flex: 1; min-width: 0; }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TripDraftsComponent {
  private readonly store = inject(TripDraftsStore);
  private readonly toast = inject(ToastService);

  protected readonly rows = computed(() => this.store.drafts().map(d => ({ id: d.id, ...draftSummary(d) })));

  protected remove(id: string, title: string): void {
    this.store.remove(id);
    this.toast.info(`Bozza «${title}» eliminata.`);
  }
}
