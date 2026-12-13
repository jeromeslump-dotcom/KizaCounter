import { useEffect, useMemo, useState } from "react";
import { loadSharedEngineSettings } from "../engine/engineSettings";
import type { Combat } from "../types";
import type { Hero } from "../data/heroes";
import { addCombat } from "../storage/combatStorage";
import { getTeamOrder } from "../storage/teamOrderStorage";

type AssociationSize = 2 | 3;
type AssociationResult = {
  ids: string[];
  wins: number;
  losses: number;
  formations: number;
  winRate: number;
  battles: number;
};
type FormationResult = { wins: number; losses: number };
type ExactHistory = { wins: number; losses: number; total: number };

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
function key(ids: string[]): string { return cleanTeam(ids).join("|"); }
function combinations(ids: string[], size: AssociationSize): string[][] {
  const result: string[][] = [];
  function visit(start: number, selected: string[]) {
    if (selected.length === size) { result.push(selected); return; }
    for (let i = start; i <= ids.length - (size - selected.length); i++) {
      visit(i + 1, [...selected, ids[i]]);
    }
  }
  visit(0, []);
  return result;
}
function buildExactHistoryIndex(combats: Combat[]): Map<string, ExactHistory> {
  const index = new Map<string, ExactHistory>();
  for (const combat of combats) {
    const mine = cleanTeam(combat.my_heroes);
    const enemy = cleanTeam(combat.enemy_heroes);
    if (mine.length !== 5 || enemy.length !== 5) continue;
    const myKey = key(mine), enemyKey = key(enemy);
    const myEntry = index.get(`${myKey}::${enemyKey}`) ?? { wins: 0, losses: 0, total: 0 };
    const enemyEntry = index.get(`${enemyKey}::${myKey}`) ?? { wins: 0, losses: 0, total: 0 };
    if (combat.won) { myEntry.wins++; enemyEntry.losses++; }
    else { myEntry.losses++; enemyEntry.wins++; }
    myEntry.total++; enemyEntry.total++;
    index.set(`${myKey}::${enemyKey}`, myEntry);
    index.set(`${enemyKey}::${myKey}`, enemyEntry);
  }
  return index;
}

/**
 * Même logique que Stats — Associations de héros :
 * les deux côtés du combat sont comptabilisés, les résultats sont regroupés
 * par formation complète et seules les formations ayant atteint le seuil
 * configuré sont retenues. Ici, on limite les combats aux adversaires qui
 * partagent au moins un héros avec la sélection ennemie du Team Lab.
 */
function getAssociationStats(combats: Combat[], enemyIds: string[], size: AssociationSize, minBattles: number): AssociationResult[] {
  const stats = new Map<string, Map<string, FormationResult>>();
  const selectedEnemies = new Set(enemyIds);
  for (const combat of combats) {
    const mine = cleanTeam(combat.my_heroes);
    const enemy = cleanTeam(combat.enemy_heroes);
    if (mine.length !== 5 || enemy.length !== 5) continue;
    const sides = [
      { team: mine, opponents: enemy, won: combat.won },
      { team: enemy, opponents: mine, won: !combat.won },
    ];
    for (const side of sides) {
      if (!side.opponents.some((id) => selectedEnemies.has(id))) continue;
      const formationKey = key(side.team);
      for (const ids of combinations(side.team, size)) {
        const associationKey = ids.join("|");
        const byFormation = stats.get(associationKey) ?? new Map<string, FormationResult>();
        const result = byFormation.get(formationKey) ?? { wins: 0, losses: 0 };
        if (side.won) result.wins++; else result.losses++;
        byFormation.set(formationKey, result);
        stats.set(associationKey, byFormation);
      }
    }
  }
  const rows: AssociationResult[] = [];
  for (const [associationKey, formations] of stats) {
    const eligible = [...formations.values()].filter((row) => row.wins + row.losses >= minBattles);
    if (!eligible.length) continue;
    const wins = eligible.reduce((sum, row) => sum + row.wins, 0);
    const losses = eligible.reduce((sum, row) => sum + row.losses, 0);
    const rates = eligible.map((row) => row.wins / (row.wins + row.losses));
    rows.push({
      ids: associationKey.split("|"), wins, losses, formations: eligible.length,
      battles: wins + losses,
      winRate: rates.reduce((sum, rate) => sum + rate, 0) / rates.length,
    });
  }
  return rows.sort((a, b) =>
    b.formations - a.formations || b.battles - a.battles || b.winRate - a.winRate || key(a.ids).localeCompare(key(b.ids))
  );
}

function HeroPortrait({ id, name, className = "" }: { id: string; name: string; className?: string }) {
  return <img src={`/heroes_portrait/${id}.png`} alt={name} loading="lazy"
    className={`shrink-0 rounded-md object-cover ${className}`}
    onError={(event) => { event.currentTarget.style.display = "none"; }} />;
}

export default function TeamLab1vs1({ open, combats, heroes, initialEnemyIds = [], onClose, onBack, onCombatSaved }: Props) {
  const [enemyIds, setEnemyIds] = useState<string[]>([]);
  const [selectedTrio, setSelectedTrio] = useState<string[]>([]);
  const [selectedDuo, setSelectedDuo] = useState<string[]>([]);
  const [minBattles, setMinBattles] = useState(3);
  const [savingResult, setSavingResult] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [generationNotice, setGenerationNotice] = useState("");
  const [knownTeamOrder, setKnownTeamOrder] = useState<string[] | null>(null);

  useEffect(() => {
    if (!open) return;
    setEnemyIds(initialEnemyIds.filter((id) => heroes.some((hero) => hero.id === id)).slice(0, 5));
    setSelectedTrio([]); setSelectedDuo([]); setGenerationNotice(""); setSaveError("");
    let active = true;
    loadSharedEngineSettings()
      .then((settings) => { if (active) setMinBattles(Math.max(1, Math.floor(settings.advanced.historicalTeamMinBattles))); })
      .catch((error) => console.error("Impossible de charger le seuil des statistiques :", error));
    return () => { active = false; };
  }, [open, initialEnemyIds, heroes]);

  const heroNames = useMemo(() => new Map(heroes.map((hero) => [hero.id, hero.name])), [heroes]);
  const heroesByUsage = useMemo(() => {
    const usage = new Map<string, number>();
    for (const combat of combats) for (const id of [...(combat.my_heroes ?? []), ...(combat.enemy_heroes ?? [])]) usage.set(id, (usage.get(id) ?? 0) + 1);
    return [...heroes].sort((a, b) => (usage.get(b.id) ?? 0) - (usage.get(a.id) ?? 0) || a.name.localeCompare(b.name, "fr"));
  }, [heroes, combats]);
  const trios = useMemo(() => getAssociationStats(combats, enemyIds, 3, minBattles), [combats, enemyIds, minBattles]);
  const duos = useMemo(() => getAssociationStats(combats, enemyIds, 2, minBattles), [combats, enemyIds, minBattles]);
  const selectedTeam = [...selectedTrio, ...selectedDuo];
  const orderedTeam = knownTeamOrder && key(knownTeamOrder) === key(selectedTeam) ? knownTeamOrder : selectedTeam;
  const enemyKey = key(enemyIds);

  useEffect(() => {
    let cancelled = false;
    setKnownTeamOrder(null);
    if (selectedTeam.length !== 5) return () => { cancelled = true; };
    getTeamOrder(selectedTeam)
      .then((order) => {
        if (!cancelled && order?.length === 5 && key(order) === key(selectedTeam)) setKnownTeamOrder(order);
      })
      .catch((error) => console.error("Impossible de charger l'ordre connu de l'équipe :", error));
    return () => { cancelled = true; };
  }, [selectedTeam.join("|")]);
  const exactHistoryIndex = useMemo(() => buildExactHistoryIndex(combats), [combats]);
  const exactHistory = useMemo(() => {
    if (enemyIds.length !== 5 || selectedTeam.length !== 5) return null;
    return exactHistoryIndex.get(`${key(selectedTeam)}::${enemyKey}`) ?? { wins: 0, losses: 0, total: 0 };
  }, [exactHistoryIndex, enemyKey, enemyIds.length, selectedTeam.join("|")]);

  if (!open) return null;

  function toggleEnemy(id: string) {
    setEnemyIds((current) => current.includes(id) ? current.filter((value) => value !== id) : current.length < 5 ? [...current, id] : current);
    setSelectedTrio([]); setSelectedDuo([]); setGenerationNotice("");
  }
  function chooseTrio(ids: string[]) {
    setSelectedTrio(ids);
    if (ids.some((id) => selectedDuo.includes(id))) setSelectedDuo([]);
    setGenerationNotice("");
  }
  function chooseDuo(ids: string[]) {
    if (ids.some((id) => selectedTrio.includes(id))) return;
    setSelectedDuo(ids);
    setGenerationNotice("");
  }
  async function saveCombatResult(won: boolean) {
    if (orderedTeam.length !== 5 || enemyIds.length !== 5 || savingResult) return;
    setSavingResult(true); setSaveError("");
    try {
      const saved = await addCombat({ my_heroes: orderedTeam, enemy_heroes: [...enemyIds], won });
      onCombatSaved(saved);
      setGenerationNotice("Résultat enregistré. Les statistiques et la vérification de l'historique ont été actualisées.");
    } catch (error) {
      console.error("Erreur d'enregistrement du résultat :", error);
      setSaveError(error instanceof Error ? error.message : "Impossible d'enregistrer le combat.");
    } finally { setSavingResult(false); }
  }

  function generateTeamAutomatically() {
    const trioPool = trios.slice(0, 15);
    const duoPool = duos.slice(0, 20);
    let bestUntested: { team: string[]; score: number } | null = null;
    let bestTested: { team: string[]; score: number; history: ExactHistory } | null = null;
    for (let ti = 0; ti < trioPool.length; ti++) {
      for (let di = 0; di < duoPool.length; di++) {
        const trio = trioPool[ti], duo = duoPool[di];
        if (duo.ids.some((id) => trio.ids.includes(id))) continue;
        const team = [...trio.ids, ...duo.ids];
        if (new Set(team).size !== 5) continue;
        const score = ti + di;
        const history = exactHistoryIndex.get(`${key(team)}::${enemyKey}`) ?? { wins: 0, losses: 0, total: 0 };
        if (history.total === 0) {
          if (!bestUntested || score < bestUntested.score) bestUntested = { team, score };
        } else {
          const rate = history.wins / history.total;
          const bestRate = bestTested ? bestTested.history.wins / bestTested.history.total : -1;
          if (!bestTested || rate > bestRate || (rate === bestRate && history.total > bestTested.history.total) ||
            (rate === bestRate && history.total === bestTested.history.total && score < bestTested.score)) {
            bestTested = { team, score, history };
          }
        }
      }
    }
    if (bestUntested) {
      setSelectedTrio(bestUntested.team.slice(0, 3)); setSelectedDuo(bestUntested.team.slice(3));
      setGenerationNotice("Équipe jamais testée trouvée en combinant les meilleurs trios et duos.");
    } else if (bestTested) {
      setSelectedTrio(bestTested.team.slice(0, 3)); setSelectedDuo(bestTested.team.slice(3));
      setGenerationNotice("Toutes les combinaisons explorées ont déjà été testées. La meilleure selon son historique exact a été sélectionnée.");
    } else {
      setSelectedTrio([]); setSelectedDuo([]);
      setGenerationNotice("Pas assez d'associations distinctes et compatibles pour composer une équipe complète.");
    }
  }

  const selectedEnemyHeroes = enemyIds.map((id) => heroes.find((hero) => hero.id === id)).filter((hero): hero is Hero => Boolean(hero));
  const renderAssociation = (row: AssociationResult, size: AssociationSize, selected: boolean, disabled: boolean, onClick: () => void) => (
    <button key={key(row.ids)} type="button" onClick={onClick} disabled={disabled}
      className={`flex w-full items-center justify-between gap-3 rounded-xl border p-3 text-left transition ${selected ? "border-emerald-500 bg-emerald-500/10" : "ui-divider hover:bg-white/[0.04]"} ${disabled ? "cursor-not-allowed opacity-40" : ""}`}>
      <span className="flex min-w-0 items-center gap-2">
        <span className="flex -space-x-1">{row.ids.map((id) => <HeroPortrait key={id} id={id} name={heroNames.get(id) ?? id} className={size === 3 ? "h-10 w-10 border-2 border-[var(--ui-panel)]" : "h-9 w-9 border-2 border-[var(--ui-panel)]"} />)}</span>
        <span className="min-w-0"><span className="block font-bold ui-text-primary">{row.ids.map((id) => heroNames.get(id) ?? id).join(" + ")}</span>
          <span className="ui-text-secondary block text-[11px]">{row.formations} formations · {row.battles} combats · {row.wins} V / {row.losses} D</span></span>
      </span>
      <span className="shrink-0 text-sm font-black text-emerald-400">{(row.winRate * 100).toFixed(1).replace(".", ",")} %</span>
    </button>
  );

  return (
    <div className="fixed inset-0 z-[79] flex items-center justify-center bg-black/75 p-2 backdrop-blur-sm sm:p-4" onClick={onClose} role="presentation">
      <section className="ui-modal flex h-[96vh] w-full max-w-[1500px] flex-col overflow-hidden rounded-3xl border shadow-2xl" role="dialog" aria-modal="true" aria-labelledby="team-lab-1v1-title" onClick={(event) => event.stopPropagation()}>
        <header className="ui-modal-header shrink-0 p-4 sm:p-6"><div className="ui-modal-header-inner">
          <div><h2 id="team-lab-1v1-title" className="ui-text-primary text-xl font-black">⚔️ Team Lab — 1vs1</h2>
            <p className="ui-text-secondary mt-1 text-xs sm:text-sm">Composition basée sur les associations historiques : un trio + un duo complémentaire.</p></div>
          <button type="button" onClick={onClose} className="ui-button-icon" aria-label="Fermer">✕</button>
        </div></header>
        <div className="shrink-0 space-y-3 px-4 pt-4 sm:px-6">
          <div><div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h3 className="ui-text-primary text-sm font-black">1. Choisir la formation ennemie ({enemyIds.length}/5)</h3>
            <button type="button" className="ui-button" onClick={() => { setEnemyIds([]); setSelectedTrio([]); setSelectedDuo([]); setGenerationNotice(""); }}>Effacer</button>
          </div><div className="max-h-36 overflow-y-auto overscroll-contain rounded-xl border ui-divider p-2 pr-3">
            <div className="flex flex-wrap gap-2">{heroesByUsage.map((hero) => {
              const active = enemyIds.includes(hero.id);
              return <button key={hero.id} type="button" onClick={() => toggleEnemy(hero.id)} disabled={!active && enemyIds.length >= 5}
                className={active ? "ui-button-success flex items-center gap-2" : "ui-button flex items-center gap-2"}>
                <HeroPortrait id={hero.id} name={hero.name} className="h-8 w-8" /><span>{hero.name}</span></button>;
            })}</div>
          </div></div>
          <p className="ui-text-secondary text-xs">Seuil : {minBattles} combats minimum par formation complète. Les statistiques des associations reprennent la méthode de « Stats — Associations de héros » ; les combats retenus sont ceux dont l'équipe adverse partage au moins un héros avec la sélection ennemie.</p>
        </div>
        <div className="min-h-0 flex-1 overflow-auto p-4 sm:p-6">
          {enemyIds.length !== 5 ? <p className="ui-text-secondary py-10 text-center text-sm">Sélectionne cinq héros ennemis pour afficher les associations.</p> : <>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <h3 className="ui-text-primary text-sm font-black">2. Composer l'équipe : Trio + Duo</h3>
              <button type="button" className="ui-button-success" onClick={generateTeamAutomatically} disabled={!trios.length || !duos.length}>✨ Générer automatiquement</button>
            </div>
            <div className="grid gap-4 xl:grid-cols-2">
              <section className="ui-panel-alt rounded-xl border p-3"><h4 className="ui-text-primary mb-2 font-black">A. Choisir un trio ({selectedTrio.length}/3)</h4>
                <div className="max-h-[42vh] space-y-2 overflow-y-auto pr-1">{trios.slice(0, 30).map((row) => renderAssociation(row, 3, key(selectedTrio) === key(row.ids), false, () => chooseTrio(row.ids)))}
                  {!trios.length && <p className="ui-text-muted p-4 text-sm">Aucun trio avec suffisamment de données.</p>}</div>
              </section>
              <section className="ui-panel-alt rounded-xl border p-3"><h4 className="ui-text-primary mb-2 font-black">B. Choisir un duo complémentaire ({selectedDuo.length}/2)</h4>
                <div className="max-h-[42vh] space-y-2 overflow-y-auto pr-1">{duos.slice(0, 30).map((row) => {
                  const overlaps = row.ids.some((id) => selectedTrio.includes(id));
                  return renderAssociation(row, 2, key(selectedDuo) === key(row.ids), overlaps, () => chooseDuo(row.ids));
                })}{!duos.length && <p className="ui-text-muted p-4 text-sm">Aucun duo avec suffisamment de données.</p>}</div>
              </section>
            </div>
            <section className="ui-panel-alt mt-5 rounded-xl border p-4">
              <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="ui-text-primary text-sm font-black">3. Vérifier l'équipe complète ({selectedTeam.length}/5)</h3>
                <button type="button" className="ui-button" onClick={() => { setSelectedTrio([]); setSelectedDuo([]); setGenerationNotice(""); }}>Vider l'équipe</button></div>
              {generationNotice && <p className="mt-2 text-xs font-semibold text-amber-400">{generationNotice}</p>}
              <div className="mt-3 flex flex-wrap gap-2">{orderedTeam.map((id) => <span key={id} className="ui-chip inline-flex items-center gap-2"><HeroPortrait id={id} name={heroNames.get(id) ?? id} className="h-8 w-8" />{heroNames.get(id) ?? id}</span>)}
                {!selectedTeam.length && <span className="ui-text-muted text-xs">Sélectionne un trio et un duo sans héros commun.</span>}</div>
              {orderedTeam.length === 5 && knownTeamOrder && <p className="mt-2 text-xs font-semibold text-emerald-400">✓ Ordre connu appliqué à cette équipe.</p>}
              {orderedTeam.length === 5 && <div className="mt-4 flex flex-wrap gap-2">
                <button type="button" className="ui-button-success" disabled={savingResult} onClick={() => void saveCombatResult(true)}>{savingResult ? "Enregistrement…" : "✓ Gagné"}</button>
                <button type="button" className="ui-button-danger" disabled={savingResult} onClick={() => void saveCombatResult(false)}>{savingResult ? "Enregistrement…" : "✕ Perdu"}</button>
              </div>}
              {saveError && <p role="alert" className="mt-2 text-xs text-rose-400">{saveError}</p>}
              {exactHistory && <div className="mt-3 rounded-lg border ui-divider p-3">
                {exactHistory.total === 0 ? <p className="text-sm font-bold text-amber-400">Jamais testée contre cette formation ennemie.</p> : <>
                  <p className="text-sm font-bold ui-text-primary">Formation déjà testée : {exactHistory.total} combat(s)</p>
                  <p className="mt-1 text-sm"><span className="font-bold text-emerald-400">{exactHistory.wins} victoires</span> · <span className="font-bold text-rose-400">{exactHistory.losses} défaites</span> · <span className="font-bold ui-text-primary">{(exactHistory.wins / exactHistory.total * 100).toFixed(1).replace(".", ",")} %</span></p>
                  {exactHistory.total < minBattles && <p className="mt-1 text-xs text-amber-400">Peu de données : cette formation n'atteint pas le seuil de {minBattles} combats.</p>}
                </>}
              </div>}
            </section>
          </>}
        </div>
        <footer className="ui-modal-footer flex shrink-0 justify-between gap-2 px-4 py-3 sm:px-5 sm:py-4">
          <button type="button" onClick={onBack} className="ui-button">← Retour</button>
          <button type="button" onClick={onClose} className="ui-button">Fermer</button>
        </footer>
      </section>
    </div>
  );
}
