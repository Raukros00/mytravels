package com.example.tripplanner.model;

import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.persistence.*;
import lombok.*;

@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
@EqualsAndHashCode(onlyExplicitlyIncluded = true)
@Entity
@Table(name = "trip_places_to_eat")
public class TripPlaceToEat {

    @Id
    @EqualsAndHashCode.Include
    private String id;

    /** Owning side of the FK — not serialized. */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "trip_id", nullable = false, insertable = false, updatable = false)
    @JsonIgnore
    private Trip trip;

    /** Scalar column so JSON still has "tripId". */
    @Column(name = "trip_id", nullable = false)
    private String tripId;

    private String name;

    /** 'lunch' | 'dinner' | 'snack' | 'breakfast' | 'aperitivo' */
    private String category;

    /** '€' | '€€' | '€€€' | '€€€€' */
    @Column(name = "price_range") private String priceRange;

    @Column(columnDefinition = "text")
    private String address;

    @Embedded
    private GeoPoint coordinates;

    @Column(columnDefinition = "text") private String specialties;
    @Column(name = "booking_required") private Boolean bookingRequired;
    @Column(name = "opening_hours")    private String openingHours;
    @Column(name = "closing_days")     private String closingDays;
    @Column(columnDefinition = "text") private String notes;
    @Column(name = "assigned_day")     private Integer assignedDay;
    @Column(name = "assigned_meal")    private String assignedMeal;
    @Column(name = "time_slot")        private String timeSlot;
    @Column(name = "is_visited")       private Boolean isVisited;

    /** Saltata durante il viaggio (#103): non fatta, da recuperare in un altro giorno (#112). */
    @Column(name = "is_skipped", nullable = false)
    @Builder.Default
    private Boolean isSkipped = false;

    /** Orari strutturati 'HH:mm' (facoltativi; la fine solo dopo l'inizio). {@code timeSlot} resta come testo libero. */
    @Column(name = "start_time") private String startTime;
    @Column(name = "end_time")   private String endTime;

    /** Posizione nella giornata decisa dall'utente; null = posizionata in base all'orario. */
    @Column(name = "day_order")  private Integer dayOrder;

    // ── Prenotato e provato (#236) ───────────────────────────────────────────────────────────
    // Si cambiano solo con gli endpoint dedicati (PlaceStatusService, UPDATE atomici): il PUT del posto e quello
    // del viaggio non li scrivono (updatable = false), così una modifica del posto non cancella una prenotazione
    // salvata nel frattempo da un altro membro.

    /** Per quante persone è prenotato; null = non prenotato. */
    @Column(name = "booked_for", insertable = false, updatable = false) private Integer bookedFor;
    @Column(name = "booked_by", insertable = false, updatable = false)  private String bookedBy;
    @Column(name = "booked_at", insertable = false, updatable = false)  private java.time.Instant bookedAt;

    /** Provato segnato a mano; «provato» vale anche quando la tappa è fatta (vedi {@link #isTried()}). */
    @Column(name = "tried_manually", insertable = false, updatable = false)
    @Builder.Default
    private Boolean triedManually = false;
    @Column(name = "tried_at", insertable = false, updatable = false) private java.time.Instant triedAt;

    /** Chi ha aggiunto il posto (utente autenticato alla creazione); non si modifica. */
    @Column(name = "added_by", updatable = false) private String addedBy;

    /** Provato: tappa fatta nell'itinerario oppure segnato a mano (#236). Solo in lettura nel JSON. */
    @com.fasterxml.jackson.annotation.JsonProperty(value = "tried", access = com.fasterxml.jackson.annotation.JsonProperty.Access.READ_ONLY)
    public boolean isTried() {
        return Boolean.TRUE.equals(isVisited) || Boolean.TRUE.equals(triedManually);
    }
}
