package com.example.tripplanner.proposal.model;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.IdClass;
import jakarta.persistence.Table;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.EqualsAndHashCode;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.io.Serializable;
import java.time.Instant;

/** Voto di un utente su un tipo di opzione (#201): al massimo uno per (proposta, tipo, utente). */
@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
@Entity
@Table(name = "trip_proposal_votes")
@IdClass(ProposalVote.Key.class)
public class ProposalVote {

    @Id
    @Column(name = "trip_id")
    private String tripId;

    @Id
    @Column(length = 16)
    private String kind;

    @Id
    @Column(name = "user_id")
    private String userId;

    @Column(name = "option_id", nullable = false)
    private String optionId;

    @Column(name = "voted_at", nullable = false)
    private Instant votedAt;

    @NoArgsConstructor
    @AllArgsConstructor
    @EqualsAndHashCode
    public static class Key implements Serializable {
        private String tripId;
        private String kind;
        private String userId;
    }
}
