-- #237 Promemoria di pagamento, ruoli e regole del viaggio (sezioni Spese e Gruppo).
--
-- 1. trips.created_by: chi ha creato il viaggio («Organizza il viaggio»). Per i viaggi nuovi lo decide il server.
--    Dati esistenti: per i viaggi nati come proposta si copia l'autore della proposta (proposed_by), che è chi li ha
--    creati; gli altri viaggi esistenti restano senza organizzatore (NULL: il dato non c'è). Nessun altro campo cambia.
-- 2. trip_rules: regole del viaggio. Nessuna riga per i viaggi esistenti: senza riga valgono i default (spese divise
--    in parti uguali, voti chiusi in automatico due ore prima della tappa, notifiche delle proposte attive), cioè il
--    comportamento attuale.
-- 3. trip_payment_reminders: registro dei promemoria di pagamento («Ricorda», al massimo uno al giorno per chi deve
--    a chi, in ogni viaggio). Tabella nuova, vuota.
--
-- Idempotente: ADD COLUMN / CREATE TABLE IF NOT EXISTS; l'UPDATE tocca solo le righe con created_by ancora NULL.

ALTER TABLE trips ADD COLUMN IF NOT EXISTS created_by VARCHAR(255);

UPDATE trips SET created_by = proposed_by
WHERE created_by IS NULL AND proposed_by IS NOT NULL;

CREATE TABLE IF NOT EXISTS trip_rules (
    trip_id              VARCHAR(255) PRIMARY KEY REFERENCES trips (id) ON DELETE CASCADE,
    -- «Dividi le spese in parti uguali» (default delle spese nuove; la quota di una spesa resta modificabile)
    split_equally        BOOLEAN      NOT NULL DEFAULT TRUE,
    -- «Chiudi i voti in automatico»: il voto del pasto senza scadenza si chiude N ore prima della tappa
    auto_close_votes     BOOLEAN      NOT NULL DEFAULT TRUE,
    auto_close_hours     INTEGER      NOT NULL DEFAULT 2,
    -- «Avvisami quando qualcuno propone»: push per i nuovi voti e i nuovi posti proposti
    notify_on_proposals  BOOLEAN      NOT NULL DEFAULT TRUE,
    updated_by           VARCHAR(255),
    updated_at           TIMESTAMPTZ  NOT NULL DEFAULT now(),
    CONSTRAINT ck_trip_rules_auto_close_hours CHECK (auto_close_hours BETWEEN 1 AND 12)
);

CREATE TABLE IF NOT EXISTS trip_payment_reminders (
    trip_id      VARCHAR(255) NOT NULL REFERENCES trips (id) ON DELETE CASCADE,
    creditor_id  VARCHAR(255) NOT NULL,
    debtor_id    VARCHAR(255) NOT NULL,
    last_sent_at TIMESTAMPTZ  NOT NULL,
    PRIMARY KEY (trip_id, creditor_id, debtor_id)
);
