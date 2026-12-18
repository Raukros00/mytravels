package com.example.tripplanner.proposal;

import com.example.tripplanner.model.Group;
import com.example.tripplanner.model.Trip;
import com.example.tripplanner.model.User;
import com.example.tripplanner.proposal.dto.ProposalDtos.ChooseRequest;
import com.example.tripplanner.proposal.dto.ProposalDtos.CreateProposalRequest;
import com.example.tripplanner.proposal.dto.ProposalDtos.ProposalView;
import com.example.tripplanner.proposal.dto.ProposalDtos.RemindResponse;
import com.example.tripplanner.proposal.dto.ProposalDtos.ReopenRequest;
import com.example.tripplanner.proposal.dto.ProposalDtos.VoteRequest;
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

/**
 * Proposte con più mete e date in gara, voto per opzione e scadenza (#201).
 * <ul>
 *   <li>{@code POST /api/v1/groups/{groupId}/proposals}: nuova proposta (membri del gruppo, 404 agli altri).</li>
 *   <li>{@code /api/v1/trips/{tripId}/proposal/…}: votazione del viaggio-proposta, solo per i membri del gruppo del
 *   viaggio (404 agli altri, come per i viaggi, #76). Chiudere, riaprire, scegliere e creare il viaggio spettano a
 *   chi ha creato la proposta (403 {@code PROPOSAL_AUTHOR_ONLY} agli altri membri).</li>
 * </ul>
 * Errori: {@code {"code": "PROPOSAL_…", "message": "…", "field": "…"}} (vedi {@link ProposalException});
 * {@code retryAfterSeconds} e l'header {@code Retry-After} sul promemoria troppo ravvicinato.
 */
@RestController
public class ProposalController {

    private final ProposalService proposalService;
    private final TripService tripService;
    private final GroupAccess groupAccess;

    public ProposalController(ProposalService proposalService, TripService tripService, GroupAccess groupAccess) {
        this.proposalService = proposalService;
        this.tripService = tripService;
        this.groupAccess = groupAccess;
    }

    @PostMapping("/api/v1/groups/{groupId}/proposals")
    public ResponseEntity<ProposalView> create(@PathVariable String groupId,
                                               @RequestBody(required = false) CreateProposalRequest request,
                                               Authentication auth) {
        User me = groupAccess.currentUser(auth).orElse(null);
        if (me == null) return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        Optional<Group> group = groupAccess.memberGroup(groupId, auth);
        if (group.isEmpty()) return ResponseEntity.status(HttpStatus.NOT_FOUND).build();
        return ResponseEntity.status(HttpStatus.CREATED).body(proposalService.create(group.get(), me, request));
    }

    @GetMapping("/api/v1/trips/{tripId}/proposal")
    public ResponseEntity<ProposalView> get(@PathVariable String tripId, Authentication auth) {
        Access a = access(tripId, auth);
        return a == null ? notFound() : ResponseEntity.ok(proposalService.get(tripId, a.group, a.me));
    }

    /** Body: {@code {"optionIds": ["opt_…", "opt_…"]}}: una meta, delle date o entrambe; sostituisce il voto precedente. */
    @PutMapping("/api/v1/trips/{tripId}/proposal/vote")
    public ResponseEntity<ProposalView> vote(@PathVariable String tripId,
                                             @RequestBody(required = false) VoteRequest request,
                                             Authentication auth) {
        Access a = access(tripId, auth);
        if (a == null) return notFound();
        return ResponseEntity.ok(proposalService.vote(tripId, a.group, a.me, request == null ? null : request.optionIds()));
    }

    /** Ritira il voto su {@code destination} o {@code dates}. */
    @DeleteMapping("/api/v1/trips/{tripId}/proposal/vote/{kind}")
    public ResponseEntity<ProposalView> withdraw(@PathVariable String tripId, @PathVariable String kind,
                                                 Authentication auth) {
        Access a = access(tripId, auth);
        return a == null ? notFound() : ResponseEntity.ok(proposalService.withdraw(tripId, a.group, a.me, kind));
    }

    @PostMapping("/api/v1/trips/{tripId}/proposal/close")
    public ResponseEntity<ProposalView> close(@PathVariable String tripId, Authentication auth) {
        Access a = access(tripId, auth);
        return a == null ? notFound() : ResponseEntity.ok(proposalService.close(tripId, a.group, a.me));
    }

    /** Body: {@code {"deadline": "2027-03-22T21:00:00+01:00"}}. */
    @PostMapping("/api/v1/trips/{tripId}/proposal/reopen")
    public ResponseEntity<ProposalView> reopen(@PathVariable String tripId,
                                               @RequestBody(required = false) ReopenRequest request,
                                               Authentication auth) {
        Access a = access(tripId, auth);
        if (a == null) return notFound();
        return ResponseEntity.ok(proposalService.reopen(tripId, a.group, a.me, request == null ? null : request.deadline()));
    }

    /** Body: {@code {"destinationOptionId": "opt_…", "datesOptionId": "opt_…"}} (solo i tipi a pari merito). */
    @PostMapping("/api/v1/trips/{tripId}/proposal/choose")
    public ResponseEntity<ProposalView> choose(@PathVariable String tripId,
                                               @RequestBody(required = false) ChooseRequest request,
                                               Authentication auth) {
        Access a = access(tripId, auth);
        return a == null ? notFound() : ResponseEntity.ok(proposalService.choose(tripId, a.group, a.me, request));
    }

    /** Crea il viaggio con la meta e le date vincenti ({@code decision} diventa {@code confirmed}). */
    @PostMapping("/api/v1/trips/{tripId}/proposal/confirm")
    public ResponseEntity<ProposalView> confirm(@PathVariable String tripId, Authentication auth) {
        Access a = access(tripId, auth);
        return a == null ? notFound() : ResponseEntity.ok(proposalService.confirm(tripId, a.group, a.me));
    }

    @PostMapping("/api/v1/trips/{tripId}/proposal/remind")
    public ResponseEntity<RemindResponse> remind(@PathVariable String tripId, Authentication auth) {
        Access a = access(tripId, auth);
        return a == null ? notFound() : ResponseEntity.ok(proposalService.remind(tripId, a.group, a.me));
    }

    // ── Errori ───────────────────────────────────────────────────────────────────────────────

    @ExceptionHandler(ProposalException.class)
    public ResponseEntity<Map<String, Object>> handle(ProposalException e) {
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

    /** JSON malformato o di tipo sbagliato: 400, non 500. */
    @ExceptionHandler(HttpMessageNotReadableException.class)
    public ResponseEntity<Map<String, Object>> handleUnreadable(HttpMessageNotReadableException e) {
        return ResponseEntity.badRequest().body(Map.of(
                "code", ProposalException.INVALID, "message", "Richiesta non valida."));
    }

    // ── Accesso (GroupAccess) ────────────────────────────────────────────────────────────────

    private record Access(User me, Group group) {
    }

    /** Utente e gruppo del viaggio, solo se l'utente ne è membro; altrimenti null (404). */
    private Access access(String tripId, Authentication auth) {
        Optional<User> me = groupAccess.currentUser(auth);
        if (me.isEmpty()) return null;
        return tripService.getTrip(tripId)
                .map(Trip::getGroupId)
                .flatMap(groupId -> groupAccess.memberGroup(groupId, auth))
                .map(g -> new Access(me.get(), g))
                .orElse(null);
    }

    private static <T> ResponseEntity<T> notFound() {
        return ResponseEntity.status(HttpStatus.NOT_FOUND).build();
    }
}
