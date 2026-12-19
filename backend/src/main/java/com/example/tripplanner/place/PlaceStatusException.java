package com.example.tripplanner.place;

/** Errore di «prenotato» e «provato» (#236), con lo status HTTP e un codice stabile che il frontend traduce. */
public class PlaceStatusException extends RuntimeException {

    /** Dati non validi (400); {@code field} indica il campo. */
    public static final String INVALID = "PLACE_INVALID";
    /** Il posto non è di questo viaggio (404). */
    public static final String NOT_FOUND = "PLACE_NOT_FOUND";
    /** «Provato» che viene dalla tappa fatta: si toglie togliendo «fatta» dall'itinerario (409). */
    public static final String TRIED_BY_VISIT = "PLACE_TRIED_BY_VISIT";

    private final int status;
    private final String code;
    private final String field;

    public PlaceStatusException(int status, String code, String message, String field) {
        super(message);
        this.status = status;
        this.code = code;
        this.field = field;
    }

    public int getStatus() { return status; }

    public String getCode() { return code; }

    public String getField() { return field; }
}
