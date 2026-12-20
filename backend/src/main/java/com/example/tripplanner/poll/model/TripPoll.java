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
import java.util.Set;

/** Voto dentro il viaggio (#235): posti del pasto ({@code meal}) o sondaggio libero ({@code poll}). */
@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
@Entity
@Table(name = "trip_polls")
public class TripPoll {

    public static final String MEAL = "meal";
    public static final String POLL = "poll";
    public static final Set<String> KINDS = Set.of(MEAL, POLL);

    public static final String OPEN = "open";
    /** Chiuso con un pareggio (o senza opzioni): sceglie chi l'ha creato, o lo riapre. */
    public static final String CLOSED = "closed";
    public static final String DECIDED = "decided";

    public static final String REASON_DEADLINE = "deadline";
    public static final String REASON_MANUAL = "manual";

    @Id
    private String id;

    @Column(name = "trip_id", nullable = false)
    private String tripId;

    @Column(nullable = false, length = 16)
    private String kind;

    @Column(nullable = false)
    private String title;

    private Integer day;

    @Column(length = 16)
    private String meal;

    @Column(name = "start_time", length = 5)
    private String startTime;

    @Column(nullable = false, length = 16)
    private String status;

    @Column(nullable = false)
    private Instant deadline;

    @Column(name = "created_by", nullable = false)
    private String createdBy;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    @Column(name = "closed_at")
    private Instant closedAt;

    @Column(name = "closed_reason", length = 16)
    private String closedReason;

    @Column(name = "winner_option_id")
    private String winnerOptionId;

    @Column(name = "last_reminder_at")
    private Instant lastReminderAt;

    @Column(name = "due_soon_notified_at")
    private Instant dueSoonNotifiedAt;

    public boolean isOpen() {
        return OPEN.equals(status);
    }

    public boolean isDue(Instant now) {
        return isOpen() && !now.isBefore(deadline);
    }

    public boolean isMeal() {
        return MEAL.equals(kind);
    }
}
