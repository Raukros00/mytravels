import { ChangeDetectionStrategy, Component, computed, effect, input, output, signal, untracked } from '@angular/core';
import { ActivityCategory } from '../../../../../core/models/trip.model';
import { PlaceSuggestion, PlaceSuggestions } from '../../../../../core/models/suggestion.model';
import { defaultSelection } from '../../../../../core/utils/place-suggestions.utils';
import { ModalComponent } from '../../../../../shared/components/modal/modal.component';

/** Stato del caricamento dei suggerimenti, deciso da chi apre la modale. */
export type SuggestionsState =
  | { kind: 'loading' }
  | { kind: 'error' }
  /** Il viaggio non ha una destinazione scelta dall'elenco delle città (niente coordinate). */
  | { kind: 'no-destination' }
  | { kind: 'ready'; result: PlaceSuggestions };

const CATEGORY_LABELS: Readonly<Record<ActivityCategory, string>> = {
  monument: 'Monumento', museum: 'Museo', nature: 'Natura', experience: 'Esperienza', shopping: 'Shopping', other: 'Altro'
};

/**
 * "Suggerisci cosa visitare" (#183): luoghi reali attorno alla destinazione, i primi già spuntati.
 * Si aggiungono solo quelli scelti, come attività nel backlog.
 */
@Component({
  selector: 'app-trip-suggestions-modal',
  imports: [ModalComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './trip-suggestions-modal.component.html',
  styleUrl: './trip-suggestions-modal.component.css'
})
export class TripSuggestionsModalComponent {
  readonly isOpen = input(false);
  readonly destination = input('');
  readonly state = input<SuggestionsState>({ kind: 'loading' });
  readonly closed = output<void>();
  readonly retry = output<void>();
  readonly confirmed = output<PlaceSuggestion[]>();

  protected readonly selected = signal<ReadonlySet<string>>(new Set());
  protected readonly places = computed(() => {
    const s = this.state();
    return s.kind === 'ready' ? s.result.places : [];
  });
  protected readonly ranking = computed(() => {
    const s = this.state();
    return s.kind === 'ready' ? s.result.ranking : null;
  });
  protected readonly count = computed(() => this.places().filter(p => this.selected().has(p.id)).length);
  protected readonly allSelected = computed(() => this.places().length > 0 && this.count() === this.places().length);

  constructor() {
    // Nuovi risultati: si spuntano i primi, i più consigliati.
    effect(() => {
      const places = this.places();
      untracked(() => this.selected.set(defaultSelection(places)));
    });
  }

  protected categoryLabel(c: ActivityCategory): string {
    return CATEGORY_LABELS[c] ?? 'Altro';
  }

  protected toggle(id: string): void {
    this.selected.update(set => {
      const next = new Set(set);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  protected toggleAll(): void {
    this.selected.set(this.allSelected() ? new Set() : new Set(this.places().map(p => p.id)));
  }

  protected confirm(): void {
    const chosen = this.places().filter(p => this.selected().has(p.id));
    if (chosen.length) this.confirmed.emit(chosen);
  }
}
