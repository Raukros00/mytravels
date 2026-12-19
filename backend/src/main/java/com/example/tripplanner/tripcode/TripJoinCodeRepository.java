package com.example.tripplanner.tripcode;

import com.example.tripplanner.tripcode.model.TripJoinCode;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.Optional;

@Repository
public interface TripJoinCodeRepository extends JpaRepository<TripJoinCode, String> {

    Optional<TripJoinCode> findByCode(String code);

    boolean existsByCode(String code);
}
