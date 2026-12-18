package com.example.tripplanner.proposal;

import com.example.tripplanner.proposal.model.ProposalOption;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public interface ProposalOptionRepository extends JpaRepository<ProposalOption, String> {

    List<ProposalOption> findByTripIdOrderByPositionAsc(String tripId);
}
