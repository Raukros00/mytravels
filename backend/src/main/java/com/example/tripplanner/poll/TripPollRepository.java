package com.example.tripplanner.poll;

import com.example.tripplanner.poll.model.TripPoll;
import org.springframework.data.jpa.repository.JpaRepository;

import java.time.Instant;
import java.util.List;

public interface TripPollRepository extends JpaRepository<TripPoll, String> {

    List<TripPoll> findByTripIdOrderByCreatedAtAsc(String tripId);

    /** Voti aperti con la scadenza raggiunta. */
    List<TripPoll> findByStatusAndDeadlineLessThanEqual(String status, Instant now);

    /** Voti aperti che scadono entro {@code until} senza il promemoria automatico. */
    List<TripPoll> findByStatusAndDueSoonNotifiedAtIsNullAndDeadlineLessThanEqual(String status, Instant until);

    boolean existsByTripIdAndKindAndDayAndMealAndStatus(String tripId, String kind, Integer day, String meal, String status);
}
