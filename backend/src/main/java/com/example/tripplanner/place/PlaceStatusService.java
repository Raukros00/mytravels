package com.example.tripplanner.place;

import com.example.tripplanner.place.dto.PlaceStatusDtos.GroupFoodStats;
import com.example.tripplanner.place.dto.PlaceStatusDtos.PlaceStatusView;
import com.example.tripplanner.place.dto.PlaceStatusDtos.TripPlacesStatus;
import jakarta.persistence.EntityManager;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.sql.Timestamp;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.List;

/**
 * «Prenotato» e «provato» sui posti del Food (#236).
 *
 * <ul>
 *   <li>Prenotato: per quante persone (1–{@value #MAX_PEOPLE}); si cambia o si toglie.</li>
 *   <li>Provato: ricavato, mai salvato come tale. Vale quando la tappa è fatta nell'itinerario ({@code is_visited})
 *   oppure quando un membro lo segna a mano ({@code tried_manually}). Il «provato» della tappa fatta si toglie solo
 *   togliendo «fatta» (409 {@code PLACE_TRIED_BY_VISIT}).</li>
 *   <li>Concorrenza (#79): ogni modifica è un singolo {@code UPDATE} sulla riga del posto, quindi due membri che
 *   segnano insieme non si sovrascrivono a metà; il PUT del posto non tocca queste colonne.</li>
 * </ul>
 * L'appartenenza al gruppo la controlla il controller (GroupAccess); qui si verifica che il posto sia del viaggio.
 */
@Service
public class PlaceStatusService {

    static final int MAX_PEOPLE = 99;

    private static final String COLUMNS = """
            id, trip_id, booked_for, booked_by, booked_at, COALESCE(is_visited, FALSE), tried_manually, tried_at, added_by""";

    private final EntityManager em;

    public PlaceStatusService(EntityManager em) {
        this.em = em;
    }

    @Transactional
    public PlaceStatusView book(String tripId, String placeId, String userId, Integer people) {
        if (people == null || people < 1 || people > MAX_PEOPLE) {
            throw new PlaceStatusException(400, PlaceStatusException.INVALID,
                    "Indica per quante persone è la prenotazione (da 1 a " + MAX_PEOPLE + ").", "people");
        }
        int rows = em.createNativeQuery("""
                        UPDATE trip_places_to_eat SET booked_for = ?1, booked_by = ?2, booked_at = now()
                        WHERE id = ?3 AND trip_id = ?4""")
                .setParameter(1, people).setParameter(2, userId).setParameter(3, placeId).setParameter(4, tripId)
                .executeUpdate();
        return afterUpdate(rows, tripId, placeId);
    }

    @Transactional
    public PlaceStatusView unbook(String tripId, String placeId) {
        int rows = em.createNativeQuery("""
                        UPDATE trip_places_to_eat SET booked_for = NULL, booked_by = NULL, booked_at = NULL
                        WHERE id = ?1 AND trip_id = ?2""")
                .setParameter(1, placeId).setParameter(2, tripId).executeUpdate();
        return afterUpdate(rows, tripId, placeId);
    }

    /** Segna a mano come provato; idempotente (la data resta quella della prima volta). */
    @Transactional
    public PlaceStatusView markTried(String tripId, String placeId) {
        int rows = em.createNativeQuery("""
                        UPDATE trip_places_to_eat SET tried_manually = TRUE, tried_at = COALESCE(tried_at, now())
                        WHERE id = ?1 AND trip_id = ?2""")
                .setParameter(1, placeId).setParameter(2, tripId).executeUpdate();
        return afterUpdate(rows, tripId, placeId);
    }

    /**
     * Toglie il provato segnato a mano. Se la tappa è fatta il posto resterebbe provato: 409 e nessuna modifica
     * (la transazione si annulla), si toglie «fatta» dall'itinerario.
     */
    @Transactional
    public PlaceStatusView unmarkTried(String tripId, String placeId) {
        int rows = em.createNativeQuery("""
                        UPDATE trip_places_to_eat SET tried_manually = FALSE, tried_at = NULL
                        WHERE id = ?1 AND trip_id = ?2""")
                .setParameter(1, placeId).setParameter(2, tripId).executeUpdate();
        PlaceStatusView view = afterUpdate(rows, tripId, placeId);
        if (view.visited()) {
            throw new PlaceStatusException(409, PlaceStatusException.TRIED_BY_VISIT,
                    "La tappa è segnata come fatta: per toglierla dai provati togli «fatta» dall'itinerario.", null);
        }
        return view;
    }

    @Transactional(readOnly = true)
    public TripPlacesStatus tripStatus(String tripId) {
        List<PlaceStatusView> places = rows("SELECT " + COLUMNS + " FROM trip_places_to_eat WHERE trip_id = ?1 ORDER BY id", tripId);
        int booked = (int) places.stream().filter(PlaceStatusView::booked).count();
        int tried = (int) places.stream().filter(PlaceStatusView::tried).count();
        return new TripPlacesStatus(tripId, places.size(), booked, tried, places);
    }

    /** Viaggi confermati del gruppo e posti provati/prenotati in quei viaggi. */
    @Transactional(readOnly = true)
    public GroupFoodStats groupStats(String groupId) {
        Object[] r = (Object[]) em.createNativeQuery("""
                        SELECT (SELECT COUNT(*) FROM trips t WHERE t.group_id = ?1 AND t.decision = 'confirmed'),
                               COUNT(*) FILTER (WHERE COALESCE(p.is_visited, FALSE) OR p.tried_manually),
                               COUNT(*) FILTER (WHERE p.booked_for IS NOT NULL)
                        FROM trip_places_to_eat p JOIN trips t ON t.id = p.trip_id
                        WHERE t.group_id = ?1 AND t.decision = 'confirmed'""")
                .setParameter(1, groupId).getSingleResult();
        return new GroupFoodStats(groupId, toInt(r[0]), toInt(r[1]), toInt(r[2]));
    }

    // ── Utilità ──────────────────────────────────────────────────────────────────────────────

    private PlaceStatusView afterUpdate(int rows, String tripId, String placeId) {
        if (rows == 0) {
            throw new PlaceStatusException(404, PlaceStatusException.NOT_FOUND, "Posto non trovato in questo viaggio.", null);
        }
        // Le entità già caricate in questa transazione non vedono l'UPDATE nativo: si rilegge dalla tabella.
        em.clear();
        return rows("SELECT " + COLUMNS + " FROM trip_places_to_eat WHERE id = ?1 AND trip_id = ?2", placeId, tripId)
                .stream().findFirst()
                .orElseThrow(() -> new PlaceStatusException(404, PlaceStatusException.NOT_FOUND, "Posto non trovato in questo viaggio.", null));
    }

    @SuppressWarnings("unchecked")
    private List<PlaceStatusView> rows(String sql, Object... params) {
        var q = em.createNativeQuery(sql);
        for (int i = 0; i < params.length; i++) q.setParameter(i + 1, params[i]);
        return ((List<Object[]>) q.getResultList()).stream().map(PlaceStatusService::view).toList();
    }

    private static PlaceStatusView view(Object[] r) {
        Integer bookedFor = r[2] == null ? null : toInt(r[2]);
        boolean visited = Boolean.TRUE.equals(r[5]);
        boolean manual = Boolean.TRUE.equals(r[6]);
        return new PlaceStatusView((String) r[0], (String) r[1], bookedFor != null, bookedFor, (String) r[3],
                instant(r[4]), visited, visited || manual, manual, instant(r[7]), (String) r[8]);
    }

    private static int toInt(Object o) {
        return o == null ? 0 : ((Number) o).intValue();
    }

    private static Instant instant(Object o) {
        if (o == null) return null;
        if (o instanceof Instant i) return i;
        if (o instanceof Timestamp t) return t.toInstant();
        if (o instanceof OffsetDateTime odt) return odt.toInstant();
        return Instant.parse(o.toString());
    }
}
