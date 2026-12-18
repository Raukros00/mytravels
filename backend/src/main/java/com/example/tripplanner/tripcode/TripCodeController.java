package com.example.tripplanner.tripcode;

import com.example.tripplanner.model.Trip;
import com.example.tripplanner.model.User;
import com.example.tripplanner.security.GroupAccess;
import com.example.tripplanner.service.TripService;
import com.example.tripplanner.tripcode.dto.TripCodeDtos.JoinCodeResponse;
import com.example.tripplanner.tripcode.dto.TripCodeDtos.JoinResponse;
import com.example.tripplanner.tripcode.dto.TripCodeDtos.Preview;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Optional;

/**
 * Codici di viaggio (#206).
 * <ul>
 *   <li>Gestione ({@code /api/v1/trips/{tripId}/join-code}): lo legge ogni membro del gruppo del viaggio,
 *   lo generano e revocano solo gli admin (403 agli altri membri, 404 a chi non è nel gruppo).</li>
 *   <li>Uso ({@code /api/v1/trip-codes/{code}}): anteprima e ingresso per qualsiasi utente autenticato,
 *   con il limite di tentativi per utente e per codice.</li>
 * </ul>
 * Errori: {@code {"code": "TRIP_CODE_…", "message": "…"}} con {@code attemptsLeft} (codice errato o scaduto)
 * o {@code retryAfterSeconds} e l'header {@code Retry-After} (blocco).
 */
@RestController
public class TripCodeController {

    private final TripCodeService tripCodeService;
    private final TripService tripService;
    private final GroupAccess groupAccess;

    public TripCodeController(TripCodeService tripCodeService, TripService tripService, GroupAccess groupAccess) {
        this.tripCodeService = tripCodeService;
        this.tripService = tripService;
        this.groupAccess = groupAccess;
    }

    @GetMapping("/api/v1/trips/{tripId}/join-code")
    public ResponseEntity<JoinCodeResponse> current(@PathVariable String tripId, Authentication auth) {
        if (memberTrip(tripId, auth).isEmpty()) return ResponseEntity.status(HttpStatus.NOT_FOUND).build();
        return ResponseEntity.ok(tripCodeService.current(tripId));
    }

    /** Genera o rigenera il codice (il vecchio smette subito di funzionare). */
    @PostMapping("/api/v1/trips/{tripId}/join-code")
    public ResponseEntity<?> regenerate(@PathVariable String tripId, Authentication auth) {
        ResponseEntity<?> denied = requireAdmin(tripId, auth);
        if (denied != null) return denied;
        User me = groupAccess.currentUser(auth).orElseThrow();
        return ResponseEntity.status(HttpStatus.CREATED).body(tripCodeService.regenerate(tripId, me.getId()));
    }

    @DeleteMapping("/api/v1/trips/{tripId}/join-code")
    public ResponseEntity<?> revoke(@PathVariable String tripId, Authentication auth) {
        ResponseEntity<?> denied = requireAdmin(tripId, auth);
        if (denied != null) return denied;
        tripCodeService.revoke(tripId);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/api/v1/trip-codes/{code}")
    public ResponseEntity<Preview> preview(@PathVariable String code, Authentication auth) {
        Optional<User> me = groupAccess.currentUser(auth);
        if (me.isEmpty()) return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        return ResponseEntity.ok(tripCodeService.preview(code, me.get()));
    }

    /** 200 {@code status=member} se si è già nel gruppo, 201 {@code status=pending} con la richiesta inviata. */
    @PostMapping("/api/v1/trip-codes/{code}/join")
    public ResponseEntity<JoinResponse> join(@PathVariable String code, Authentication auth) {
        Optional<User> me = groupAccess.currentUser(auth);
        if (me.isEmpty()) return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        JoinResponse result = tripCodeService.join(code, me.get());
        return ResponseEntity.status("member".equals(result.status()) ? HttpStatus.OK : HttpStatus.CREATED).body(result);
    }

    @ExceptionHandler(TripCodeException.class)
    public ResponseEntity<Map<String, Object>> handle(TripCodeException e) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("code", e.getCode());
        body.put("message", e.getMessage());
        ResponseEntity.BodyBuilder response = ResponseEntity.status(e.getStatus());
        if (e.getRetryAfterSeconds() > 0) {
            body.put("retryAfterSeconds", e.getRetryAfterSeconds());
            response.header(HttpHeaders.RETRY_AFTER, String.valueOf(e.getRetryAfterSeconds()));
        }
        if (e.getAttemptsLeft() >= 0) body.put("attemptsLeft", e.getAttemptsLeft());
        return response.body(body);
    }

    /** Richiesta di accesso al gruppo non possibile (es. ingresso nel gruppo nel frattempo). */
    @ExceptionHandler(com.example.tripplanner.service.JoinRequestService.JoinRequestException.class)
    public ResponseEntity<Map<String, String>> handleJoin(com.example.tripplanner.service.JoinRequestService.JoinRequestException e) {
        return ResponseEntity.status(e.getStatus()).body(Map.of("message", e.getMessage()));
    }

    // ── Accesso (GroupAccess) ──────────────────────────────────────────────────────────────

    private Optional<Trip> memberTrip(String tripId, Authentication auth) {
        return tripService.getTrip(tripId).filter(t -> groupAccess.memberGroup(t.getGroupId(), auth).isPresent());
    }

    /** null se l'utente è admin del gruppo del viaggio; altrimenti 404 (non membro) o 403 (membro). */
    private ResponseEntity<?> requireAdmin(String tripId, Authentication auth) {
        Optional<Trip> trip = memberTrip(tripId, auth);
        if (trip.isEmpty()) return ResponseEntity.status(HttpStatus.NOT_FOUND).build();
        if (groupAccess.adminGroup(trip.get().getGroupId(), auth).isPresent()) return null;
        return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of(
                "code", "TRIP_CODE_ADMIN_ONLY",
                "message", "Solo gli amministratori del gruppo possono generare o revocare il codice del viaggio"));
    }
}
