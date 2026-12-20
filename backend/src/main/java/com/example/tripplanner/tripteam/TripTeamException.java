package com.example.tripplanner.tripteam;

/** Errore di ruoli e regole del viaggio (#237), con lo status HTTP e un codice stabile. */
public class TripTeamException extends RuntimeException {

    /** Dati non validi (400); {@code field} indica il campo. */
    public static final String INVALID = "TRIP_RULES_INVALID";
    /** Le regole le cambiano gli admin del gruppo e chi organizza il viaggio (403). */
    public static final String FORBIDDEN = "TRIP_RULES_FORBIDDEN";

    private final int status;
    private final String code;
    private final String field;

    public TripTeamException(int status, String code, String message, String field) {
        super(message);
        this.status = status;
        this.code = code;
        this.field = field;
    }

    public int getStatus() { return status; }

    public String getCode() { return code; }

    public String getField() { return field; }
}
