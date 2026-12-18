package com.example.tripplanner.proposal;

import com.example.tripplanner.proposal.model.ProposalOption;
import com.example.tripplanner.proposal.model.ProposalVote;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Conteggio dei voti di un tipo di opzione (#201). Contano solo i voti dei membri attuali del gruppo; chi non
 * vota è astenuto (nessun quorum). Vince l'opzione più votata; con più opzioni a pari merito in testa c'è
 * pareggio (anche a zero voti). Con una sola opzione, quella vince sempre.
 *
 * @param voters  id dei membri che hanno votato ogni opzione, nell'ordine delle opzioni
 * @param counts  voti per opzione
 * @param leaders opzioni con il massimo dei voti
 */
public record ProposalTally(Map<String, List<String>> voters, Map<String, Integer> counts, List<String> leaders) {

    public static ProposalTally of(List<ProposalOption> options, List<ProposalVote> votes, String kind,
                                   Set<String> memberIds) {
        Map<String, List<String>> voters = new LinkedHashMap<>();
        for (ProposalOption o : options) {
            if (kind.equals(o.getKind())) voters.put(o.getId(), new ArrayList<>());
        }
        for (ProposalVote v : votes) {
            List<String> list = voters.get(v.getOptionId());
            if (kind.equals(v.getKind()) && list != null && memberIds.contains(v.getUserId())) list.add(v.getUserId());
        }
        Map<String, Integer> counts = new LinkedHashMap<>();
        voters.forEach((id, list) -> counts.put(id, list.size()));
        int max = counts.values().stream().mapToInt(Integer::intValue).max().orElse(0);
        List<String> leaders = counts.entrySet().stream().filter(e -> e.getValue() == max).map(Map.Entry::getKey).toList();
        return new ProposalTally(voters, counts, leaders);
    }

    /** L'unica opzione in testa, o null se c'è pareggio (o nessuna opzione). */
    public String winner() {
        return leaders.size() == 1 ? leaders.get(0) : null;
    }

    public boolean tied() {
        return leaders.size() > 1;
    }
}
