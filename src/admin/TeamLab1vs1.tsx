import { useEffect, useMemo, useState } from "react";
import { loadSharedEngineSettings } from "../engine/engineSettings";
import type { Combat } from "../types";
import type { Hero } from "../data/heroes";
import { addCombat } from "../storage/combatStorage";

type FormationResult = { wins: number; losses: number };
type MatchupResult = {
  heroId: string;
  wins: number;
  losses: number;
  formations: number;
  winRate: number;
  battles: number;
};

interface Props {
  open: boolean;
  combats: Combat[];
  heroes: Hero[];
  initialEnemyIds?: string[];
  onClose: () => void;
  onBack: () => void;
  onCombatSaved: (combat: Combat) => void;
}

function cleanTeam(ids: string[] | null | undefined): string[] {
  return [...new Set((ids ?? []).filter((id) => typeof id === "string" && id.length > 0))].sort();
}

function key(ids: string[]): string {
  return cleanTeam(ids).join("|");
}

type ExactHistory = { wins: number; losses: number; total: number };

function buildExactHistoryIndex(combats: Combat[]): Map<string, ExactHistory> {
  const index = new Map<string, ExactHistory>();
  for (const combat of combats) {
    const myTeam = cleanTeam(combat.my_heroes);
    const enemyTeam = cleanTeam(combat.enemy_heroes);
    if (myTeam.length !== 5 || enemyTeam.length !== 5) continue;

    const myKey = key(myTeam);
    const enemyKey = key(enemyTeam);
    const myEntryKey = `${myKey}::${enemyKey}`;
    const enemyEntryKey = `${enemyKey}::${myKey}`;
    const myResult = index.get(myEntryKey) ?? { wins: 0, losses: 0, total: 0 };
    const enemyResult = index.get(enemyEntryKey) ?? { wins: 0, losses: 0, total: 0 };

    if (combat.won) {
      myResult.wins += 1;
      enemyResult.losses += 1;
    } else {
      myResult.losses += 1;
      enemyResult.wins += 1;
    }
    myResult.total += 1;
    enemyResult.total += 1;
    index.set(myEntryKey, myResult);
    index.set(enemyEntryKey, enemyResult);
  }
  return index;
}

function HeroPortrait({ id, name, className = "" }: { id: string; name: string; className?: string }) {
  return (
    <img
      src={`/heroes_portrait/${id}.png`}
      alt={name}
      loading="lazy"
      className={`shrink-0 rounded-md object-cover ${className}`}
      onError={(event) => { event.currentTarget.style.display = "none"; }}
    />
  );
}

function getMatchups(combats: Combat[], targetIds: string[], minBattles: number) {
  const result = new Map<string, MatchupResult[]>();

  for (const targetId of targetIds) {
    const byHero = new Map<string, Map<string, FormationResult>>();

    for (const combat of combats) {
      const myTeam = cleanTeam(combat.my_heroes);
      const enemyTeam = cleanTeam(combat.enemy_heroes);
      if (myTeam.length !== 5 || enemyTeam.length !== 5) continue;

      const perspectives = [
        { candidates: myTeam, targetTeam: enemyTeam, won: combat.won },
        { candidates: enemyTeam, targetTeam: myTeam, won: !combat.won },
      ];

      for (const perspective of perspectives) {
        if (!perspective.targetTeam.includes(targetId)) continue;
        const formationKey = key(perspective.targetTeam);
        for (const heroId of perspective.candidates) {
          const formations = byHero.get(heroId) ?? new Map<string, FormationResult>();
          const stats = formations.get(formationKey) ?? { wins: 0, losses: 0 };
          if (perspective.won) stats.wins += 1;
          else stats.losses += 1;
          formations.set(formationKey, stats);
          byHero.set(heroId, formations);
        }
      }
    }

    const rows: MatchupResult[] = [];
    for (const [heroId, formations] of byHero) {
      const eligible = [...formations.values()].filter((item) => item.wins + item.losses >= minBattles);
      if (eligible.length === 0) continue;
      const wins = eligible.reduce((sum, item) => sum + item.wins, 0);
      const losses = eligible.reduce((sum, item) => sum + item.losses, 0);
      const rates = eligible.map((item) => item.wins / (item.wins + item.losses));
      rows.push({
        heroId,
        wins,
        losses,
        formations: eligible.length,
        winRate: rates.reduce((sum, rate) => sum + rate, 0) / rates.length,
        battles: wins + losses,
      });
    }
    rows.sort((a, b) => b.formations - a.formations || b.battles - a.battles || b.winRate - a.winRate);
    result.set(targetId, rows);
  }
  return result;
}

export default function TeamLab1vs1({ open, combats, heroes, initialEnemyIds = [], onClose, onBack, onCombatSaved }: Props) {
  const [enemyIds, setEnemyIds] = useState<string[]>([]);
  const [selectedTeam, setSelectedTeam] = useState<string[]>([]);
  const [minBattles, setMinBattles] = useState(3);
  const [savingResult, setSavingResult] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [generationNotice, setGenerationNotice] = useState("");

  useEffect(() => {
    if (!open) return;
    setEnemyIds(initialEnemyIds.filter((id) => heroes.some((hero) => hero.id === id)).slice(0, 5));
    setSelectedTeam([]);
    setGenerationNotice("");
    let active = true;
    loadSharedEngineSettings()
      .then((settings) => {
        if (active) setMinBattles(Math.max(1, Math.floor(settings.advanced.historicalTeamMinBattles)));
      })
      .catch((error) => console.error("Impossible de charger le seuil des statistiques :", error));
    return () => { active = false; };
  }, [open, initialEnemyIds, heroes]);

  const heroNames = useMemo(() => new Map(heroes.map((hero) => [hero.id, hero.name])), [heroes]);
  const heroesByUsage = useMemo(() => {
    const usage = new Map<string, number>();
    for (const combat of combats) {
      for (const heroId of [...(combat.my_heroes ?? []), ...(combat.enemy_heroes ?? [])]) {
        usage.set(heroId, (usage.get(heroId) ?? 0) + 1);
      }
    }
    return [...heroes].sort((a, b) =>
      (usage.get(b.id) ?? 0) - (usage.get(a.id) ?? 0) ||
      a.name.localeCompare(b.name, "fr")
    );
  }, [heroes, combats]);
  const matchups = useMemo(() => getMatchups(combats, enemyIds, minBattles), [combats, enemyIds, minBattles]);
  const enemyKey = key(enemyIds);
  const selectedKey = key(selectedTeam);

  const exactHistoryIndex = useMemo(() => buildExactHistoryIndex(combats), [combats]);
  const exactHistory = useMemo(() => {
    if (enemyIds.length !== 5 || selectedTeam.length !== 5) return null;
    return exactHistoryIndex.get(`${selectedKey}::${enemyKey}`) ?? { wins: 0, losses: 0, total: 0 };
  }, [exactHistoryIndex, enemyKey, selectedKey, enemyIds.length, selectedTeam.length]);

  if (!open) return null;

  function toggleEnemy(id: string) {
    setEnemyIds((current) => current.includes(id)
      ? current.filter((value) => value !== id)
      : current.length < 5 ? [...current, id] : current);
    setSelectedTeam([]);
    setGenerationNotice("");
  }

  function toggleTeamHero(id: string) {
    setGenerationNotice("");
    setSelectedTeam((current) => current.includes(id)
      ? current.filter((value) => value !== id)
      : current.length < 5 ? [...current, id] : current);
  }

  async function saveCombatResult(won: boolean) {
    if (selectedTeam.length !== 5 || enemyIds.length !== 5 || savingResult) return;
    setSavingResult(true);
    setSaveError("");
    try {
      const saved = await addCombat({ my_heroes: [...selectedTeam], enemy_heroes: [...enemyIds], won });
      onCombatSaved(saved);
      setGenerationNotice("Résultat enregistré. Les statistiques et la vérification de l'historique ont été actualisées.");
    } catch (error) {
      console.error("Erreur d'enregistrement du résultat :", error);
      setSaveError(error instanceof Error ? error.message : "Impossible d'enregistrer le combat.");
    } finally {
      setSavingResult(false);
    }
  }

  function generateTeamAutomatically() {
    const searchDepth = 12;
    const pools = enemyIds.map((targetId) => (matchups.get(targetId) ?? []).slice(0, searchDepth));
    const teamScores = new Map<string, { team: string[]; score: number }>();

    function explore(column: number, team: string[], used: Set<string>, score: number) {
      if (column === 5) {
        const teamKey = key(team);
        const previous = teamScores.get(teamKey);
        if (!previous || score < previous.score) {
          teamScores.set(teamKey, { team: [...team], score });
        }
        return;
      }

      pools[column].forEach((row, rank) => {
        if (used.has(row.heroId)) return;
        const nextUsed = new Set(used);
        nextUsed.add(row.heroId);
        explore(column + 1, [...team, row.heroId], nextUsed, score + rank);
      });
    }

    explore(0, [], new Set<string>(), 0);

    let bestUntested: { team: string[]; score: number } | null = null;
    let bestTested: { team: string[]; score: number; history: ExactHistory } | null = null;

    for (const candidate of teamScores.values()) {
      const history = exactHistoryIndex.get(`${key(candidate.team)}::${enemyKey}`) ?? { wins: 0, losses: 0, total: 0 };
      if (history.total === 0) {
        if (!bestUntested || candidate.score < bestUntested.score) bestUntested = candidate;
        continue;
      }

      const rate = history.wins / history.total;
      const bestRate = bestTested ? bestTested.history.wins / bestTested.history.total : -1;
      if (
        !bestTested ||
        rate > bestRate ||
        (rate === bestRate && history.total > bestTested.history.total) ||
        (rate === bestRate && history.total === bestTested.history.total && candidate.score < bestTested.score)
      ) {
        bestTested = { ...candidate, history };
      }
    }

    if (bestUntested) {
      setSelectedTeam(bestUntested.team);
      setGenerationNotice("Équipe jamais testée trouvée parmi les 12 premiers héros de chaque classement.");
    } else if (bestTested) {
      setSelectedTeam(bestTested.team);
      setGenerationNotice("Toutes les combinaisons explorées ont déjà été testées. La meilleure équipe selon son historique exact a été sélectionnée.");
    } else {
      const fallback: string[] = [];
      for (const targetId of enemyIds) {
        const nextHero = (matchups.get(targetId) ?? []).find((row) => !fallback.includes(row.heroId));
        if (nextHero) fallback.push(nextHero.heroId);
      }
      setSelectedTeam(fallback);
      setGenerationNotice("Pas assez de héros distincts dans les classements pour former cinq équipes complètes.");
    }
  }

  const selectedEnemyHeroes = enemyIds.map((id) => heroes.find((hero) => hero.id === id)).filter((hero): hero is Hero => Boolean(hero));

  return (
    <div className="fixed inset-0 z-[79] flex items-center justify-center bg-black/75 p-2 backdrop-blur-sm sm:p-4" onClick={onClose} role="presentation">
      <section className="ui-modal flex h-[96vh] w-full max-w-[1800px] flex-col overflow-hidden rounded-3xl border shadow-2xl" role="dialog" aria-modal="true" aria-labelledby="team-lab-1v1-title" onClick={(event) => event.stopPropagation()}>
        <header className="ui-modal-header shrink-0 p-4 sm:p-6">
          <div className="ui-modal-header-inner">
            <div>
              <h2 id="team-lab-1v1-title" className="ui-text-primary text-xl font-black">⚔️ Team Lab — 1vs1</h2>
              <p className="ui-text-secondary mt-1 text-xs sm:text-sm">Top 5 des héros alliés contre chacun des cinq héros ennemis, calculés indépendamment.</p>
            </div>
            <button type="button" onClick={onClose} className="ui-button-icon" aria-label="Fermer">✕</button>
          </div>
        </header>

        <div className="shrink-0 space-y-3 px-4 pt-4 sm:px-6">
          <div>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h3 className="ui-text-primary text-sm font-black">1. Choisir la formation ennemie ({enemyIds.length}/5)</h3>
              <button type="button" className="ui-button" onClick={() => { setEnemyIds([]); setSelectedTeam([]); setGenerationNotice(""); }}>Effacer</button>
            </div>
            <div className="max-h-40 overflow-y-auto overscroll-contain rounded-xl border ui-divider p-2 pr-3 sm:max-h-44">
              <div className="flex flex-wrap gap-2">
              {heroesByUsage.map((hero) => {
                const active = enemyIds.includes(hero.id);
                return (
                  <button key={hero.id} type="button" onClick={() => toggleEnemy(hero.id)} disabled={!active && enemyIds.length >= 5} className={active ? "ui-button-success flex items-center gap-2" : "ui-button flex items-center gap-2"}>
                    <HeroPortrait id={hero.id} name={hero.name} className="h-8 w-8" />
                    <span>{hero.name}</span>
                  </button>
                );
              })}
              </div>
            </div>
          </div>
          <p className="ui-text-secondary text-xs">Le seuil actuel est de {minBattles} combats par formation ennemie. Les formations sous ce seuil sont exclues. Le taux affiché est la moyenne des taux de victoire par formation ennemie distincte.</p>
        </div>

        <div className="min-h-0 flex-1 overflow-auto p-4 sm:p-6">
          {enemyIds.length !== 5 ? (
            <p className="ui-text-secondary py-10 text-center text-sm">Sélectionne cinq héros ennemis pour afficher les cinq classements indépendants.</p>
          ) : (
            <>
              <h3 className="ui-text-primary mb-3 text-sm font-black">2. Top 5 contre chaque héros ennemi</h3>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[900px] border-collapse text-sm">
                  <thead className="sticky top-0 z-10 bg-[var(--ui-panel-alt)]">
                    <tr className="border-b ui-divider">
                      <th className="px-3 py-3 text-left ui-text-secondary">Rang</th>
                      {selectedEnemyHeroes.map((hero) => <th key={hero.id} className="px-3 py-3 text-center ui-text-primary"><div className="flex flex-col items-center gap-1"><HeroPortrait id={hero.id} name={hero.name} className="h-12 w-12" /><span>{hero.name}</span></div></th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {[0, 1, 2, 3, 4].map((rank) => (
                      <tr key={rank} className="border-b ui-divider">
                        <th className="px-3 py-3 text-left ui-text-secondary">{rank + 1}</th>
                        {enemyIds.map((targetId) => {
                          const row = matchups.get(targetId)?.slice(0, 5)[rank];
                          const chosen = row ? selectedTeam.includes(row.heroId) : false;
                          return <td key={targetId} className="px-3 py-3 align-top">
                            {row ? (
                              <button type="button" onClick={() => toggleTeamHero(row.heroId)} disabled={!chosen && selectedTeam.length >= 5} className={chosen ? "w-full rounded-lg border border-emerald-500 bg-emerald-500/10 p-2 text-left" : "w-full rounded-lg border ui-divider p-2 text-left hover:bg-white/[0.04]"}>
                                <span className="flex items-center gap-2">
                                  <HeroPortrait id={row.heroId} name={heroNames.get(row.heroId) ?? row.heroId} className="h-9 w-9" />
                                  <span className="min-w-0">
                                    <span className="block font-bold ui-text-primary">{heroNames.get(row.heroId) ?? row.heroId}</span>
                                    <span className="mt-1 block font-black text-emerald-400">{(row.winRate * 100).toFixed(1).replace(".", ",")} %</span>
                                    <span className="ui-text-secondary block text-[10px]">{row.wins} V · {row.losses} D · {row.formations} formations</span>
                                  </span>
                                </span>
                              </button>
                            ) : <span className="ui-text-muted text-xs">Données insuffisantes</span>}
                          </td>;
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <section className="ui-panel-alt mt-6 rounded-xl border p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="ui-text-primary text-sm font-black">3. Vérifier une équipe complète ({selectedTeam.length}/5)</h3>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" className="ui-button-success" onClick={generateTeamAutomatically} disabled={enemyIds.length !== 5 || enemyIds.every((id) => (matchups.get(id)?.length ?? 0) === 0)}>✨ Générer automatiquement</button>
                    <button type="button" className="ui-button" onClick={() => { setSelectedTeam([]); setGenerationNotice(""); }}>Vider l'équipe</button>
                  </div>
                </div>
                <p className="ui-text-secondary mt-1 text-xs">La génération cherche d'abord une équipe jamais testée parmi les 12 premiers héros de chaque classement. Si elle n'en trouve aucune, elle sélectionne la meilleure équipe déjà testée. Tu peux aussi composer l'équipe manuellement.</p>
                {generationNotice && <p className="mt-2 text-xs font-semibold text-amber-400">{generationNotice}</p>}
                <div className="mt-3 flex flex-wrap gap-2">
                  {selectedTeam.map((id) => <span key={id} className="ui-chip inline-flex items-center gap-2"><HeroPortrait id={id} name={heroNames.get(id) ?? id} className="h-7 w-7" />{heroNames.get(id) ?? id}</span>)}
                  {selectedTeam.length === 0 && <span className="ui-text-muted text-xs">Aucun héros sélectionné.</span>}
                </div>
                {selectedTeam.length > 0 && selectedTeam.length < 5 && <p className="mt-2 text-xs text-amber-400">Seulement {selectedTeam.length} héros distinct(s) disponibles dans les classements pour cette sélection.</p>}
                {selectedTeam.length === 5 && enemyIds.length === 5 && (
                  <div className="mt-4 flex flex-wrap gap-2">
                    <button type="button" className="ui-button-success" disabled={savingResult} onClick={() => void saveCombatResult(true)}>{savingResult ? "Enregistrement…" : "✓ Gagné"}</button>
                    <button type="button" className="ui-button-danger" disabled={savingResult} onClick={() => void saveCombatResult(false)}>{savingResult ? "Enregistrement…" : "✕ Perdu"}</button>
                  </div>
                )}
                {saveError && <p role="alert" className="mt-2 text-xs text-rose-400">{saveError}</p>}
                {exactHistory && selectedTeam.length === 5 && (
                  <div className="mt-3 rounded-lg border ui-divider p-3">
                    {exactHistory.total === 0 ? (
                      <p className="text-sm font-bold text-amber-400">Jamais testée contre cette formation ennemie.</p>
                    ) : (
                      <>
                        <p className="text-sm font-bold ui-text-primary">Formation déjà testée : {exactHistory.total} combat(s)</p>
                        <p className="mt-1 text-sm"><span className="font-bold text-emerald-400">{exactHistory.wins} victoires</span> · <span className="font-bold text-rose-400">{exactHistory.losses} défaites</span> · <span className="font-bold ui-text-primary">{(exactHistory.wins / exactHistory.total * 100).toFixed(1).replace(".", ",")} %</span></p>
                        {exactHistory.total < minBattles && <p className="mt-1 text-xs text-amber-400">Peu de données : cette formation n'atteint pas le seuil de {minBattles} combats.</p>}
                      </>
                    )}
                  </div>
                )}
              </section>
            </>
          )}
        </div>

        <footer className="ui-modal-footer flex shrink-0 justify-between gap-2 px-4 py-3 sm:px-5 sm:py-4">
          <button type="button" onClick={onBack} className="ui-button">← Retour</button>
          <button type="button" onClick={onClose} className="ui-button">Fermer</button>
        </footer>
      </section>
    </div>
  );
}
