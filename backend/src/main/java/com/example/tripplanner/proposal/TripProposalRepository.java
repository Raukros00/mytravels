package com.example.tripplanner.proposal;

import com.example.tripplanner.proposal.model.TripProposal;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.time.Instant;
import java.util.List;

@Repository
public interface TripProposalRepository extends JpaRepository<TripProposal, String> {

    /** Votazioni aperte con la scadenza raggiunta (il job le chiude una per una, ricontrollando sotto lock). */
    @Query("select p.tripId from TripProposal p where p.status = 'open' and p.deadline is not null and p.deadline <= :now")
    List<String> findDueIds(@Param("now") Instant now);
}
