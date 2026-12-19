package com.example.tripplanner.proposal;

import com.example.tripplanner.ratelimit.AdjustableClock;
import org.springframework.stereotype.Component;

/**
 * Orologio delle votazioni (#201): quello di sistema, spostato in avanti solo dagli e2e con
 * {@code PUT /api/v1/test/proposals/clock} (stesso meccanismo dell'orologio dei codici di viaggio, #206).
 */
@Component
public class ProposalClock extends AdjustableClock {
}
