package com.example.tripplanner.repository;

import com.example.tripplanner.model.TripDayStart;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.Optional;

@Repository
public interface TripDayStartRepository extends JpaRepository<TripDayStart, String> {
    Optional<TripDayStart> findByTripIdAndDay(String tripId, Integer day);
}
