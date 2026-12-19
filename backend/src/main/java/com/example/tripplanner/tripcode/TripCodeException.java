package com.example.tripplanner.tripcode;

/**
 * Errore dei codici di viaggio, con lo status HTTP e un codice stabile che il frontend traduce.
 * {@code retryAfterSeconds} > 0 solo per il blocco dopo troppi tentativi (429).
 */
public class TripCodeException extends RuntimeException {

    /** Codice non nel formato (6 caratteri dell'alfabeto): 400, non conta come tentativo. */
    public static final String MALFORMED = "TRIP_CODE_MALFORMED";
    /** Codice che non esiste (o non più, dopo una rigenerazione): 404. */
    public static final String INVALID = "TRIP_CODE_INVALID";
    /** Codice esistito ma scaduto: 410. */
    public static final String EXPIRED = "TRIP_CODE_EXPIRED";
    /** Troppi tentativi sbagliati: 429 con Retry-After. */
    public static final String LOCKED = "TRIP_CODE_LOCKED";

    private final int status;
    private final String code;
    private final long retryAfterSeconds;
    /** Tentativi rimasti prima del blocco (codice errato o scaduto), -1 se non pertinente. */
    private final int attemptsLeft;

    public TripCodeException(int status, String code, String message) {
        this(status, code, message, 0, -1);
    }

    public TripCodeException(int status, String code, String message, long retryAfterSeconds, int attemptsLeft) {
        super(message);
        this.status = status;
        this.code = code;
        this.retryAfterSeconds = retryAfterSeconds;
        this.attemptsLeft = attemptsLeft;
    }

    public int getStatus() { return status; }

    public String getCode() { return code; }

    public long getRetryAfterSeconds() { return retryAfterSeconds; }

    public int getAttemptsLeft() { return attemptsLeft; }
}
