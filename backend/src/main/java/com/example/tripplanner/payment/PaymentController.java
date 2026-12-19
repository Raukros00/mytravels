package com.example.tripplanner.payment;

import com.example.tripplanner.model.Group;
import com.example.tripplanner.model.Trip;
import com.example.tripplanner.model.User;
import com.example.tripplanner.payment.dto.PaymentDtos.BalancesView;
import com.example.tripplanner.payment.dto.PaymentDtos.RemindAllResult;
import com.example.tripplanner.payment.dto.PaymentDtos.RemindRequest;
import com.example.tripplanner.payment.dto.PaymentDtos.RemindResult;
import com.example.tripplanner.security.GroupAccess;
import com.example.tripplanner.service.TripService;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Optional;
import java.util.function.Function;

/**
 * Saldi e promemoria di pagamento (#237). Solo per i membri del gruppo del viaggio (404 senza corpo agli altri).
 * <ul>
 *   <li>{@code GET  /api/v1/trips/{tripId}/balances}: conti del viaggio e debiti semplificati</li>
 *   <li>{@code POST /api/v1/trips/{tripId}/balances/remind} {@code {"debtorId": "…"}}: «Ricorda»</li>
 *   <li>{@code POST /api/v1/trips/{tripId}/balances/remind-all}: «Chiedi i soldi»</li>
 * </ul>
 * Errori {@code {"code": "PAYMENT_…", "message": "…", "field": "…"}}; sul 429 {@code retryAfterSeconds} e
 * l'header {@code Retry-After}.
 */
@RestController
@RequestMapping("/api/v1/trips/{tripId}/balances")
public class PaymentController {

    private final PaymentService service;
    private final TripService tripService;
    private final GroupAccess groupAccess;

    public PaymentController(PaymentService service, TripService tripService, GroupAccess groupAccess) {
        this.service = service;
        this.tripService = tripService;
        this.groupAccess = groupAccess;
    }

    @GetMapping
    public ResponseEntity<BalancesView> balances(@PathVariable String tripId, Authentication auth) {
        return run(tripId, auth, a -> service.balances(a.trip, a.group, a.me));
    }

    @PostMapping("/remind")
    public ResponseEntity<RemindResult> remind(@PathVariable String tripId, @RequestBody(required = false) RemindRequest body,
                                               Authentication auth) {
        return run(tripId, auth, a -> service.remind(a.trip, a.group, a.me, body == null ? null : body.debtorId()));
    }

    @PostMapping("/remind-all")
    public ResponseEntity<RemindAllResult> remindAll(@PathVariable String tripId, Authentication auth) {
        return run(tripId, auth, a -> service.remindAll(a.trip, a.group, a.me));
    }

    @ExceptionHandler(PaymentException.class)
    public ResponseEntity<Map<String, Object>> handle(PaymentException e) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("code", e.getCode());
        body.put("message", e.getMessage());
        if (e.getField() != null) body.put("field", e.getField());
        ResponseEntity.BodyBuilder response = ResponseEntity.status(e.getStatus());
        if (e.getRetryAfterSeconds() > 0) {
            body.put("retryAfterSeconds", e.getRetryAfterSeconds());
            response.header(HttpHeaders.RETRY_AFTER, String.valueOf(e.getRetryAfterSeconds()));
        }
        return response.body(body);
    }

    @ExceptionHandler(HttpMessageNotReadableException.class)
    public ResponseEntity<Map<String, Object>> handleUnreadable(HttpMessageNotReadableException e) {
        return ResponseEntity.badRequest().body(Map.of("code", PaymentException.INVALID, "message", "Richiesta non valida."));
    }

    private record Access(User me, Group group, Trip trip) {
    }

    private <T> ResponseEntity<T> run(String tripId, Authentication auth, Function<Access, T> action) {
        Optional<User> me = groupAccess.currentUser(auth);
        if (me.isEmpty()) return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        Optional<Access> a = tripService.getTrip(tripId)
                .flatMap(trip -> groupAccess.memberGroup(trip.getGroupId(), auth).map(g -> new Access(me.get(), g, trip)));
        return a.map(x -> ResponseEntity.ok(action.apply(x))).orElseGet(() -> ResponseEntity.status(HttpStatus.NOT_FOUND).build());
    }
}
