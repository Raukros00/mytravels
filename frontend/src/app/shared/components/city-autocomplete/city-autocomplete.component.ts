import {
  ChangeDetectionStrategy, Component, DestroyRef, ElementRef, Injector,
  afterNextRender, computed, inject, input, output, signal
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { catchError, debounce, map, of, Subject, switchMap, timer } from 'rxjs';
import { GEONAMES_LINK, Place, PlaceService } from '../../../core/services/place.service';
import { splitMatch } from '../../utils/ui.utils';

const MIN_QUERY = 2;
const DEBOUNCE_MS = 300;

/** Esito dell'ultima ricerca: `enabled` falso se il backend non ha GeoNames (solo testo libero). */
interface SearchState {
  query: string;
  enabled: boolean;
  results: Place[];
}

/**
 * Campo di testo con suggerimenti di città (GeoNames, tramite il backend) per la destinazione del viaggio.
 * Combobox ARIA (frecce, Invio, Esc senza chiudere la modale); il genitore decide cosa fare con `picked`.
 *
 * - `variant="classic"` (default): stessa grafica di `app-poi-autocomplete`, il testo resta libero.
 * - `variant="mercato"` (#196): campo a pillola con lente e «cancella», elenco «Mete» con la parte cercata in
 *   grassetto, stato «nessun risultato» e, se `freeTextLabel` è valorizzata, l'ultima voce per aggiungere il testo
 *   scritto così com'è (emette `freeText`).
 */
@Component({
  selector: 'app-city-autocomplete',
  imports: [ReactiveFormsModule],
  templateUrl: './city-autocomplete.component.html',
  styleUrls: ['../poi-autocomplete/poi-autocomplete.component.css', './city-autocomplete.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class CityAutocompleteComponent {
  private readonly places = inject(PlaceService);
  private readonly host: ElementRef<HTMLElement> = inject(ElementRef);
  private readonly injector = inject(Injector);

  readonly control = input.required<FormControl<string>>();
  /** id del campo (per la label `for` esterna) e prefisso degli id dell'elenco. */
  readonly inputId = input.required<string>();
  readonly placeholder = input('');
  readonly listLabel = input('Città suggerite');
  readonly variant = input<'classic' | 'mercato'>('classic');
  /** Mercato: etichetta accessibile del campo (se non c'è una label esterna). */
  readonly ariaLabel = input<string | null>(null);
  /** Mercato: voce per aggiungere il testo libero, con `{q}` al posto del testo (es. «Aggiungi “{q}” come meta»). */
  readonly freeTextLabel = input('');
  readonly freeTextMeta = input('');
  /** Mercato: titolo dello stato vuoto, con `{q}` (es. «Nessuna meta per “{q}”»). */
  readonly emptyTitle = input('Nessun risultato per “{q}”');
  readonly emptyHint = input('Controlla come è scritto.');
  readonly picked = output<Place>();
  readonly freeText = output<string>();

  protected readonly geonamesLink = GEONAMES_LINK;
  protected readonly mercato = computed(() => this.variant() === 'mercato');
  protected readonly open = signal(false);
  protected readonly active = signal(-1);
  /** Testo scritto ora (anche prima che la ricerca risponda). */
  protected readonly typed = signal('');
  private readonly search = signal<SearchState>({ query: '', enabled: true, results: [] });

  protected readonly results = computed(() => this.search().results);
  /** La ricerca ha risposto per il testo attuale. */
  private readonly settled = computed(() => {
    const q = this.typed().trim();
    return q.length >= MIN_QUERY && this.search().query === q;
  });
  /** Mercato: nessuna città trovata per il testo attuale (con GeoNames attivo). */
  protected readonly empty = computed(() =>
    this.mercato() && this.settled() && this.search().enabled && this.results().length === 0);
  /** Mercato: la voce «aggiungi il testo così com'è» (ultima dell'elenco). */
  protected readonly showFreeText = computed(() =>
    this.mercato() && !!this.freeTextLabel() && this.settled());
  protected readonly optionCount = computed(() => this.results().length + (this.showFreeText() ? 1 : 0));
  protected readonly freeTextIndex = computed(() => this.results().length);
  protected readonly freeTextText = computed(() => this.fill(this.freeTextLabel()));
  protected readonly emptyText = computed(() => this.fill(this.emptyTitle()));
  /** Nome con la parte cercata in grassetto. */
  protected readonly labelled = computed(() =>
    this.results().map(p => ({ place: p, ...splitMatch(p.name, this.search().query) })));

  /** Solo il testo scritto dall'utente: i valori impostati dal form (reset, scelta) non cercano. */
  private readonly typed$ = new Subject<string>();

  constructor() {
    this.typed$.pipe(
      map(v => v.trim()),
      // Con un vero timer e non Date.now(): funziona anche con l'ora ferma (cy.clock, ?now=).
      debounce(() => timer(DEBOUNCE_MS)),
      switchMap(q => q.length < MIN_QUERY
        ? of<SearchState>({ query: q, enabled: true, results: [] })
        // Servizio non disponibile: nessun suggerimento, il campo resta a testo libero.
        : this.places.search(q).pipe(
            map(res => ({ query: q, enabled: res.enabled, results: res.enabled ? res.results : [] })),
            catchError(() => of<SearchState>({ query: q, enabled: false, results: [] })))),
      takeUntilDestroyed(inject(DestroyRef))
    ).subscribe(state => {
      this.search.set(state);
      this.active.set(this.optionCount() ? 0 : -1);
      const focused = document.activeElement?.id === this.inputId();
      this.setOpen(focused && (this.optionCount() > 0 || this.empty()));
    });
  }

  protected optionId(i: number): string {
    return `${this.inputId()}-option-${i}`;
  }

  protected onInput(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.typed.set(value);
    this.typed$.next(value);
  }

  protected select(place: Place): void {
    this.reset();
    this.picked.emit(place);
  }

  protected addFreeText(): void {
    const text = this.typed().trim();
    if (!text) return;
    this.reset();
    this.freeText.emit(text);
  }

  /** Dopo una scelta l'elenco si chiude; in Mercato il genitore svuota il campo per la meta successiva. */
  private reset(): void {
    this.setOpen(false);
    this.search.set({ query: '', enabled: true, results: [] });
    if (this.mercato()) {
      this.typed.set('');
      this.typed$.next(''); // annulla una ricerca ancora in attesa, che riaprirebbe l'elenco
    }
  }

  /** Mercato: svuota il campo e rimette il focus. */
  protected clear(): void {
    this.control().setValue('');
    this.typed.set('');
    this.typed$.next('');
    this.search.set({ query: '', enabled: true, results: [] });
    this.setOpen(false);
    this.host.nativeElement.querySelector<HTMLInputElement>(`#${CSS.escape(this.inputId())}`)?.focus();
  }

  protected onKeydown(event: KeyboardEvent): void {
    const count = this.optionCount();
    if (!count) return;
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        if (!this.open()) {
          this.setOpen(true);
          return;
        }
        this.move(Math.min(count - 1, this.active() + 1));
        break;
      case 'ArrowUp':
        event.preventDefault();
        if (this.open()) this.move(Math.max(0, this.active() - 1));
        break;
      case 'Enter':
        if (this.open() && this.active() >= 0) {
          event.preventDefault(); // non inviare il form
          this.choose(this.active());
        }
        break;
      case 'Escape':
        if (this.open()) {
          event.stopPropagation(); // chiude l'elenco, non la modale
          this.setOpen(false);
        }
        break;
    }
  }

  protected onFocus(): void {
    if (this.mercato() && (this.optionCount() > 0 || this.empty())) this.setOpen(true);
  }

  protected onBlur(): void {
    this.setOpen(false);
  }

  protected setActive(i: number): void {
    this.active.set(i);
  }

  private choose(i: number): void {
    if (this.showFreeText() && i === this.freeTextIndex()) this.addFreeText();
    else {
      const place = this.results()[i];
      if (place) this.select(place);
    }
  }

  private fill(template: string): string {
    return template.replace('{q}', this.typed().trim());
  }

  private move(i: number): void {
    this.active.set(i);
    this.afterRender(() => this.host.nativeElement.querySelector(`#${CSS.escape(this.optionId(i))}`)
      ?.scrollIntoView({ block: 'nearest' }));
  }

  private setOpen(open: boolean): void {
    this.open.set(open);
    // Nella modale (che scorre) l'elenco aperto deve essere visibile, soprattutto su mobile.
    if (open) {
      this.afterRender(() => this.host.nativeElement.querySelector('.poi-dropdown, .mca-drop')
        ?.scrollIntoView({ block: 'nearest' }));
    }
  }

  private afterRender(fn: () => void): void {
    afterNextRender(fn, { injector: this.injector });
  }
}
