package com.example.tripplanner.place.dto;

import java.time.Instant;
import java.util.List;

/** Richieste e risposte di «prenotato» e «provato» sui posti del Food (#236). */
public final class PlaceStatusDtos {

    private PlaceStatusDtos() {
    }

    /** Corpo di {@code PUT …/booking}: per quante persone (1–99). */
    public record BookingRequest(Integer people) {
    }

    /**
     * Stato di un posto.
     *
     * @param booked        prenotato ({@code bookedFor} non nullo)
     * @param bookedFor     per quante persone («prenotato per 4»)
     * @param bookedBy      id di chi l'ha segnato
     * @param visited       tappa fatta nell'itinerario (is_visited)
     * @param tried         provato: tappa fatta oppure segnato a mano
     * @param triedManually provato segnato a mano (si toglie con DELETE …/tried)
     * @param addedBy       id di chi ha aggiunto il posto (null per i posti creati prima di #236)
     */
    public record PlaceStatusView(String placeId, String tripId, boolean booked, Integer bookedFor, String bookedBy,
                                  Instant bookedAt, boolean visited, boolean tried, boolean triedManually,
                                  Instant triedAt, String addedBy) {
    }

    /** Stato di tutti i posti del viaggio, con i conteggi per i filtri del Food. */
    public record TripPlacesStatus(String tripId, int total, int booked, int tried, List<PlaceStatusView> places) {
    }

    /** Conteggi del gruppo (sezione Gruppo: «6 viaggi · 61 posti provati»); solo i viaggi confermati. */
    public record GroupFoodStats(String groupId, int trips, int triedPlaces, int bookedPlaces) {
    }
}
