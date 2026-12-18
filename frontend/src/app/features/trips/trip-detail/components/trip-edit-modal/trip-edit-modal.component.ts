import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Trip } from '../../../../../core/models/trip.model';
import { Place } from '../../../../../core/services/place.service';
import { dateRangeValidator } from '../../../../../core/utils/date-range.validator';
import { stopsBeyondLastDay, tripDayCount } from '../../../../../core/utils/trip-edit.utils';
import { CityAutocompleteComponent } from '../../../../../shared/components/city-autocomplete/city-autocomplete.component';
import { ModalComponent } from '../../../../../shared/components/modal/modal.component';

/** Campi del viaggio modificabili dalla modale (#179). */
export type TripEditValue = Pick<Trip, 'title' | 'country' | 'startDate' | 'endDate' | 'budgetEstimate' | 'notes'>
  & Partial<Pick<Trip, 'destination' | 'countryCode' | 'destinationPlaceId' | 'destinationIntlName' | 'destinationLat' | 'destinationLng'>>;

/**
 * Modifica di nome e dettagli del viaggio (#179): titolo, destinazione (con i suggerimenti di città),
 * nazione, date, budget e note. Le date non possono togliere giorni che hanno tappe pianificate.
 */
@Component({
  selector: 'app-trip-edit-modal',
  imports: [ReactiveFormsModule, ModalComponent, CityAutocompleteComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './trip-edit-modal.component.html',
  styleUrls: ['../shared/form-helpers.css']
})
export class TripEditModalComponent {
  readonly isOpen = input(false);
  readonly trip = input<Trip | null>(null);
  readonly closed = output<void>();
  readonly saved = output<TripEditValue>();

  protected readonly form = inject(FormBuilder).nonNullable.group({
    title: ['', [Validators.required, Validators.minLength(3)]],
    destination: ['', Validators.required],
    country: ['', Validators.required],
    startDate: ['', Validators.required],
    endDate: ['', Validators.required],
    budgetEstimate: [0, Validators.min(0)],
    notes: ['']
  }, { validators: dateRangeValidator() });

  /** Città scelta dai suggerimenti; null se la destinazione è testo libero o non è cambiata. */
  private readonly pickedPlace = signal<Place | null>(null);
  private readonly dates = toSignal(this.form.valueChanges, { initialValue: this.form.getRawValue() });

  /** Tappe che finirebbero fuori dal viaggio con le nuove date: il salvataggio è bloccato. */
  protected readonly stopsOutside = computed(() => {
    const t = this.trip();
    const { startDate, endDate } = this.dates();
    const days = tripDayCount(startDate, endDate);
    if (!t || days === null) return [];
    const starts = (t.dayStarts ?? []).map(d => ({ name: `Partenza: ${d.name || d.address}`, assignedDay: d.day }));
    return stopsBeyondLastDay([...(t.activities ?? []), ...(t.placesToEat ?? []), ...starts], days);
  });
  protected readonly lastStopDay = computed(() => Math.max(0, ...this.stopsOutside().map(s => s.assignedDay ?? 0)));

  constructor() {
    effect(() => {
      if (!this.isOpen()) return;
      const t = this.trip();
      untracked(() => {
        this.pickedPlace.set(null);
        this.form.reset({
          title: t?.title ?? '',
          destination: t?.destination ?? '',
          country: t?.country ?? '',
          startDate: t?.startDate ?? '',
          endDate: t?.endDate ?? '',
          budgetEstimate: t?.budgetEstimate ?? 0,
          notes: t?.notes ?? ''
        });
      });
    });
    // Modificare il testo dopo aver scelto una città torna al testo libero.
    this.form.controls.destination.valueChanges.subscribe(text => {
      const picked = this.pickedPlace();
      if (picked && text.trim() !== picked.name) this.pickedPlace.set(null);
    });
  }

  protected pickCity(place: Place): void {
    this.pickedPlace.set(place);
    this.form.patchValue({ destination: place.name, country: place.country });
  }

  protected save(): void {
    const t = this.trip();
    if (!t || this.form.invalid || this.stopsOutside().length) return;
    const val = this.form.getRawValue();
    const destination = val.destination.trim();
    const place = this.pickedPlace();
    const value: TripEditValue = {
      title: val.title.trim(),
      country: val.country.trim(),
      startDate: val.startDate,
      endDate: val.endDate,
      budgetEstimate: Number(val.budgetEstimate) || 0,
      notes: val.notes.trim()
    };
    // Destinazione cambiata: il luogo (coordinate, nome internazionale) segue la scelta; testo libero = nessun luogo.
    // Invariata: non si invia, così il luogo salvato resta.
    if (destination !== t.destination || place) {
      Object.assign(value, {
        destination,
        countryCode: place?.countryCode || null,
        destinationPlaceId: place?.id ?? null,
        destinationIntlName: place?.intlName ?? null,
        destinationLat: place?.lat ?? null,
        destinationLng: place?.lng ?? null
      });
    }
    this.saved.emit(value);
  }
}
