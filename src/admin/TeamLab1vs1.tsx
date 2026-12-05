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

export default function TeamLab1vs1({ open, combats, heroes, onClose, onBack, onCombatSaved }: Props) {
  const [enemyIds, setEnemyIds] = useState<string[]>([]);
  const [selectedTeam, setSelectedTeam] = useState<string[]>([]);
  const [minBattles, setMinBattles] = useState(3);
  const [savingResult, setSavingResult] = useState(false);
  const [saveError, setSaveError] = useState("");

  useEffect(() => {
    if (!open) return;
    let active = true;
    loadSharedEngineSettings()
      .then((settings) => {
        if (active) setMinBattles(Math.max(1, Math.floor(settings.advanced.historicalTeamMinBattles)));
      })
      .catch((error) => console.error("Impossible de charger le seuil des statistiques :", error));
    return () => { active = false; };
  }, [open]);

  const heroNames = useMemo(() => new Map(heroes.map((hero) => [hero.id, hero.name])), [heroes]);
  const matchups = useMemo(() => getMatchups(combats, enemyIds, minBattles), [combats, enemyIds, minBattles]);
  const enemyKey = key(enemyIds);
  const selectedKey = key(selectedTeam);

  const exactHistory = useMemo(() => {
    if (enemyIds.length !== 5 || selectedTeam.length !== 5) return null;
    let wins = 0;
    let losses = 0;
    for (const combat of combats) {
      const myTeam = key(combat.my_heroes);
      const enemyTeam = key(combat.enemy_heroes);
      if (myTeam === selectedKey && enemyTeam === enemyKey) {
        if (combat.won) wins += 1;
        else losses += 1;
      } else if (myTeam === enemyKey && enemyTeam === selectedKey) {
        if (combat.won) losses += 1;
        else wins += 1;
      }
    }
    return { wins, losses, total: wins + losses };
  }, [combats, enemyKey, selectedKey, enemyIds.length, selectedTeam.length]);

  if (!open) return null;

  function toggleEnemy(id: string) {
    setEnemyIds((current) => current.includes(id)
      ? current.filter((value) => value !== id)
      : current.length < 5 ? [...current, id] : current);
    setSelectedTeam([]);
  }

  function toggleTeamHero(id: string) {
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
    } catch (error) {
      console.error("Erreur d'enregistrement du résultat :", error);
      setSaveError(error instanceof Error ? error.message : "Impossible d'enregistrer le combat.");
    } finally {
      setSavingResult(false);
    }
  }

  function generateTeamAutomatically() {
    const generated: string[] = [];
    for (const targetId of enemyIds) {
      const ranking = matchups.get(targetId) ?? [];
      const nextHero = ranking.find((row) => !generated.includes(row.heroId));
      if (nextHero) generated.push(nextHero.heroId);
    }
    setSelectedTeam(generated);
  }

  const selectedEnemyHeroes = enemyIds.map((id) => heroes.find((hero) => hero.id === id)).filter((hero): hero is Hero => Boolean(hero));

  return (
    <div className="fixed inset-0 z-[79] flex items-center justify-center bg-black/75 p-2 backdrop-blur-sm sm:p-4" onClick={onClose} role="presentation">
      <section className="ui-modal flex h-[94vh] w-full max-w-7xl flex-col overflow-hidden rounded-3xl border shadow-2xl" role="dialog" aria-modal="true" aria-labelledby="team-lab-1v1-title" onClick={(event) => event.stopPropagation()}>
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
              <button type="button" className="ui-button" onClick={() => { setEnemyIds([]); setSelectedTeam([]); }}>Effacer</button>
            </div>
            <div className="flex flex-wrap gap-2">
              {heroes.map((hero) => {
                const active = enemyIds.includes(hero.id);
                return <button key={hero.id} type="button" onClick={() => toggleEnemy(hero.id)} disabled={!active && enemyIds.length >= 5} className={active ? "ui-button-success" : "ui-button"}>{hero.name}</button>;
              })}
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
                      {selectedEnemyHeroes.map((hero) => <th key={hero.id} className="px-3 py-3 text-left ui-text-primary">{hero.name}</th>)}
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
                                <span className="block font-bold ui-text-primary">{heroNames.get(row.heroId) ?? row.heroId}</span>
                                <span className="mt-1 block font-black text-emerald-400">{(row.winRate * 100).toFixed(1).replace(".", ",")} %</span>
                                <span className="ui-text-secondary block text-[10px]">{row.wins} V · {row.losses} D · {row.formations} formations</span>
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
                    <button type="button" className="ui-button" onClick={() => setSelectedTeam([])}>Vider l'équipe</button>
                  </div>
                </div>
                <p className="ui-text-secondary mt-1 text-xs">Clique sur les héros des classements pour composer une équipe de cinq héros, puis vérifie si cette formation exacte a déjà affronté les cinq ennemis sélectionnés.</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {selectedTeam.map((id) => <span key={id} className="ui-chip">{heroNames.get(id) ?? id}</span>)}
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
