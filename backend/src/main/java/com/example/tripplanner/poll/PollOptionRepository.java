package com.example.tripplanner.poll;

import com.example.tripplanner.poll.model.PollOption;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Collection;
import java.util.List;

public interface PollOptionRepository extends JpaRepository<PollOption, String> {

    List<PollOption> findByPollIdOrderByPositionAscCreatedAtAsc(String pollId);

    List<PollOption> findByPollIdInOrderByPositionAscCreatedAtAsc(Collection<String> pollIds);
}
