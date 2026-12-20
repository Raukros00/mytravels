/** «Prenotato» e «provato» dei posti del Food (#236): stessi campi del `PlaceStatusView` del server. */
export interface PlaceStatus {
  placeId: string;
  tripId: string;
  booked: boolean;
  /** Per quante persone («prenotato per 4»). */
  bookedFor: number | null;
  bookedBy: string | null;
  bookedAt: string | null;
  /** Tappa fatta nell'itinerario. */
  visited: boolean;
  /** Provato: tappa fatta oppure segnato a mano. */
  tried: boolean;
  /** Segnato a mano (si può togliere; quello da tappa fatta no). */
  triedManually: boolean;
  triedAt: string | null;
  /** Chi ha aggiunto il posto (null per i posti creati prima di #236). */
  addedBy: string | null;
}

export interface TripPlacesStatus {
  tripId: string;
  total: number;
  booked: number;
  tried: number;
  places: PlaceStatus[];
}
