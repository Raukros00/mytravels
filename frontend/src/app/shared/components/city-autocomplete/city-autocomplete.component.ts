import {
  ChangeDetectionStrategy, Component, DestroyRef, ElementRef, Injector,
  afterNextRender, inject, input, output, signal
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { Subject, catchError, debounceTime, map, of, switchMap } from 'rxjs';
import { GEONAMES_LINK, Place, PlaceService } from '../../../core/services/place.service';

const MIN_QUERY = 2;
const DEBOUNCE_MS = 300;

/**
 * Campo di testo con suggerimenti di città (GeoNames, tramite il backend) per la destinazione del viaggio.
 * Stessa struttura e stessa grafica di `app-poi-autocomplete`: il testo resta libero, combobox ARIA
 * (frecce, Invio, Esc senza chiudere la modale). Il genitore decide cosa compilare con `picked`.
 */
@Component({
  selector: 'app-city-autocomplete',
  imports: [ReactiveFormsModule],
  templateUrl: './city-autocomplete.component.html',
  styleUrl: '../poi-autocomplete/poi-autocomplete.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class CityAutocompleteComponent {
  private readonly places = inject(PlaceService);
  private readonly host = inject(ElementRef<HTMLElement>);
  private readonly injector = inject(Injector);

  readonly control = input.required<FormControl<string>>();
  /** id del campo (per la label `for` esterna) e prefisso degli id dell'elenco. */
  readonly inputId = input.required<string>();
  readonly placeholder = input('');
  readonly listLabel = input('Città suggerite');
  readonly picked = output<Place>();

  protected readonly results = signal<Place[]>([]);
  protected readonly open = signal(false);
  protected readonly active = signal(-1);
  protected readonly geonamesLink = GEONAMES_LINK;

  /** Solo il testo scritto dall'utente: i valori impostati dal form (reset, scelta) non cercano. */
  private readonly typed$ = new Subject<string>();

  constructor() {
    this.typed$.pipe(
      map(v => v.trim()),
      debounceTime(DEBOUNCE_MS),
      switchMap(q => q.length < MIN_QUERY
        ? of([] as Place[])
        // Servizio non disponibile: nessun suggerimento, il campo resta a testo libero.
        : this.places.search(q).pipe(
            map(res => (res.enabled ? res.results : [])),
            catchError(() => of([] as Place[])))),
      takeUntilDestroyed(inject(DestroyRef))
    ).subscribe(list => {
      this.results.set(list);
      this.active.set(list.length ? 0 : -1);
      const focused = document.activeElement?.id === this.inputId();
      this.setOpen(list.length > 0 && focused);
    });
  }

  protected optionId(i: number): string {
    return `${this.inputId()}-option-${i}`;
  }

  protected onInput(event: Event): void {
    this.typed$.next((event.target as HTMLInputElement).value);
  }

  protected select(place: Place): void {
    this.setOpen(false);
    this.results.set([]);
    this.picked.emit(place);
  }

  protected onKeydown(event: KeyboardEvent): void {
    const list = this.results();
    if (!list.length) return;
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        if (!this.open()) {
          this.setOpen(true);
          return;
        }
        this.move(Math.min(list.length - 1, this.active() + 1));
        break;
      case 'ArrowUp':
        event.preventDefault();
        if (this.open()) this.move(Math.max(0, this.active() - 1));
        break;
      case 'Enter':
        if (this.open() && this.active() >= 0) {
          event.preventDefault(); // non inviare il form
          this.select(list[this.active()]);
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

  protected onBlur(): void {
    this.setOpen(false);
  }

  protected setActive(i: number): void {
    this.active.set(i);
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
      this.afterRender(() => this.host.nativeElement.querySelector('.poi-dropdown')
        ?.scrollIntoView({ block: 'nearest' }));
    }
  }

  private afterRender(fn: () => void): void {
    afterNextRender(fn, { injector: this.injector });
  }
}
