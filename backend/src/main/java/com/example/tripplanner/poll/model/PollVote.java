package com.example.tripplanner.poll.model;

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

/** Voto di un utente (#235): al massimo uno per (voto, utente). */
@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
@Entity
@Table(name = "trip_poll_votes")
@IdClass(PollVote.Key.class)
public class PollVote {

    @Id
    @Column(name = "poll_id")
    private String pollId;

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
        private String pollId;
        private String userId;
    }
}
