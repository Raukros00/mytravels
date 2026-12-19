package com.example.tripplanner.tripteam.model;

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

/** Regole del viaggio (#237); senza riga valgono i default (vedi {@code TripTeamService.DEFAULTS}). */
@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
@Entity
@Table(name = "trip_rules")
public class TripRules {

    @Id
    @Column(name = "trip_id")
    private String tripId;

    @Column(name = "split_equally", nullable = false)
    private Boolean splitEqually;

    @Column(name = "auto_close_votes", nullable = false)
    private Boolean autoCloseVotes;

    @Column(name = "auto_close_hours", nullable = false)
    private Integer autoCloseHours;

    @Column(name = "notify_on_proposals", nullable = false)
    private Boolean notifyOnProposals;

    @Column(name = "updated_by")
    private String updatedBy;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;
}
