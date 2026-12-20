package com.example.tripplanner.payment;

/** Errore dei promemoria di pagamento (#237), con lo status HTTP e un codice stabile. */
public class PaymentException extends RuntimeException {

    /** Dati non validi (400); {@code field} indica il campo. */
    public static final String INVALID = "PAYMENT_INVALID";
    /** Il debitore non deve niente all'utente (409). */
    public static final String NOTHING_OWED = "PAYMENT_NOTHING_OWED";
    /** Promemoria già inviato a questa persona nelle ultime 24 ore (429 con Retry-After). */
    public static final String REMINDER_TOO_SOON = "PAYMENT_REMINDER_TOO_SOON";

    private final int status;
    private final String code;
    private final String field;
    private final long retryAfterSeconds;

    public PaymentException(int status, String code, String message, String field, long retryAfterSeconds) {
        super(message);
        this.status = status;
        this.code = code;
        this.field = field;
        this.retryAfterSeconds = retryAfterSeconds;
    }

    public int getStatus() { return status; }

    public String getCode() { return code; }

    public String getField() { return field; }

    public long getRetryAfterSeconds() { return retryAfterSeconds; }
}
