package com.example.tripplanner.place;

import com.example.tripplanner.model.Trip;
import com.example.tripplanner.model.User;
import com.example.tripplanner.place.dto.PlaceStatusDtos.BookingRequest;
import com.example.tripplanner.place.dto.PlaceStatusDtos.GroupFoodStats;
import com.example.tripplanner.place.dto.PlaceStatusDtos.PlaceStatusView;
import com.example.tripplanner.place.dto.PlaceStatusDtos.TripPlacesStatus;
import com.example.tripplanner.security.GroupAccess;
import com.example.tripplanner.service.TripService;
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
 * «Prenotato» e «provato» sui posti del Food (#236). Solo per i membri del gruppo del viaggio (404 agli altri,
 * come le altre sotto-risorse del viaggio); possono segnarli tutti i membri.
 * <ul>
 *   <li>{@code PUT    /api/v1/trips/{tripId}/places-to-eat/{placeId}/booking} {@code {"people": 4}}</li>
 *   <li>{@code DELETE /api/v1/trips/{tripId}/places-to-eat/{placeId}/booking}</li>
 *   <li>{@code PUT    /api/v1/trips/{tripId}/places-to-eat/{placeId}/tried}</li>
 *   <li>{@code DELETE /api/v1/trips/{tripId}/places-to-eat/{placeId}/tried}</li>
 *   <li>{@code GET    /api/v1/trips/{tripId}/places-to-eat/status}: stato di tutti i posti e conteggi</li>
 *   <li>{@code GET    /api/v1/groups/{groupId}/food-stats}: viaggi e posti provati del gruppo</li>
 * </ul>
 * Errori: {@code {"code": "PLACE_…", "message": "…", "field": "…"}} (vedi {@link PlaceStatusException}).
 */
@RestController
public class PlaceStatusController {

    private final PlaceStatusService service;
    private final TripService tripService;
    private final GroupAccess groupAccess;

    public PlaceStatusController(PlaceStatusService service, TripService tripService, GroupAccess groupAccess) {
        this.service = service;
        this.tripService = tripService;
        this.groupAccess = groupAccess;
    }

    @PutMapping("/api/v1/trips/{tripId}/places-to-eat/{placeId}/booking")
    public ResponseEntity<PlaceStatusView> book(@PathVariable String tripId, @PathVariable String placeId,
                                                @RequestBody(required = false) BookingRequest body,
                                                Authentication auth) {
        return asMember(tripId, auth, me -> service.book(tripId, placeId, me.getId(), body == null ? null : body.people()));
    }

    @DeleteMapping("/api/v1/trips/{tripId}/places-to-eat/{placeId}/booking")
    public ResponseEntity<PlaceStatusView> unbook(@PathVariable String tripId, @PathVariable String placeId,
                                                  Authentication auth) {
        return asMember(tripId, auth, me -> service.unbook(tripId, placeId));
    }

    @PutMapping("/api/v1/trips/{tripId}/places-to-eat/{placeId}/tried")
    public ResponseEntity<PlaceStatusView> markTried(@PathVariable String tripId, @PathVariable String placeId,
                                                     Authentication auth) {
        return asMember(tripId, auth, me -> service.markTried(tripId, placeId));
    }

    @DeleteMapping("/api/v1/trips/{tripId}/places-to-eat/{placeId}/tried")
    public ResponseEntity<PlaceStatusView> unmarkTried(@PathVariable String tripId, @PathVariable String placeId,
                                                       Authentication auth) {
        return asMember(tripId, auth, me -> service.unmarkTried(tripId, placeId));
    }

    @GetMapping("/api/v1/trips/{tripId}/places-to-eat/status")
    public ResponseEntity<TripPlacesStatus> tripStatus(@PathVariable String tripId, Authentication auth) {
        return asMember(tripId, auth, me -> service.tripStatus(tripId));
    }

    @GetMapping("/api/v1/groups/{groupId}/food-stats")
    public ResponseEntity<GroupFoodStats> groupStats(@PathVariable String groupId, Authentication auth) {
        if (groupAccess.memberGroup(groupId, auth).isEmpty()) return ResponseEntity.status(HttpStatus.NOT_FOUND).build();
        return ResponseEntity.ok(service.groupStats(groupId));
    }

    // ── Errori ───────────────────────────────────────────────────────────────────────────────

    @ExceptionHandler(PlaceStatusException.class)
    public ResponseEntity<Map<String, Object>> handle(PlaceStatusException e) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("code", e.getCode());
        body.put("message", e.getMessage());
        if (e.getField() != null) body.put("field", e.getField());
        return ResponseEntity.status(e.getStatus()).body(body);
    }

    /** JSON malformato o di tipo sbagliato (es. {@code "people": "quattro"}): 400, non 500. */
    @ExceptionHandler(HttpMessageNotReadableException.class)
    public ResponseEntity<Map<String, Object>> handleUnreadable(HttpMessageNotReadableException e) {
        return ResponseEntity.badRequest().body(Map.of("code", PlaceStatusException.INVALID, "message", "Richiesta non valida."));
    }

    // ── Accesso (GroupAccess) ────────────────────────────────────────────────────────────────

    /** Esegue {@code action} solo se l'utente è membro del gruppo del viaggio; altrimenti 404 senza corpo. */
    private <T> ResponseEntity<T> asMember(String tripId, Authentication auth, Function<User, T> action) {
        Optional<User> me = groupAccess.currentUser(auth);
        if (me.isEmpty()) return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        boolean member = tripService.getTrip(tripId)
                .map(Trip::getGroupId)
                .flatMap(groupId -> groupAccess.memberGroup(groupId, auth))
                .isPresent();
        if (!member) return ResponseEntity.status(HttpStatus.NOT_FOUND).build();
        return ResponseEntity.ok(action.apply(me.get()));
    }
}
