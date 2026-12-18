package com.example.tripplanner.tripcode.model;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.Instant;

/** Codice per entrare in un viaggio (#206): uno per viaggio, rigenerarlo sostituisce il precedente. */
@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
@Entity
@Table(name = "trip_join_codes")
public class TripJoinCode {

    @Id
    @Column(name = "trip_id")
    private String tripId;

    @Column(nullable = false, unique = true, length = 16)
    private String code;

    /** Id dell'utente (admin del gruppo) che ha generato il codice: è "chi invita" nell'anteprima. */
    @Column(name = "created_by", nullable = false)
    private String createdBy;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    @Column(name = "expires_at", nullable = false)
    private Instant expiresAt;

    public boolean isExpired(Instant now) {
        return !now.isBefore(expiresAt);
    }
}
