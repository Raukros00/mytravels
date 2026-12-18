package com.example.tripplanner.tripcode;

import com.example.tripplanner.model.Group;
import com.example.tripplanner.model.GroupJoinRequest;
import com.example.tripplanner.model.Trip;
import com.example.tripplanner.model.User;
import com.example.tripplanner.ratelimit.AttemptLimiter;
import com.example.tripplanner.ratelimit.RateLimits;
import com.example.tripplanner.security.GroupAccess;
import com.example.tripplanner.service.GroupService;
import com.example.tripplanner.service.JoinRequestService;
import com.example.tripplanner.service.TripService;
import com.example.tripplanner.tripcode.dto.TripCodeDtos.GroupSummary;
import com.example.tripplanner.tripcode.dto.TripCodeDtos.JoinCodeResponse;
import com.example.tripplanner.tripcode.dto.TripCodeDtos.JoinResponse;
import com.example.tripplanner.tripcode.dto.TripCodeDtos.Person;
import com.example.tripplanner.tripcode.dto.TripCodeDtos.Preview;
import com.example.tripplanner.tripcode.model.TripJoinCode;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.regex.Pattern;

/**
 * Codici di viaggio (#206): 6 caratteri, scadenza 7 giorni, anteprima e ingresso.
 *
 * <p>Entropia: 32 simboli^6 = 2^30 ≈ 1,07 miliardi di codici. Ogni utente ha 5 tentativi sbagliati, poi
 * 10 minuti di blocco (720 tentativi al giorno): anche con 1.000 codici attivi nello stesso momento servono in
 * media ~1,07 milioni di tentativi per indovinarne uno, cioè ~1.500 giorni per account. Il conteggio usa l'id
 * dell'utente del JWT (non l'IP né header falsificabili, #158) e non si azzera con un codice giusto, così un
 * codice valido noto non serve a ricaricare i tentativi.
 *
 * <p>Il viaggio appartiene a un gruppo: entrare con il codice significa chiedere di entrare nel gruppo del
 * viaggio, come con il codice del gruppo; la richiesta la approva un admin (scelta prudente, vedi #206).
 */
@Service
public class TripCodeService {

    /** Stesso alfabeto dei codici dei gruppi: niente caratteri ambigui (0/O, 1/I). */
    static final String ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    static final int LENGTH = 6;
    static final Duration TTL = Duration.ofDays(7);
    private static final Pattern FORMAT = Pattern.compile("^[" + ALPHABET + "]{" + LENGTH + "}$");
    private static final int GENERATION_ATTEMPTS = 10;
    private static final SecureRandom RANDOM = new SecureRandom();
    /** Cosa può fare chi entra (ruolo "member" del gruppo, vedi TripController e GroupController). */
    static final List<String> MEMBER_PERMISSIONS =
            List.of("view_itinerary", "edit_itinerary", "manage_expenses", "vote", "view_group_trips");
    /** Lock a strisce per utente: controllo del blocco, ricerca e conteggio avvengono senza sovrapposizioni. */
    private static final Object[] USER_LOCKS = new Object[64];

    static {
        for (int i = 0; i < USER_LOCKS.length; i++) USER_LOCKS[i] = new Object();
    }

    private final TripJoinCodeRepository repository;
    private final TripService tripService;
    private final GroupService groupService;
    private final JoinRequestService joinRequestService;
    private final RateLimits rateLimits;

    public TripCodeService(TripJoinCodeRepository repository, TripService tripService, GroupService groupService,
                           JoinRequestService joinRequestService, RateLimits rateLimits) {
        this.repository = repository;
        this.tripService = tripService;
        this.groupService = groupService;
        this.joinRequestService = joinRequestService;
        this.rateLimits = rateLimits;
    }

    private Instant now() {
        return rateLimits.tripCodeClock.instant();
    }

    // ── Gestione del codice (chi controlla l'accesso è il controller) ─────────────────────────

    @Transactional(readOnly = true)
    public JoinCodeResponse current(String tripId) {
        return repository.findById(tripId).map(c -> JoinCodeResponse.from(c, now())).orElseGet(JoinCodeResponse::none);
    }

    /** Genera o rigenera il codice: il precedente smette subito di funzionare (risponde "codice errato"). */
    @Transactional
    public JoinCodeResponse regenerate(String tripId, String userId) {
        Instant now = now();
        TripJoinCode code = repository.findById(tripId).orElseGet(() -> TripJoinCode.builder().tripId(tripId).build());
        code.setCode(newCode());
        code.setCreatedBy(userId);
        code.setCreatedAt(now);
        code.setExpiresAt(now.plus(TTL));
        return JoinCodeResponse.from(repository.save(code), now);
    }

    @Transactional
    public void revoke(String tripId) {
        if (repository.existsById(tripId)) repository.deleteById(tripId);
    }

    static String randomCode() {
        StringBuilder sb = new StringBuilder(LENGTH);
        for (int i = 0; i < LENGTH; i++) sb.append(ALPHABET.charAt(RANDOM.nextInt(ALPHABET.length())));
        return sb.toString();
    }

    private String newCode() {
        for (int i = 0; i < GENERATION_ATTEMPTS; i++) {
            String code = randomCode();
            if (!repository.existsByCode(code)) return code;
        }
        throw new IllegalStateException("Impossibile generare un codice di viaggio univoco");
    }

    // ── Anteprima e ingresso ─────────────────────────────────────────────────────────────────

    public Preview preview(String rawCode, User me) {
        Resolved r = resolve(rawCode, me.getId());
        Trip trip = r.trip();
        Group group = r.group();
        TripJoinCode code = r.code();
        boolean member = GroupAccess.isMember(group, me.getId());
        Person inviter = group.getMembers().stream()
                .filter(m -> code.getCreatedBy().equals(m.getId()))
                .findFirst().map(Person::from).orElse(null);
        String requestStatus = member ? null : joinRequestService.lastRequestStatus(group.getId(), me.getId()).orElse(null);
        return new Preview(
                trip.getId(), trip.getTitle(), trip.getDestination(), trip.getCountry(), trip.getCountryCode(),
                trip.getStartDate(), trip.getEndDate(), trip.getCoverUrl(), trip.getCoverCreditName(),
                trip.getCoverCreditUrl(), trip.getDecision(),
                trip.getActivities().size(), trip.getPlacesToEat().size(),
                inviter,
                new GroupSummary(group.getName(), group.getIcon(), group.getColor(), group.getMembers().size()),
                MEMBER_PERMISSIONS, true, member, requestStatus, code.getExpiresAt());
    }

    /** Già membro: nessuna modifica. Altrimenti invia (o ritrova) la richiesta di accesso al gruppo. */
    public JoinResponse join(String rawCode, User me) {
        Resolved r = resolve(rawCode, me.getId());
        if (GroupAccess.isMember(r.group(), me.getId())) {
            return new JoinResponse("member", r.trip().getId(), r.group().getId(), null);
        }
        GroupJoinRequest request = joinRequestService.request(r.group().getInviteCode(), me);
        return new JoinResponse(GroupJoinRequest.PENDING, r.trip().getId(), r.group().getId(), request.getId());
    }

    private record Resolved(TripJoinCode code, Trip trip, Group group) {
    }

    /**
     * Trova il viaggio dal codice applicando il limite di tentativi. Ordine: formato (400, non conta),
     * blocco (429, prima di guardare il codice: la risposta non dice se esiste), codice errato (404) o
     * scaduto (410), entrambi contati per l'utente e per il codice.
     */
    private Resolved resolve(String rawCode, String userId) {
        String code = normalize(rawCode);
        AttemptLimiter byUser = rateLimits.tripCodeByUser;
        AttemptLimiter byCode = rateLimits.tripCodeByCode;
        synchronized (USER_LOCKS[Math.floorMod(userId.hashCode(), USER_LOCKS.length)]) {
            long wait = Math.max(byUser.retryAfterSeconds(userId), byCode.retryAfterSeconds(code));
            if (wait > 0) {
                long minutes = Math.max(1, (wait + 59) / 60);
                throw new TripCodeException(429, TripCodeException.LOCKED,
                        "Troppi tentativi, riprova tra " + minutes + (minutes == 1 ? " minuto." : " minuti."), wait, -1);
            }
            Optional<TripJoinCode> found = repository.findByCode(code);
            Optional<Trip> trip = found.flatMap(c -> tripService.getTrip(c.getTripId()));
            Optional<Group> group = trip.flatMap(t -> groupService.getGroup(t.getGroupId()));
            if (group.isEmpty()) {
                throw failed(userId, code, 404, TripCodeException.INVALID, "Codice non valido.");
            }
            if (found.get().isExpired(now())) {
                throw failed(userId, code, 410, TripCodeException.EXPIRED,
                        "Codice scaduto: chiedi a chi ti ha invitato di generarne uno nuovo.");
            }
            return new Resolved(found.get(), trip.get(), group.get());
        }
    }

    private TripCodeException failed(String userId, String code, int status, String errorCode, String message) {
        rateLimits.tripCodeByUser.record(userId);
        rateLimits.tripCodeByCode.record(code);
        int left = Math.min(rateLimits.tripCodeByUser.remainingAttempts(userId),
                rateLimits.tripCodeByCode.remainingAttempts(code));
        return new TripCodeException(status, errorCode, message, 0, left);
    }

    /** Maiuscole, senza spazi né trattini ("abc-def" → "ABCDEF"); fuori formato → 400. */
    static String normalize(String raw) {
        String code = raw == null ? "" : raw.replaceAll("[\\s-]", "").toUpperCase();
        if (!FORMAT.matcher(code).matches()) {
            throw new TripCodeException(400, TripCodeException.MALFORMED,
                    "Il codice è di " + LENGTH + " caratteri tra lettere e numeri.");
        }
        return code;
    }
}
