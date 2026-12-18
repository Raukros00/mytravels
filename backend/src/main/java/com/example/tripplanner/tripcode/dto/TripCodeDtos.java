package com.example.tripplanner.tripcode.dto;

import com.example.tripplanner.model.GroupMember;
import com.example.tripplanner.tripcode.model.TripJoinCode;

import java.time.Instant;
import java.util.List;

/** DTO dei codici di viaggio (#206). */
public final class TripCodeDtos {

    private TripCodeDtos() {
    }

    /** Codice attuale del viaggio, per i membri. {@code code} null = nessun codice generato. */
    public record JoinCodeResponse(String code, Instant createdAt, Instant expiresAt, boolean expired) {
        public static JoinCodeResponse none() {
            return new JoinCodeResponse(null, null, null, false);
        }

        public static JoinCodeResponse from(TripJoinCode c, Instant now) {
            return new JoinCodeResponse(c.getCode(), c.getCreatedAt(), c.getExpiresAt(), c.isExpired(now));
        }
    }

    /** Persona mostrata nell'anteprima: solo nome e aspetto, mai email o altri dati dell'account. */
    public record Person(String name, String avatar, String color, String profileImage) {
        public static Person from(GroupMember m) {
            return new Person(m.getName(), m.getAvatar(), m.getColor(), m.getProfileImage());
        }
    }

    public record GroupSummary(String name, String icon, String color, int memberCount) {
    }

    /**
     * Anteprima per chi ha il codice: solo dati reali del viaggio e del suo gruppo.
     *
     * @param invitedBy       chi ha generato il codice (null se nel frattempo ha lasciato il gruppo)
     * @param permissions     cosa può fare chi entra (chiavi stabili tradotte dal frontend)
     * @param requiresApproval true: l'ingresso è una richiesta che un admin del gruppo approva
     * @param isMember        l'utente fa già parte del gruppo del viaggio (può aprirlo subito)
     * @param requestStatus   ultima richiesta di accesso al gruppo (pending, approved, declined) o null
     */
    public record Preview(
            String tripId,
            String title,
            String destination,
            String country,
            String countryCode,
            String startDate,
            String endDate,
            String coverUrl,
            String coverCreditName,
            String coverCreditUrl,
            String decision,
            int activityCount,
            int placeToEatCount,
            Person invitedBy,
            GroupSummary group,
            List<String> permissions,
            boolean requiresApproval,
            boolean isMember,
            String requestStatus,
            Instant expiresAt) {
    }

    /**
     * Esito dell'ingresso con il codice.
     *
     * @param status    {@code member}: l'utente era già nel gruppo e può aprire il viaggio;
     *                  {@code pending}: richiesta di accesso inviata agli admin del gruppo
     * @param requestId id della richiesta di accesso (solo con {@code pending})
     */
    public record JoinResponse(String status, String tripId, String groupId, String requestId) {
    }
}
