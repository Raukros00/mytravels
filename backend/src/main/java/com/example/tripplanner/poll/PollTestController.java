package com.example.tripplanner.poll;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Solo per i test e2e, con la stessa proprietà delle proposte ({@code proposals.test-endpoint=true}, mai in
 * test/produzione); serve un utente ADMIN. L'orologio si sposta con {@code PUT /api/v1/test/proposals/clock}.
 */
@RestController
@RequestMapping("/api/v1/test/polls")
@ConditionalOnProperty(name = "proposals.test-endpoint", havingValue = "true")
public class PollTestController {

    private final PollCloser closer;

    public PollTestController(PollCloser closer) {
        this.closer = closer;
    }

    /** Esegue subito il job dei voti del viaggio. Risposta: {@code {"closed": n, "warned": m}}. */
    @PostMapping("/run")
    public ResponseEntity<PollCloser.Result> run(Authentication auth) {
        boolean admin = auth != null && auth.getAuthorities().stream().anyMatch(a -> a.getAuthority().endsWith("ADMIN"));
        if (!admin) return ResponseEntity.status(403).build();
        return ResponseEntity.ok(closer.run());
    }
}
