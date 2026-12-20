package com.example.tripplanner.poll;

import com.example.tripplanner.poll.model.PollVote;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Collection;
import java.util.List;

public interface PollVoteRepository extends JpaRepository<PollVote, PollVote.Key> {

    List<PollVote> findByPollId(String pollId);

    List<PollVote> findByPollIdIn(Collection<String> pollIds);
}
