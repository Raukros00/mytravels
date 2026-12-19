package com.example.tripplanner.poll;

import com.example.tripplanner.model.Group;
import com.example.tripplanner.model.Trip;
import com.example.tripplanner.model.User;
import com.example.tripplanner.poll.dto.PollDtos.ChooseRequest;
import com.example.tripplanner.poll.dto.PollDtos.CreatePollRequest;
import com.example.tripplanner.poll.dto.PollDtos.OptionRequest;
import com.example.tripplanner.poll.dto.PollDtos.PollList;
import com.example.tripplanner.poll.dto.PollDtos.PollView;
import com.example.tripplanner.poll.dto.PollDtos.RemindResponse;
import com.example.tripplanner.poll.dto.PollDtos.ReopenRequest;
import com.example.tripplanner.poll.dto.PollDtos.VoteRequest;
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
 * Voti dentro il viaggio (#235): posti del pasto e sondaggi, sotto {@code /api/v1/trips/{tripId}/polls}.
 * Solo per i membri del gruppo del viaggio (404 senza corpo agli altri, come per i viaggi, #76). Votano, propongono
 * opzioni e chiedono il promemoria tutti i membri; chiudere, riaprire, scegliere ed eliminare spettano a chi ha creato
 * il voto (403 {@code POLL_AUTHOR_ONLY}). Errori: {@code {"code": "POLL_…", "message": "…", "field": "…"}}
 * (vedi {@link PollException}); {@code retryAfterSeconds} e l'header {@code Retry-After} sul promemoria ravvicinato.
 */
@RestController
@RequestMapping("/api/v1/trips/{tripId}/polls")
public class PollController {

    private final PollService pollService;
    private final TripService tripService;
    private final GroupAccess groupAccess;

    public PollController(PollService pollService, TripService tripService, GroupAccess groupAccess) {
        this.pollService = pollService;
        this.tripService = tripService;
        this.groupAccess = groupAccess;
    }

    @PostMapping
    public ResponseEntity<PollView> create(@PathVariable String tripId, @RequestBody(required = false) CreatePollRequest body,
                                           Authentication auth) {
        Access a = access(tripId, auth);
        if (a == null) return notFound();
        return ResponseEntity.status(HttpStatus.CREATED).body(pollService.create(a.trip, a.group, a.me, body));
    }

    /** {@code ?status=open|closed|all} (default all). */
    @GetMapping
    public ResponseEntity<PollList> list(@PathVariable String tripId, @RequestParam(required = false) String status,
                                         Authentication auth) {
        return run(tripId, auth, a -> pollService.list(a.trip, a.group, a.me, status));
    }

    @GetMapping("/{pollId}")
    public ResponseEntity<PollView> get(@PathVariable String tripId, @PathVariable String pollId, Authentication auth) {
        return run(tripId, auth, a -> pollService.get(a.trip, a.group, a.me, pollId));
    }

    /** Body {@code {"optionId": "pollopt_…"}}: sostituisce il voto precedente. */
    @PutMapping("/{pollId}/vote")
    public ResponseEntity<PollView> vote(@PathVariable String tripId, @PathVariable String pollId,
                                         @RequestBody(required = false) VoteRequest body, Authentication auth) {
        return run(tripId, auth, a -> pollService.vote(a.trip, a.group, a.me, pollId, body == null ? null : body.optionId()));
    }

    @DeleteMapping("/{pollId}/vote")
    public ResponseEntity<PollView> withdraw(@PathVariable String tripId, @PathVariable String pollId, Authentication auth) {
        return run(tripId, auth, a -> pollService.withdraw(a.trip, a.group, a.me, pollId));
    }

    /** Body {@code {"placeId": "eat_…"}} (pasto) o {@code {"label": "Cascais"}} (sondaggio). */
    @PostMapping("/{pollId}/options")
    public ResponseEntity<PollView> addOption(@PathVariable String tripId, @PathVariable String pollId,
                                              @RequestBody(required = false) OptionRequest body, Authentication auth) {
        Access a = access(tripId, auth);
        if (a == null) return notFound();
        return ResponseEntity.status(HttpStatus.CREATED).body(pollService.addOption(a.trip, a.group, a.me, pollId, body));
    }

    @DeleteMapping("/{pollId}/options/{optionId}")
    public ResponseEntity<PollView> removeOption(@PathVariable String tripId, @PathVariable String pollId,
                                                 @PathVariable String optionId, Authentication auth) {
        return run(tripId, auth, a -> pollService.removeOption(a.trip, a.group, a.me, pollId, optionId));
    }

    @PostMapping("/{pollId}/close")
    public ResponseEntity<PollView> close(@PathVariable String tripId, @PathVariable String pollId, Authentication auth) {
        return run(tripId, auth, a -> pollService.close(a.trip, a.group, a.me, pollId));
    }

    /** Body facoltativo {@code {"deadline": "…"}}: senza, per il pasto due ore prima della tappa. */
    @PostMapping("/{pollId}/reopen")
    public ResponseEntity<PollView> reopen(@PathVariable String tripId, @PathVariable String pollId,
                                           @RequestBody(required = false) ReopenRequest body, Authentication auth) {
        return run(tripId, auth, a -> pollService.reopen(a.trip, a.group, a.me, pollId, body == null ? null : body.deadline()));
    }

    /** Body {@code {"optionId": "pollopt_…"}}: una delle opzioni a pari merito. */
    @PostMapping("/{pollId}/choose")
    public ResponseEntity<PollView> choose(@PathVariable String tripId, @PathVariable String pollId,
                                           @RequestBody(required = false) ChooseRequest body, Authentication auth) {
        return run(tripId, auth, a -> pollService.choose(a.trip, a.group, a.me, pollId, body));
    }

    @PostMapping("/{pollId}/remind")
    public ResponseEntity<RemindResponse> remind(@PathVariable String tripId, @PathVariable String pollId, Authentication auth) {
        return run(tripId, auth, a -> pollService.remind(a.trip, a.group, a.me, pollId));
    }

    @DeleteMapping("/{pollId}")
    public ResponseEntity<Void> delete(@PathVariable String tripId, @PathVariable String pollId, Authentication auth) {
        Access a = access(tripId, auth);
        if (a == null) return notFound();
        pollService.delete(a.trip, a.group, a.me, pollId);
        return ResponseEntity.noContent().build();
    }

    // ── Errori ───────────────────────────────────────────────────────────────────────────────

    @ExceptionHandler(PollException.class)
    public ResponseEntity<Map<String, Object>> handle(PollException e) {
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
        return ResponseEntity.badRequest().body(Map.of("code", PollException.INVALID, "message", "Richiesta non valida."));
    }

    // ── Accesso (GroupAccess) ────────────────────────────────────────────────────────────────

    private record Access(User me, Group group, Trip trip) {
    }

    /** Utente, gruppo e viaggio, solo se l'utente è membro del gruppo del viaggio; altrimenti null (404). */
    private Access access(String tripId, Authentication auth) {
        Optional<User> me = groupAccess.currentUser(auth);
        if (me.isEmpty()) return null;
        return tripService.getTrip(tripId)
                .flatMap(trip -> groupAccess.memberGroup(trip.getGroupId(), auth).map(g -> new Access(me.get(), g, trip)))
                .orElse(null);
    }

    private <T> ResponseEntity<T> run(String tripId, Authentication auth, Function<Access, T> action) {
        Access a = access(tripId, auth);
        return a == null ? notFound() : ResponseEntity.ok(action.apply(a));
    }

    private static <T> ResponseEntity<T> notFound() {
        return ResponseEntity.status(HttpStatus.NOT_FOUND).build();
    }
}
