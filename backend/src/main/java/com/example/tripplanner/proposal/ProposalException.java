package com.example.tripplanner.proposal;

/** Errore delle proposte (#201), con lo status HTTP e un codice stabile che il frontend traduce. */
public class ProposalException extends RuntimeException {

    /** Dati non validi (400); {@code field} indica il campo. */
    public static final String INVALID = "PROPOSAL_INVALID";
    /** Il viaggio non è (né è stato) una proposta con votazione (404). */
    public static final String NOT_FOUND = "PROPOSAL_NOT_FOUND";
    /** Opzione che non è di questa proposta (400). */
    public static final String OPTION_NOT_FOUND = "PROPOSAL_OPTION_NOT_FOUND";
    /** Azione riservata a chi ha creato la proposta (403). */
    public static final String AUTHOR_ONLY = "PROPOSAL_AUTHOR_ONLY";
    /** Votazione non aperta: non si vota, non si ritira il voto, non si chiude (409). */
    public static final String CLOSED = "PROPOSAL_CLOSED";
    /** Votazione ancora aperta: non si riapre, non si sceglie, non si crea il viaggio (409). */
    public static final String STILL_OPEN = "PROPOSAL_STILL_OPEN";
    /** Scelta della vincente senza un pareggio da risolvere (409). */
    public static final String NOT_TIED = "PROPOSAL_NOT_TIED";
    /** Opzione scelta non tra quelle a pari merito (400). */
    public static final String CHOICE_INVALID = "PROPOSAL_CHOICE_INVALID";
    /** Creazione del viaggio con un pareggio ancora da risolvere (409). */
    public static final String NOT_DECIDED = "PROPOSAL_NOT_DECIDED";
    /** Il viaggio è già stato creato (decision = confirmed) (409). */
    public static final String ALREADY_CONFIRMED = "PROPOSAL_ALREADY_CONFIRMED";
    /** «Sì» del vecchio endpoint /vote su una proposta con più opzioni o con scadenza (409). */
    public static final String USE_OPTIONS = "PROPOSAL_USE_OPTIONS";
    /** Promemoria già inviato da poco (429 con Retry-After). */
    public static final String REMINDER_TOO_SOON = "PROPOSAL_REMINDER_TOO_SOON";

    private final int status;
    private final String code;
    private final String field;
    private final long retryAfterSeconds;

    public ProposalException(int status, String code, String message) {
        this(status, code, message, null, 0);
    }

    public ProposalException(int status, String code, String message, String field, long retryAfterSeconds) {
        super(message);
        this.status = status;
        this.code = code;
        this.field = field;
        this.retryAfterSeconds = retryAfterSeconds;
    }

    public static ProposalException invalid(String field, String message) {
        return new ProposalException(400, INVALID, message, field, 0);
    }

    public int getStatus() { return status; }

    public String getCode() { return code; }

    public String getField() { return field; }

    public long getRetryAfterSeconds() { return retryAfterSeconds; }
}
