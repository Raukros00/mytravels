import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, untracked } from '@angular/core';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { DayStartTravelMode, GeoPoint, TripDayStart } from '../../../../../core/models/trip.model';
import { Poi } from '../../../../../core/services/poi.service';
import { ModalComponent } from '../../../../../shared/components/modal/modal.component';
import { PoiAutocompleteComponent } from '../../../../../shared/components/poi-autocomplete/poi-autocomplete.component';
import { PlaceCoordinates } from '../../../../../shared/components/poi-autocomplete/place-coordinates';
import { PlaceStatusComponent } from '../../../../../shared/components/poi-autocomplete/place-status.component';

/** Valori salvati: il giorno lo decide chi apre la modale. */
export type DayStartValue = Omit<TripDayStart, 'id' | 'tripId' | 'day'>;

/** Scelta rapida: l'alloggio o il punto di partenza di un altro giorno. */
export interface DayStartPreset {
  label: string;
  name: string;
  address: string;
  coordinates?: GeoPoint | null;
  travelMode?: DayStartTravelMode;
}

export const TRAVEL_MODE_OPTIONS: readonly { value: DayStartTravelMode; label: string; icon: string }[] = [
  { value: 'driving', label: 'In auto', icon: 'directions_car' },
  { value: 'transit', label: 'Mezzi pubblici', icon: 'directions_transit' },
  { value: 'walking', label: 'A piedi', icon: 'directions_walk' }
];

/**
 * Punto di partenza di una giornata (#181): un luogo qualsiasi (casa, aeroporto, hotel…) con il mezzo per
 * arrivare alla prima tappa. Stessi aiuti delle tappe: suggerimenti, "Trova / Scegli sulla mappa" (#178).
 */
@Component({
  selector: 'app-trip-day-start-modal',
  imports: [ReactiveFormsModule, ModalComponent, PoiAutocompleteComponent, PlaceStatusComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './trip-day-start-modal.component.html',
  styleUrls: ['../shared/form-helpers.css', './trip-day-start-modal.component.css']
})
export class TripDayStartModalComponent {
  readonly isOpen = input(false);
  readonly day = input(1);
  /** Punto di partenza già impostato per il giorno (modifica); null = nuovo. */
  readonly start = input<TripDayStart | null>(null);
  readonly presets = input<DayStartPreset[]>([]);
  /** Destinazione del viaggio: i suggerimenti vicini per primi (la partenza può essere lontana: si scrive). */
  readonly near = input<GeoPoint | null>(null);
  readonly closed = output<void>();
  readonly saved = output<DayStartValue>();

  protected readonly modes = TRAVEL_MODE_OPTIONS;
  protected readonly form = inject(FormBuilder).nonNullable.group({
    name: [''],
    address: [''],
    travelMode: ['driving' as DayStartTravelMode]
  });
  protected readonly place = new PlaceCoordinates(this.form.controls.address);
  protected readonly isEditing = computed(() => !!this.start());
  protected readonly title = computed(() => `${this.isEditing() ? 'Modifica' : 'Aggiungi'} punto di partenza · Giorno ${this.day()}`);

  constructor() {
    effect(() => {
      if (!this.isOpen()) return;
      const s = this.start();
      untracked(() => {
        this.form.reset({
          name: s?.name ?? '',
          address: s?.address ?? '',
          travelMode: s?.travelMode ?? 'driving'
        });
        this.place.clear();
        if (s) this.place.set(s.address ?? '', s.coordinates);
      });
    });
  }

  protected canSave(): boolean {
    const { name, address } = this.form.getRawValue();
    return !!name.trim() || !!address.trim();
  }

  protected usePreset(p: DayStartPreset): void {
    this.form.patchValue({ name: p.name, address: p.address, ...(p.travelMode ? { travelMode: p.travelMode } : {}) });
    this.place.set(p.address, p.coordinates);
  }

  /** Suggerimento: dal nome il nome diventa quello del luogo; dall'indirizzo solo se il nome è vuoto. */
  protected pickPlace(poi: Poi, from: 'name' | 'address'): void {
    this.place.set(poi.address, { lat: poi.lat, lng: poi.lng });
    const name = this.form.controls.name.value.trim();
    this.form.patchValue({ address: poi.address, ...(from === 'name' || !name ? { name: poi.name } : {}) });
  }

  protected located(point: GeoPoint): void {
    this.place.set(this.form.controls.address.value, point);
  }

  protected save(): void {
    if (!this.canSave()) return;
    const val = this.form.getRawValue();
    this.saved.emit({
      name: val.name.trim(),
      address: val.address.trim(),
      coordinates: this.place.coordinates() ?? null,
      travelMode: val.travelMode
    });
  }
}
