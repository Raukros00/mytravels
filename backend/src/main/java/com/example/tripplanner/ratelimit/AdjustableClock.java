package com.example.tripplanner.ratelimit;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;

/**
 * Orologio di sistema con uno scarto regolabile. Lo scarto è sempre zero, tranne negli e2e che lo spostano
 * in avanti con l'endpoint di test (es. per veder scadere un codice di viaggio o finire un blocco, #206).
 */
public class AdjustableClock extends Clock {

    private volatile Duration offset = Duration.ZERO;

    public void setOffset(Duration offset) {
        this.offset = offset == null ? Duration.ZERO : offset;
    }

    @Override
    public ZoneId getZone() {
        return ZoneOffset.UTC;
    }

    @Override
    public Clock withZone(ZoneId zone) {
        return Clock.offset(Clock.system(zone), offset);
    }

    @Override
    public Instant instant() {
        return Instant.now().plus(offset);
    }
}
