import { useEffect, useMemo, useState } from "react";

import { HEROES } from "./data/heroes";
import type { Combat, HeroClassFilter, HeroSort } from "./types";
import HeroGrid from "./components/HeroGrid";
import EnemyPanel from "./components/EnemyPanel";
import CounterModal from "./components/CounterModal";
import AuthPanel from "./auth/AuthPanel";
import useAuthSession from "./auth/useAuthSession";
import useCombatSelection from "./hooks/useCombatSelection";
import {
  addCombat,
  COMBAT_FULL_SYNC_INTERVAL_MS,
  syncCombats,
} from "./storage/combatStorage";
import { getCombatCacheSnapshot } from "./storage/combatCache";
import HeroManager from "./heroManager/HeroManager";
import useHeroManager from "./heroManager/useHeroManager";
import { calculateHeroUsage } from "./engine/historicalScoring";
import { refreshUserEngineSettings, resetEngineSettings } from "./engine/engineSettings";

const TEAM_SIZE = 5;
const BUILD_VERSION = __BUILD_VERSION__;

export default function App() {
  const [combats, setCombats] = useState<Combat[]>([]);
  const [showHeroManager, setShowHeroManager] = useState(false);
  const [theme, setTheme] = useState<"agi" | "str" | "int">(() => {
    const savedTheme = localStorage.getItem("lords-mobile-counter-theme");

    return savedTheme === "agi" || savedTheme === "str" || savedTheme === "int"
      ? savedTheme
      : "int";
  });
  const { session, profile } = useAuthSession();
  const isAuthenticated = Boolean(session);

  useEffect(() => {
    if (!session || !profile?.active) {
      resetEngineSettings();
      return;
    }

    const refreshSettings = () => {
      void refreshUserEngineSettings(session.user.id).catch((error) => {
        console.error("Impossible de charger les réglages personnels du moteur :", error);
      });
    };

    refreshSettings();
    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") refreshSettings();
    };
    window.addEventListener("focus", refreshSettings);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      window.removeEventListener("focus", refreshSettings);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [session?.user.id, profile?.active]);

  const {
    enabledHeroIds,
    activeCount,
    totalCount,
    toggleHero,
    enableAll,
    disableAll,
  } = useHeroManager();

  const {
    enemyIds,
    teamIds,
    showCounterModal,
    enemies,
    team,
    recommendedTeam,
    alternativeTeam,
    recommendationSource,
    alternativeRecommendationSource,
    recommendationCore4History,
    alternativeCore4History,
    selectRecommendedTeam,
    toggleEnemy,
    selectCounterHero,
    clearEnemies,
    restoreEnemyTeam,
    resetCombat,
  } = useCombatSelection({ heroes: HEROES, combats, enabledHeroIds });

  useEffect(() => {
    const handleRestoreEnemyTeam = (event: Event) => {
      const ids = (event as CustomEvent<string[]>).detail;
      if (Array.isArray(ids)) restoreEnemyTeam(ids);
    };

    document.addEventListener("combat-history:reuse-enemy-team", handleRestoreEnemyTeam);
    return () =>
      document.removeEventListener("combat-history:reuse-enemy-team", handleRestoreEnemyTeam);
  }, [restoreEnemyTeam]);

  const [activeClass, setActiveClass] = useState<HeroClassFilter>("ALL");
  const [query, setQuery] = useState("");
  const [sortBy, setSortBy] = useState<HeroSort>("played");

  useEffect(() => {
    localStorage.setItem("lords-mobile-counter-theme", theme);
  }, [theme]);

  useEffect(() => {
    if (!session || !profile?.active) {
      setCombats([]);
      return;
    }

    let mounted = true;
    let syncing = false;
    let lastSyncAttemptAt = 0;

    async function refreshHistory(force = false) {
      const now = Date.now();

      if (syncing || (!force && now - lastSyncAttemptAt < 60 * 1000)) {
        return;
      }

      syncing = true;
      lastSyncAttemptAt = now;

      try {
        const cached = await getCombatCacheSnapshot();
        if (mounted && cached) {
          setCombats(cached.combats);
        }
      } catch (error) {
        console.warn("Lecture du cache local impossible :", error);
      }

      try {
        const history = await syncCombats();
        if (mounted) setCombats(history);
      } catch (error) {
        console.error(
          "Impossible de synchroniser l'historique des combats :",
          error
        );
      } finally {
        syncing = false;
      }
    }

    void refreshHistory(true);

    const fullSyncInterval = window.setInterval(
      () => void refreshHistory(true),
      COMBAT_FULL_SYNC_INTERVAL_MS
    );

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        void refreshHistory();
      }
    };

    const handleWindowFocus = () => void refreshHistory();

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("focus", handleWindowFocus);

    return () => {
      mounted = false;
      window.clearInterval(fullSyncInterval);
      document.removeEventListener(
        "visibilitychange",
        handleVisibilityChange
      );
      window.removeEventListener("focus", handleWindowFocus);
    };
  }, [session, profile?.active]);

  const heroUsage = useMemo(() => {
    const usage = calculateHeroUsage(combats, HEROES);
    return Object.fromEntries(
      Object.entries(usage).map(([heroId, stats]) => [heroId, stats.total])
    );
  }, [combats]);

  async function handleSaveCombat(combat: Combat) {
    if (!isAuthenticated) {
      throw new Error("Vous devez être connecté pour enregistrer un combat.");
    }

    try {
      const savedCombat = await addCombat(combat);
      setCombats((current) => [savedCombat, ...current]);
      resetCombat();
    } catch (error) {
      console.error("Impossible d'enregistrer le combat :", error);
      throw error;
    }
  }

  const canViewDetailedHistory = profile?.role === "admin";

  return (
    <main className="app-shell h-screen overflow-y-auto" data-theme={theme}>
      <HeroManager
        open={showHeroManager}
        enabledHeroIds={enabledHeroIds}
        activeCount={activeCount}
        totalCount={totalCount}
        onToggleHero={toggleHero}
        onEnableAll={enableAll}
        onDisableAll={disableAll}
        onClose={() => setShowHeroManager(false)}
      />

      <div className="mx-auto w-full max-w-[1800px] px-4 py-6 sm:px-6 lg:px-8">
        <header className="mb-4 sm:mb-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <h1
                className="text-xl font-black tracking-tight sm:text-2xl"
                style={{ color: "var(--ui-theme)" }}
              >
                Lords Mobile Counter
              </h1>

              <div className="mt-0.5 text-[11px] font-normal">
                <span style={{ color: "var(--ui-theme-secondary)" }}>
                  by kikoine
                </span>

                <span
                  className="ml-2 font-normal"
                  style={{ color: "var(--ui-theme-tertiary)" }}
                >
                  BUILD {BUILD_VERSION}
                </span>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <AuthPanel
                onManageHeroes={() => setShowHeroManager(true)}
                theme={theme}
                onThemeChange={setTheme}
                enabledHeroIds={enabledHeroIds}
              />
            </div>
          </div>
        </header>

        <div className="mb-6">
          <EnemyPanel
            heroes={enemies}
            onHeroClick={toggleEnemy}
            onClear={clearEnemies}
            compact
          />
        </div>

        <div className="mb-6">
          <HeroGrid
            heroes={HEROES}
            enabledHeroIds={enabledHeroIds}
            enabledOnly={false}
            activeClass={activeClass}
            query={query}
            sortBy={sortBy}
            usage={heroUsage}
            selectedIds={enemyIds}
            onQueryChange={setQuery}
            onClassChange={setActiveClass}
            onSortChange={setSortBy}
            onHeroClick={toggleEnemy}
          />
        </div>
      </div>

      <CounterModal
        open={showCounterModal}
        enemies={enemies}
        team={team}
        recommendedTeam={recommendedTeam}
        alternativeTeam={alternativeTeam}
        recommendationSource={recommendationSource}
        alternativeRecommendationSource={alternativeRecommendationSource}
        recommendationCore4History={recommendationCore4History}
        alternativeCore4History={alternativeCore4History}
        onSelectRecommendedTeam={selectRecommendedTeam}
        teamIds={teamIds}
        heroes={HEROES}
        enabledHeroIds={enabledHeroIds}
        activeClass={activeClass}
        query={query}
        sortBy={sortBy}
        usage={heroUsage}
        combats={combats}
        canViewDetailedHistory={canViewDetailedHistory}
        onClose={resetCombat}
        onHeroClick={selectCounterHero}
        onQueryChange={setQuery}
        onClassChange={setActiveClass}
        onSortChange={setSortBy}
        onSave={handleSaveCombat}
        onOpenTeamByPosition={(ids) =>
          document.dispatchEvent(
            new CustomEvent("admin:team-by-position", { detail: ids })
          )
        }
        onOpenTeamLab1vs1={(ids) =>
          document.dispatchEvent(
            new CustomEvent("admin:team-lab-1vs1", { detail: ids })
          )
        }
      />
    </main>
  );
}
