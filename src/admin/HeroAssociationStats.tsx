import { useEffect, useMemo, useState } from "react";
import { loadSharedEngineSettings } from "../engine/engineSettings";
import type { Combat } from "../types";
import type { Hero } from "../data/heroes";

type AssociationSize = 1 | 2 | 3;
type SortKey = "wins" | "losses" | "winRate" | "formations" | "opponentsBeaten";
type SortDirection = "asc" | "desc";

interface AssociationStats {
  key: string;
  heroIds: string[];
  formationResults: Map<string, { wins: number; losses: number; opponentsBeaten: Set<string> }>;
}

interface StatsProps {
  open: boolean;
  combats: Combat[];
  heroes: Hero[];
  onClose: () => void;
  onBack: () => void;
}

function uniqueTeamIds(ids: string[] | null | undefined): string[] {
  return [...new Set((ids ?? []).filter((id) => typeof id === "string" && id.length > 0))].sort();
}

function teamKey(ids: string[]): string {
  return uniqueTeamIds(ids).join("|");
}

function combinations(ids: string[], size: AssociationSize): string[][] {
  const result: string[][] = [];
  function visit(start: number, selected: string[]) {
    if (selected.length === size) {
      result.push(selected);
      return;
    }
    for (let index = start; index <= ids.length - (size - selected.length); index++) {
      visit(index + 1, [...selected, ids[index]]);
    }
  }
  visit(0, []);
  return result;
}

function buildAssociationStats(combats: Combat[], size: AssociationSize) {
  const stats = new Map<string, AssociationStats>();

  for (const combat of combats) {
    const myTeam = uniqueTeamIds(combat.my_heroes);
    const enemyTeam = uniqueTeamIds(combat.enemy_heroes);
    if (myTeam.length !== 5 || enemyTeam.length !== 5) continue;

    const sides = [
      { team: myTeam, opponents: enemyTeam, won: combat.won },
      { team: enemyTeam, opponents: myTeam, won: !combat.won },
    ];

    for (const side of sides) {
      const formationKey = teamKey(side.team);
      const opponentKey = teamKey(side.opponents);

      for (const heroIds of combinations(side.team, size)) {
        const key = heroIds.join("|");
        const entry = stats.get(key) ?? {
          key,
          heroIds,
          formationResults: new Map<string, { wins: number; losses: number; opponentsBeaten: Set<string> }>(),
        };

        const formationResult = entry.formationResults.get(formationKey) ?? {
          wins: 0,
          losses: 0,
          opponentsBeaten: new Set<string>(),
        };
        if (side.won) {
          formationResult.wins += 1;
          formationResult.opponentsBeaten.add(opponentKey);
        } else {
          formationResult.losses += 1;
        }
        entry.formationResults.set(formationKey, formationResult);
        stats.set(key, entry);
      }
    }
  }

  return [...stats.values()];
}

export default function HeroAssociationStats({
  open,
  combats,
  heroes,
  onClose,
  onBack,
}: StatsProps) {
  const [size, setSize] = useState<AssociationSize>(1);
  const [sortKey, setSortKey] = useState<SortKey>("winRate");
  const [sortDirection, setSortDirection] = useState<SortDirection>("desc");
  const [minBattles, setMinBattles] = useState(3);

  useEffect(() => {
    if (!open) return;
    let active = true;
    loadSharedEngineSettings()
      .then((settings) => {
        if (active) setMinBattles(Math.max(1, Math.floor(settings.advanced.historicalTeamMinBattles)));
      })
      .catch((error) => {
        console.error("Impossible de charger le seuil des statistiques :", error);
      });
    return () => { active = false; };
  }, [open]);

  const heroNames = useMemo(
    () => new Map(heroes.map((hero) => [hero.id, hero.name])),
    [heroes]
  );

  const rows = useMemo(() => {
    const values = buildAssociationStats(combats, size).filter((row) =>
      [...row.formationResults.values()].some(
        (result) => result.wins + result.losses >= minBattles
      )
    );
    const eligibleResults = (row: AssociationStats) =>
      [...row.formationResults.values()].filter(
        (result) => result.wins + result.losses >= minBattles
      );
    const getValue = (row: AssociationStats) => {
      const formations = eligibleResults(row);
      const wins = formations.reduce((sum, result) => sum + result.wins, 0);
      const losses = formations.reduce((sum, result) => sum + result.losses, 0);
      switch (sortKey) {
        case "wins": return wins;
        case "losses": return losses;
        case "winRate": {
          const formationRates = formations.map(
            (result) => result.wins / (result.wins + result.losses)
          );
          return formationRates.length > 0
            ? formationRates.reduce((sum, rate) => sum + rate, 0) / formationRates.length
            : 0;
        }
        case "formations": return formations.length;
        case "opponentsBeaten": return new Set(formations.flatMap((result) => [...result.opponentsBeaten])).size;
      }
    };

    return values.sort((a, b) => {
      const difference = getValue(a) - getValue(b);
      if (difference !== 0) return sortDirection === "asc" ? difference : -difference;
      const totalBattles = (row: AssociationStats) => eligibleResults(row).reduce((sum, result) => sum + result.wins + result.losses, 0);
      const battleDifference = totalBattles(a) - totalBattles(b);
      return battleDifference !== 0 ? -battleDifference : a.key.localeCompare(b.key);
    });
  }, [combats, size, sortKey, sortDirection, minBattles]);

  if (!open) return null;

  function changeSort(key: SortKey) {
    if (sortKey === key) {
      setSortDirection((current) => current === "desc" ? "asc" : "desc");
    } else {
      setSortKey(key);
      setSortDirection("desc");
    }
  }

  function sortButton(label: string, key: SortKey) {
    const active = sortKey === key;
    return (
      <th scope="col" aria-sort={active ? (sortDirection === "asc" ? "ascending" : "descending") : "none"} className="px-3 py-3 text-right">
        <button
          type="button"
          onClick={() => changeSort(key)}
          className={`inline-flex items-center gap-1 whitespace-nowrap font-black transition hover:text-[var(--ui-theme-soft)] ${active ? "text-[var(--ui-theme)]" : "ui-text-secondary"}`}
          title={`Trier par ${label.toLowerCase()}`}
        >
          {label}
          <span aria-hidden="true">{active ? (sortDirection === "asc" ? "↑" : "↓") : "↕"}</span>
        </button>
      </th>
    );
  }

  const sizeLabel = size === 1 ? "Héros" : size === 2 ? "Duos" : "Trios";

  return (
    <div className="fixed inset-0 z-[78] flex items-center justify-center bg-black/75 p-2 backdrop-blur-sm sm:p-4" onClick={onClose} role="presentation">
      <section
        className="ui-modal flex h-[94vh] w-full max-w-7xl flex-col overflow-hidden rounded-3xl border shadow-2xl"
        role="dialog"
        aria-modal="true"
        aria-labelledby="hero-association-stats-title"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="ui-modal-header shrink-0 p-4 sm:p-6">
          <div className="ui-modal-header-inner">
            <div>
              <h2 id="hero-association-stats-title" className="ui-text-primary text-xl font-black">📊 Stats — Associations de héros</h2>
              <p className="ui-text-secondary mt-1 text-xs sm:text-sm">Performances calculées à partir des formations réellement présentes dans les combats enregistrés.</p>
            </div>
            <button type="button" onClick={onClose} className="ui-button-icon" aria-label="Fermer">✕</button>
          </div>
        </header>

        <div className="shrink-0 px-4 pt-4 sm:px-6">
          <div className="flex flex-wrap gap-2" role="tablist" aria-label="Type d'association">
            {([1, 2, 3] as AssociationSize[]).map((value) => (
              <button
                key={value}
                type="button"
                role="tab"
                aria-selected={size === value}
                onClick={() => setSize(value)}
                className={size === value ? "ui-button-success" : "ui-button"}
              >
                {value === 1 ? "Héros" : value === 2 ? "Duos" : "Trios"}
              </button>
            ))}
          </div>
          <div className="ui-text-secondary mt-3 text-xs">
            {rows.length} {sizeLabel.toLowerCase()} recensés · Les deux équipes de chaque combat sont prises en compte.
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-auto p-4 sm:p-6">
          {rows.length === 0 ? (
            <p className="ui-text-secondary py-12 text-center text-sm">Aucune association ne possède de formation ayant atteint le seuil de combats requis.</p>
          ) : (
            <table className="w-full min-w-[850px] border-collapse text-sm">
              <thead className="sticky top-0 z-10 bg-[var(--ui-panel-alt)]">
                <tr className="border-b ui-divider">
                  <th scope="col" className="px-3 py-3 text-left ui-text-secondary">Association</th>
                  {sortButton("Combats gagnés", "wins")}
                  {sortButton("Combats perdus", "losses")}
                  {sortButton("% de victoire", "winRate")}
                  {sortButton(`Formations différentes (${minBattles} combats)`, "formations")}
                  {sortButton("Formations adverses battues", "opponentsBeaten")}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const eligibleFormations = [...row.formationResults.values()].filter(
                    (result) => result.wins + result.losses >= minBattles
                  );
                  const wins = eligibleFormations.reduce((sum, result) => sum + result.wins, 0);
                  const losses = eligibleFormations.reduce((sum, result) => sum + result.losses, 0);
                  const opponentsBeaten = new Set(eligibleFormations.flatMap((result) => [...result.opponentsBeaten]));
                  const formationRates = eligibleFormations.map(
                    (result) => result.wins / (result.wins + result.losses)
                  );
                  const averageWinRate = formationRates.length > 0
                    ? formationRates.reduce((sum, rate) => sum + rate, 0) / formationRates.length
                    : null;
                  const names = row.heroIds.map((id) => heroNames.get(id) ?? id);
                  return (
                    <tr key={row.key} className="border-b ui-divider transition hover:bg-white/[0.03]">
                      <th scope="row" className="px-3 py-3 text-left font-bold ui-text-primary">{names.join(" + ")}</th>
                      <td className="px-3 py-3 text-right font-bold text-emerald-400">{wins}</td>
                      <td className="px-3 py-3 text-right font-bold text-rose-400">{losses}</td>
                      <td className="px-3 py-3 text-right font-black ui-text-primary">{averageWinRate !== null ? `${(averageWinRate * 100).toFixed(1).replace(".", ",")} %` : "—"}</td>
                      <td className="px-3 py-3 text-right ui-text-primary">{eligibleFormations.length}</td>
                      <td className="px-3 py-3 text-right ui-text-primary">{opponentsBeaten.size}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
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
