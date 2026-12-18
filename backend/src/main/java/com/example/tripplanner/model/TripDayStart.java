package com.example.tripplanner.model;

import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.persistence.*;
import lombok.*;

/**
 * Punto di partenza di una giornata dell'itinerario (#181): un luogo qualsiasi (casa, aeroporto, hotel…)
 * condiviso dal gruppo, con il mezzo per arrivare alla prima tappa. Al massimo uno per giorno.
 */
@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
@EqualsAndHashCode(onlyExplicitlyIncluded = true)
@Entity
@Table(name = "trip_day_starts",
       uniqueConstraints = @UniqueConstraint(name = "uq_trip_day_starts_day", columnNames = {"trip_id", "day"}))
public class TripDayStart {

    /** Mezzi per arrivare alla prima tappa: stessi nomi del parametro travelmode di Google Maps. */
    public static final java.util.Set<String> TRAVEL_MODES = java.util.Set.of("driving", "transit", "walking");

    @Id
    @EqualsAndHashCode.Include
    private String id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "trip_id", nullable = false, insertable = false, updatable = false)
    @JsonIgnore
    private Trip trip;

    @Column(name = "trip_id", nullable = false)
    private String tripId;

    /** Giorno dell'itinerario (1 = primo giorno). */
    @Column(nullable = false)
    private Integer day;

    private String name;

    @Column(columnDefinition = "text")
    private String address;

    @Embedded
    private GeoPoint coordinates;

    /** 'driving' | 'transit' | 'walking' */
    @Column(name = "travel_mode", nullable = false, length = 16)
    private String travelMode;
}
