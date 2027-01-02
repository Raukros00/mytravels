import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { FlightInfo, Trip } from '../../../../../core/models/trip.model';
import { ButtonComponent } from '../../../../../shared/components/button/button.component';
import { InteractiveMapComponent, MapStopPoint } from '../../../../../shared/components/map/interactive-map.component';
import { getNavigationUrl } from '../../trip-detail.utils';
import { airportCode, formatFlightTime, formatShortDate, transferIcon, transferOptionKey } from '../../trip-plan.utils';

/** Un volo pronto da mostrare. */
interface FlightView {
  direction: 'outbound' | 'return';
  flight: FlightInfo;
  from: string;
  to: string;
  departure: string;
  arrival: string;
}

/**
 * Logistica del viaggio nella sezione «Piano» (#238) in stile Mercato: voli di andata e ritorno, alloggio (con
 * indicazioni e posizione sulla mappa, #178) e spostamenti dall'aeroporto. Ogni scheda apre la sua modale di
 * modifica (output). Presentazionale.
 */
@Component({
  selector: 'app-trip-plan-logistics',
  imports: [TranslatePipe, ButtonComponent, InteractiveMapComponent],
  templateUrl: './trip-plan-logistics.component.html',
  styleUrl: './trip-plan-logistics.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TripPlanLogisticsComponent {
  readonly trip = input.required<Trip>();
  /** `it-IT` o `en-GB`, per date e orari. */
  readonly locale = input('it-IT');

  readonly editFlights = output<void>();
  readonly editHotel = output<void>();
  readonly editTransfers = output<void>();

  protected readonly flights = computed<FlightView[]>(() => {
    const f = this.trip().flights;
    const locale = this.locale();
    const views: FlightView[] = [];
    for (const [direction, flight] of [['outbound', f?.outboundFlight], ['return', f?.returnFlight]] as const) {
      if (!flight || !hasFlightData(flight)) continue;
      views.push({
        direction,
        flight,
        from: airportCode(flight.departureAirport) || flight.departureCity || '',
        to: airportCode(flight.arrivalAirport) || flight.arrivalCity || '',
        departure: formatFlightTime(flight.departureDateTime, locale),
        arrival: formatFlightTime(flight.arrivalDateTime, locale)
      });
    }
    return views;
  });

  protected readonly hotel = computed(() => {
    const acc = this.trip().accommodation;
    return acc && (acc.name || acc.address) ? acc : null;
  });

  /** Check-in e check-out: le date dell'alloggio o, in mancanza, quelle del viaggio. */
  protected readonly checks = computed(() => {
    const t = this.trip();
    const acc = t.accommodation;
    const locale = this.locale();
    return {
      inDate: formatShortDate(acc?.checkInDate || t.startDate, locale),
      inTime: acc?.checkInTime ?? '',
      outDate: formatShortDate(acc?.checkOutDate || t.endDate, locale),
      outTime: acc?.checkOutTime ?? ''
    };
  });

  protected readonly hotelNavUrl = computed(() => {
    const acc = this.hotel();
    return acc ? getNavigationUrl(acc.name || '', acc.address || '') : '';
  });

  protected readonly hotelCenter = computed<[number, number] | null>(() => {
    const c = this.hotel()?.coordinates;
    return c ? [c.lat, c.lng] : null;
  });

  protected readonly hotelMapStops = computed<MapStopPoint[]>(() => {
    const acc = this.hotel();
    if (!acc?.coordinates) return [];
    return [{
      id: 'hotel_single',
      name: acc.name,
      category: 'hotel',
      lat: acc.coordinates.lat,
      lng: acc.coordinates.lng,
      address: acc.address
    }];
  });

  protected readonly transfers = computed(() => {
    const tr = this.trip().transfers;
    if (!tr) return null;
    const hasData = tr.recommendedOption || tr.estimatedDuration || tr.estimatedCost || tr.passDetails
      || tr.specialTickets || tr.instructions || tr.taxiVsUberAdvice;
    return hasData ? tr : null;
  });

  protected readonly transferIcon = computed(() => transferIcon(this.transfers()?.recommendedOption));
  protected readonly transferKey = computed(() => transferOptionKey(this.transfers()?.recommendedOption));
}

function hasFlightData(f: FlightInfo): boolean {
  return !!(f.airline || f.flightNumber || f.departureAirport || f.arrivalAirport || f.departureDateTime || f.bookingReference);
}
