package com.example.tripplanner.proposal;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.time.Duration;
import java.util.Map;

/**
 * Solo per i test e2e: esiste unicamente con {@code proposals.test-endpoint=true}
 * (PROPOSALS_TEST_ENDPOINT nel docker-compose.e2e.yml), mai in test/produzione. Sotto /api/v1: serve un utente ADMIN.
 * Sposta l'orologio delle votazioni (per veder passare la scadenza senza aspettare) ed esegue subito il job di chiusura.
 */
@RestController
@RequestMapping("/api/v1/test/proposals")
@ConditionalOnProperty(name = "proposals.test-endpoint", havingValue = "true")
public class ProposalTestController {

    private final ProposalClock clock;
    private final ProposalCloser closer;

    public ProposalTestController(ProposalClock clock, ProposalCloser closer) {
        this.clock = clock;
        this.closer = closer;
    }

    /** Body: {"offsetSeconds": 7200}: l'orologio delle votazioni va avanti di 2 ore. */
    @PutMapping("/clock")
    public ResponseEntity<Void> moveClock(@RequestBody Map<String, Long> body, Authentication auth) {
        if (!isAdmin(auth)) return ResponseEntity.status(403).build();
        Long seconds = body == null ? null : body.get("offsetSeconds");
        if (seconds == null) return ResponseEntity.badRequest().build();
        clock.setOffset(Duration.ofSeconds(seconds));
        return ResponseEntity.noContent().build();
    }

    /** Riporta l'orologio all'ora reale. */
    @DeleteMapping("/clock")
    public ResponseEntity<Void> resetClock(Authentication auth) {
        if (!isAdmin(auth)) return ResponseEntity.status(403).build();
        clock.setOffset(Duration.ZERO);
        return ResponseEntity.noContent().build();
    }

    /** Esegue subito il job di chiusura. Risposta: {"closed": n}. */
    @PostMapping("/close-due")
    public ResponseEntity<Map<String, Integer>> closeDue(Authentication auth) {
        if (!isAdmin(auth)) return ResponseEntity.status(403).build();
        return ResponseEntity.ok(Map.of("closed", closer.run()));
    }

    private static boolean isAdmin(Authentication auth) {
        return auth != null && auth.getAuthorities().stream().anyMatch(a -> a.getAuthority().endsWith("ADMIN"));
    }
}
