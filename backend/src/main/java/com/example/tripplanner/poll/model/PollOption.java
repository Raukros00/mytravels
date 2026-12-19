package com.example.tripplanner.poll.model;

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

/** Opzione di un voto (#235): un posto del Food (pasto) o un testo (sondaggio). */
@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
@Entity
@Table(name = "trip_poll_options")
public class PollOption {

    @Id
    private String id;

    @Column(name = "poll_id", nullable = false)
    private String pollId;

    @Column(nullable = false)
    private Integer position;

    private String label;

    @Column(name = "place_id")
    private String placeId;

    @Column(name = "proposed_by", nullable = false)
    private String proposedBy;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;
}
