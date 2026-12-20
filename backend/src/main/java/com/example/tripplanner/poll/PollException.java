package com.example.tripplanner.poll;

/** Errore dei voti del viaggio (#235), con lo status HTTP e un codice stabile che il frontend traduce. */
public class PollException extends RuntimeException {

    /** Dati non validi (400); {@code field} indica il campo. */
    public static final String INVALID = "POLL_INVALID";
    /** Voto inesistente o di un altro viaggio (404). */
    public static final String NOT_FOUND = "POLL_NOT_FOUND";
    /** Opzione che non è di questo voto (400 nel voto e nella scelta, 404 nella rimozione). */
    public static final String OPTION_NOT_FOUND = "POLL_OPTION_NOT_FOUND";
    /** Posto del Food che non è di questo viaggio (400). */
    public static final String PLACE_NOT_FOUND = "POLL_PLACE_NOT_FOUND";
    /** Posto o testo già tra le opzioni (409). */
    public static final String OPTION_DUPLICATE = "POLL_OPTION_DUPLICATE";
    /** Troppe opzioni (409). */
    public static final String TOO_MANY_OPTIONS = "POLL_TOO_MANY_OPTIONS";
    /** C'è già un voto aperto per questo pasto di questo giorno (409). */
    public static final String MEAL_ALREADY_OPEN = "POLL_MEAL_ALREADY_OPEN";
    /** Azione riservata a chi ha creato il voto (o agli admin, se non è più nel gruppo) (403). */
    public static final String AUTHOR_ONLY = "POLL_AUTHOR_ONLY";
    /** Togliere un'opzione spetta a chi l'ha proposta o a chi ha creato il voto (403). */
    public static final String OPTION_FORBIDDEN = "POLL_OPTION_FORBIDDEN";
    /** Voto chiuso: non si vota, non si aggiungono o tolgono opzioni, non si chiude (409). */
    public static final String CLOSED = "POLL_CLOSED";
    /** Voto ancora aperto: non si riapre, non si sceglie (409). */
    public static final String STILL_OPEN = "POLL_STILL_OPEN";
    /** Voto già deciso: non si riapre (il posto vincente è già nell'itinerario) (409). */
    public static final String ALREADY_DECIDED = "POLL_ALREADY_DECIDED";
    /** Scelta senza un pareggio da risolvere (409). */
    public static final String NOT_TIED = "POLL_NOT_TIED";
    /** Opzione scelta non tra quelle a pari merito (400). */
    public static final String CHOICE_INVALID = "POLL_CHOICE_INVALID";
    /** Promemoria già inviato da poco (429 con Retry-After). */
    public static final String REMINDER_TOO_SOON = "POLL_REMINDER_TOO_SOON";

    private final int status;
    private final String code;
    private final String field;
    private final long retryAfterSeconds;

    public PollException(int status, String code, String message) {
        this(status, code, message, null, 0);
    }

    public PollException(int status, String code, String message, String field, long retryAfterSeconds) {
        super(message);
        this.status = status;
        this.code = code;
        this.field = field;
        this.retryAfterSeconds = retryAfterSeconds;
    }

    public static PollException invalid(String field, String message) {
        return new PollException(400, INVALID, message, field, 0);
    }

    public int getStatus() { return status; }

    public String getCode() { return code; }

    public String getField() { return field; }

    public long getRetryAfterSeconds() { return retryAfterSeconds; }
}
