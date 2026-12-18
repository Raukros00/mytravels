package com.example.tripplanner.proposal.model;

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

/**
 * Votazione di una proposta di viaggio (#201): il viaggio con {@code decision = proposal} è la proposta,
 * qui ci sono lo stato del voto, la scadenza e le opzioni vincenti. Una riga per viaggio.
 */
@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
@Entity
@Table(name = "trip_proposals")
public class TripProposal {

    public static final String OPEN = "open";
    /** Chiusa con un pareggio: sceglie chi ha creato la proposta (o la riapre). */
    public static final String CLOSED = "closed";
    /** C'è una meta e ci sono date vincenti: si può creare il viaggio. */
    public static final String DECIDED = "decided";

    public static final String REASON_DEADLINE = "deadline";
    public static final String REASON_MANUAL = "manual";
    public static final String REASON_MAJORITY = "majority";

    @Id
    @Column(name = "trip_id")
    private String tripId;

    @Column(nullable = false, length = 16)
    private String status;

    /** Null solo per le proposte nate prima del voto per opzione: nessuna chiusura automatica. */
    private Instant deadline;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    @Column(name = "closed_at")
    private Instant closedAt;

    @Column(name = "closed_reason", length = 16)
    private String closedReason;

    @Column(name = "winner_destination_id")
    private String winnerDestinationId;

    @Column(name = "winner_dates_id")
    private String winnerDatesId;

    @Column(name = "last_reminder_at")
    private Instant lastReminderAt;

    public boolean isOpen() {
        return OPEN.equals(status);
    }

    /** Aperta con la scadenza raggiunta: va chiusa. */
    public boolean isDue(Instant now) {
        return isOpen() && deadline != null && !now.isBefore(deadline);
    }

    public String winnerOf(String kind) {
        return ProposalOption.DESTINATION.equals(kind) ? winnerDestinationId : winnerDatesId;
    }

    public void setWinner(String kind, String optionId) {
        if (ProposalOption.DESTINATION.equals(kind)) winnerDestinationId = optionId;
        else winnerDatesId = optionId;
    }
}
