package com.example.tripplanner.proposal;

import com.example.tripplanner.proposal.model.ProposalVote;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public interface ProposalVoteRepository extends JpaRepository<ProposalVote, ProposalVote.Key> {

    List<ProposalVote> findByTripId(String tripId);
}
