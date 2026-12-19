package com.example.tripplanner.tripteam;

import com.example.tripplanner.model.Group;
import com.example.tripplanner.model.Trip;
import com.example.tripplanner.model.User;
import com.example.tripplanner.security.GroupAccess;
import com.example.tripplanner.service.TripService;
import com.example.tripplanner.tripteam.dto.TripTeamDtos.CrewView;
import com.example.tripplanner.tripteam.dto.TripTeamDtos.RulesView;
import com.example.tripplanner.tripteam.dto.TripTeamDtos.UpdateRulesRequest;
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
 * Ruoli e regole del viaggio (#237). Solo per i membri del gruppo del viaggio (404 senza corpo agli altri).
 * <ul>
 *   <li>{@code GET /api/v1/trips/{tripId}/crew}: membri con i ruoli ricavati e i contatori</li>
 *   <li>{@code GET /api/v1/trips/{tripId}/rules}: regole del viaggio (i default se mai modificate)</li>
 *   <li>{@code PUT /api/v1/trips/{tripId}/rules}: aggiorna i campi inviati (admin del gruppo o organizzatore)</li>
 * </ul>
 */
@RestController
@RequestMapping("/api/v1/trips/{tripId}")
public class TripTeamController {

    private final TripTeamService service;
    private final TripService tripService;
    private final GroupAccess groupAccess;

    public TripTeamController(TripTeamService service, TripService tripService, GroupAccess groupAccess) {
        this.service = service;
        this.tripService = tripService;
        this.groupAccess = groupAccess;
    }

    @GetMapping("/crew")
    public ResponseEntity<CrewView> crew(@PathVariable String tripId, Authentication auth) {
        return run(tripId, auth, a -> service.crew(a.trip, a.group));
    }

    @GetMapping("/rules")
    public ResponseEntity<RulesView> rules(@PathVariable String tripId, Authentication auth) {
        return run(tripId, auth, a -> service.rulesView(a.trip, a.group, a.me));
    }

    @PutMapping("/rules")
    public ResponseEntity<RulesView> updateRules(@PathVariable String tripId,
                                                 @RequestBody(required = false) UpdateRulesRequest body,
                                                 Authentication auth) {
        return run(tripId, auth, a -> service.updateRules(a.trip, a.group, a.me, body));
    }

    @ExceptionHandler(TripTeamException.class)
    public ResponseEntity<Map<String, Object>> handle(TripTeamException e) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("code", e.getCode());
        body.put("message", e.getMessage());
        if (e.getField() != null) body.put("field", e.getField());
        return ResponseEntity.status(e.getStatus()).body(body);
    }

    @ExceptionHandler(HttpMessageNotReadableException.class)
    public ResponseEntity<Map<String, Object>> handleUnreadable(HttpMessageNotReadableException e) {
        return ResponseEntity.badRequest().body(Map.of("code", TripTeamException.INVALID, "message", "Richiesta non valida."));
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
