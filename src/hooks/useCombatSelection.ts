import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { Combat, Hero } from "../types";

import {
  findHistoricalAlternativeRecommendation,
  recommendTeamWithSource,
  type RecommendationSource,
} from "../engine/recommendationSource";
import type { Core4HistoryStats } from "../engine/recommendationCore4";

const TEAM_SIZE = 5;

interface UseCombatSelectionProps {
  heroes: Hero[];
  combats: Combat[];
  enabledHeroIds: Set<string>;
}

function toggleTeamSelection(
  current: string[],
  hero: Hero,
  enabledHeroIds: Set<string>
): string[] {
  if (current.includes(hero.id)) {
    return current.filter((id) => id !== hero.id);
  }

  if (current.length >= TEAM_SIZE || !enabledHeroIds.has(hero.id)) {
    return current;
  }

  return [...current, hero.id];
}

export default function useCombatSelection({
  heroes,
  combats,
  enabledHeroIds,
}: UseCombatSelectionProps) {
  const [enemyIds, setEnemyIds] = useState<string[]>([]);
  const [teamIds, setTeamIds] = useState<string[]>([]);
  const [showCounterModal, setShowCounterModal] = useState(false);
  const [engineSettingsRevision, setEngineSettingsRevision] = useState(0);
  const [recommendedIds, setRecommendedIds] = useState<string[]>([]);
  const [alternativeIds, setAlternativeIds] = useState<string[]>([]);
  const [recommendationSource, setRecommendationSource] =
    useState<RecommendationSource | null>(null);
  const [alternativeRecommendationSource, setAlternativeRecommendationSource] =
    useState<RecommendationSource | null>(null);
  const [recommendationCore4History, setRecommendationCore4History] =
    useState<Core4HistoryStats | null>(null);
  const [alternativeCore4History, setAlternativeCore4History] =
    useState<Core4HistoryStats | null>(null);
  const openedEnemyKeyRef = useRef<string | null>(null);

  useEffect(() => {
    const handleSettingsChanged = () => {
      setEngineSettingsRevision((current) => current + 1);
    };
    window.addEventListener("engine-settings-changed", handleSettingsChanged);
    return () => window.removeEventListener("engine-settings-changed", handleSettingsChanged);
  }, []);

  const heroesById = useMemo(
    () => new Map(heroes.map((hero) => [hero.id, hero])),
    [heroes]
  );

  const enabledHeroes = useMemo(
    () => heroes.filter((hero) => enabledHeroIds.has(hero.id)),
    [heroes, enabledHeroIds]
  );

  const enemies = useMemo(
    () =>
      enemyIds
        .map((id) => heroesById.get(id))
        .filter((hero): hero is Hero => Boolean(hero)),
    [enemyIds, heroesById]
  );

  const team = useMemo(
    () =>
      teamIds
        .map((id) => heroesById.get(id))
        .filter((hero): hero is Hero => Boolean(hero)),
    [teamIds, heroesById]
  );

  const recommendedTeam = useMemo(
    () =>
      recommendedIds
        .map((id) => heroesById.get(id))
        .filter((hero): hero is Hero => Boolean(hero)),
    [recommendedIds, heroesById]
  );

  const alternativeTeam = useMemo(
    () =>
      alternativeIds
        .map((id) => heroesById.get(id))
        .filter((hero): hero is Hero => Boolean(hero)),
    [alternativeIds, heroesById]
  );

  const openCounterModal = useCallback(
    (enemyTeamIds: string[]) => {
      if (enabledHeroes.length < TEAM_SIZE) {
        setRecommendedIds([]);
        setAlternativeIds([]);
        setRecommendationSource(null);
        setAlternativeRecommendationSource(null);
        setRecommendationCore4History(null);
        setAlternativeCore4History(null);
        setTeamIds([]);
        setShowCounterModal(true);
        return;
      }

      const recommendation = recommendTeamWithSource(
        enemyTeamIds,
        heroes,
        combats,
        enabledHeroes
      );

      const validRecommendation =
        recommendation.team.length === TEAM_SIZE
          ? recommendation.team.filter((hero: Hero) =>
              enabledHeroIds.has(hero.id)
            )
          : [];

      const finalRecommendation =
        validRecommendation.length === TEAM_SIZE ? validRecommendation : [];
      const finalSource =
        finalRecommendation.length === TEAM_SIZE ? recommendation.source : null;
      const primaryIds = finalRecommendation.map((hero) => hero.id);

      let bestAlternative: Hero[] = [];
      let bestAlternativeSource: RecommendationSource | null = null;
      let bestAlternativeCore4History: Core4HistoryStats | null = null;

      if (primaryIds.length === TEAM_SIZE) {
        // B est une vraie seconde recommandation historique.
        // La seule contrainte : B doit etre différent de A.
        // Aucun nombre de héros communs n'est imposé.
        const alternativeRecommendation =
          findHistoricalAlternativeRecommendation(
            enemyTeamIds,
            heroes,
            enabledHeroes,
            combats,
            primaryIds
          );

        const candidateTeam = alternativeRecommendation?.team ?? [];

        if (candidateTeam.length === TEAM_SIZE) {
          const sameTeam =
            candidateTeam.every((hero) => primaryIds.includes(hero.id)) &&
            primaryIds.every((id) =>
              candidateTeam.some((hero) => hero.id === id)
            );

          if (!sameTeam) {
            bestAlternative = candidateTeam;
            bestAlternativeSource = alternativeRecommendation?.source ?? null;
            bestAlternativeCore4History =
              alternativeRecommendation?.core4History ?? null;
          }
        }
      }

      setRecommendedIds(finalRecommendation.map((hero: Hero) => hero.id));
      setAlternativeIds(bestAlternative.map((hero: Hero) => hero.id));
      setRecommendationSource(finalSource);
      setAlternativeRecommendationSource(bestAlternativeSource);
      setRecommendationCore4History(recommendation.core4History ?? null);
      setAlternativeCore4History(bestAlternativeCore4History);
      setTeamIds(finalRecommendation.map((hero: Hero) => hero.id));
      setShowCounterModal(true);
    },
    [enabledHeroes, enabledHeroIds, heroes, combats, engineSettingsRevision]
  );

  useEffect(() => {
    setTeamIds((current) => current.filter((id) => enabledHeroIds.has(id)));
    setRecommendedIds((current) =>
      current.filter((id) => enabledHeroIds.has(id))
    );
    setAlternativeIds((current) =>
      current.filter((id) => enabledHeroIds.has(id))
    );
  }, [enabledHeroIds]);

  const combatHistoryKey = useMemo(
    () =>
      `${combats.length}:${combats
        .map((combat) => combat.id ?? combat.created_at ?? "")
        .join(",")}`,
    [combats]
  );

  const enabledHeroKey = useMemo(
    () => [...enabledHeroIds].sort().join("|"),
    [enabledHeroIds]
  );

  useEffect(() => {
    if (enemyIds.length !== TEAM_SIZE) {
      openedEnemyKeyRef.current = null;
      return;
    }

    const enemyKey = [...enemyIds].sort().join("|");
    const recommendationKey = `${enemyKey}::${combatHistoryKey}::${enabledHeroKey}::${engineSettingsRevision}`;

    if (openedEnemyKeyRef.current === recommendationKey) return;

    openedEnemyKeyRef.current = recommendationKey;
    openCounterModal(enemyIds);
  }, [enemyIds, combatHistoryKey, enabledHeroKey, engineSettingsRevision, openCounterModal]);

  const selectRecommendedTeam = useCallback(
    (ids: string[]) => {
      const validIds = ids
        .filter((id) => enabledHeroIds.has(id))
        .filter((id) => heroesById.has(id))
        .slice(0, TEAM_SIZE);
      setTeamIds(validIds);
    },
    [enabledHeroIds, heroesById]
  );

  const toggleEnemy = useCallback((hero: Hero) => {
    setEnemyIds((current) => {
      if (current.includes(hero.id))
        return current.filter((id) => id !== hero.id);
      if (current.length >= TEAM_SIZE) return current;
      return [...current, hero.id];
    });
  }, []);

  const selectCounterHero = useCallback(
    (hero: Hero) => {
      setTeamIds((current) =>
        toggleTeamSelection(current, hero, enabledHeroIds)
      );
    },
    [enabledHeroIds]
  );

  const restoreEnemyTeam = useCallback(
    (ids: string[]) => {
      const validIds = ids
        .filter((id) => heroesById.has(id))
        .slice(0, TEAM_SIZE);
      if (validIds.length !== TEAM_SIZE) return;

      setEnemyIds(validIds);
      setTeamIds([]);
      setShowCounterModal(false);
      openedEnemyKeyRef.current = null;
    },
    [heroesById]
  );

  const clearEnemies = useCallback(() => {
    setEnemyIds([]);
  }, []);

  const resetCombat = useCallback(() => {
    setShowCounterModal(false);
    setEnemyIds([]);
    setTeamIds([]);
    setRecommendedIds([]);
    setAlternativeIds([]);
    setRecommendationSource(null);
    setAlternativeRecommendationSource(null);
    setRecommendationCore4History(null);
    setAlternativeCore4History(null);
    openedEnemyKeyRef.current = null;
  }, []);

  return {
    enemyIds,
    teamIds,
    showCounterModal,
    recommendationSource,
    alternativeRecommendationSource,
    recommendationCore4History,
    alternativeCore4History,
    enemies,
    team,
    recommendedTeam,
    alternativeTeam,
    toggleEnemy,
    selectCounterHero,
    selectRecommendedTeam,
    clearEnemies,
    restoreEnemyTeam,
    resetCombat,
  };
}
