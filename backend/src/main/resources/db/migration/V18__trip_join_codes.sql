-- #206 Codice di un viaggio (6 caratteri, scade dopo 7 giorni) per entrare nel viaggio con un codice.
-- Solo una tabella nuova: nessun dato esistente viene toccato e nessun viaggio riceve un codice da solo.
-- Al massimo un codice per viaggio (rigenerarlo sostituisce la riga); il codice è univoco anche quando è
-- scaduto, così un codice scaduto si riconosce e non viene riassegnato a un altro viaggio finché resta.
-- Eliminando il viaggio si elimina anche il suo codice.
CREATE TABLE IF NOT EXISTS trip_join_codes (
    trip_id    VARCHAR(255) PRIMARY KEY REFERENCES trips(id) ON DELETE CASCADE,
    code       VARCHAR(16)  NOT NULL,
    created_by VARCHAR(255) NOT NULL,
    created_at TIMESTAMPTZ  NOT NULL DEFAULT now(),
    expires_at TIMESTAMPTZ  NOT NULL,
    CONSTRAINT uq_trip_join_codes_code UNIQUE (code)
);
