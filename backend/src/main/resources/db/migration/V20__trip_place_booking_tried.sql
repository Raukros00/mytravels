-- #236 Posti prenotati e provati (sezione Food: filtri «Prenotati» e «Provati»; Gruppo: «61 posti provati»).
--
-- Nuove colonne sui posti (trip_places_to_eat), tutte facoltative o con un default:
--   booked_for     per quante persone è prenotato (NULL = non prenotato);
--   booked_by/at   chi ha segnato la prenotazione e quando;
--   tried_manually provato segnato a mano (anche senza che la tappa sia nell'itinerario);
--   tried_at       quando è stato segnato a mano;
--   added_by       chi ha aggiunto il posto alla lista («· Marco» nella lista del Food).
--
-- «Provato» NON è salvato: è ricavato (tappa fatta, is_visited, OPPURE tried_manually). Così i posti già
-- «visitati» risultano provati senza toccare i dati, e togliere «fatta» dall'itinerario resta coerente.
--
-- Dati esistenti: nessuna riga viene modificata. Le colonne nuove sono NULL (non prenotato, autore
-- sconosciuto) o FALSE (nessun provato a mano). Idempotente: ADD COLUMN IF NOT EXISTS e vincoli creati solo
-- se mancano.

ALTER TABLE trip_places_to_eat ADD COLUMN IF NOT EXISTS booked_for     INTEGER;
ALTER TABLE trip_places_to_eat ADD COLUMN IF NOT EXISTS booked_by      VARCHAR(255);
ALTER TABLE trip_places_to_eat ADD COLUMN IF NOT EXISTS booked_at      TIMESTAMPTZ;
ALTER TABLE trip_places_to_eat ADD COLUMN IF NOT EXISTS tried_manually BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE trip_places_to_eat ADD COLUMN IF NOT EXISTS tried_at       TIMESTAMPTZ;
ALTER TABLE trip_places_to_eat ADD COLUMN IF NOT EXISTS added_by       VARCHAR(255);

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_trip_places_to_eat_booked_for') THEN
        -- NOT VALID: il vincolo vale per le scritture nuove senza ricontrollare le righe esistenti
        -- (comunque tutte NULL, la colonna è nuova).
        ALTER TABLE trip_places_to_eat
            ADD CONSTRAINT ck_trip_places_to_eat_booked_for CHECK (booked_for IS NULL OR booked_for BETWEEN 1 AND 99) NOT VALID;
    END IF;
END $$;
