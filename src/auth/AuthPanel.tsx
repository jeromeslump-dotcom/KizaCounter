// src/auth/AuthPanel.tsx

import { lazy, Suspense, useEffect, useState } from "react";
import AdminPanel from "../admin/AdminPanel";
import EngineSettings from "../admin/EngineSettings";
import CombatHistory from "../admin/CombatHistory";
import EncounteredTeams from "../admin/EncounteredTeams";
import UserManagement from "../admin/UserManagement";
import AnalysisHelp from "../admin/AnalysisHelp";
import type { Combat } from "../types";
import { HEROES } from "../data/heroes";
import { loadCombats } from "../storage/combatStorage";
import { signIn, signOut } from "./auth";
import useAuthSession from "./useAuthSession";
import UserPanel from "./UserPanel";

const TeamLab = lazy(() => import("../admin/teamLab/TeamLab"));
const TeamByPosition = lazy(
  () => import("../admin/teamByPosition/TeamByPosition")
);
const TeamCreator = lazy(() => import("../admin/teamCreator/TeamCreator"));
const HeroAssociationStats = lazy(() => import("../admin/HeroAssociationStats"));
const TeamLab1vs1 = lazy(() => import("../admin/TeamLab1vs1"));

interface AuthPanelProps {
  onManageHeroes: () => void;
  theme: "agi" | "str" | "int";
  onThemeChange: (theme: "agi" | "str" | "int") => void;
  enabledHeroIds: Set<string>;
}

export default function AuthPanel({
  onManageHeroes,
  theme,
  onThemeChange,
  enabledHeroIds,
}: AuthPanelProps) {
  const { session, profile, loading } = useAuthSession();
  const [showAdminPanel, setShowAdminPanel] = useState(false);
  const [showUserPanel, setShowUserPanel] = useState(false);
  const [showUserEngineSettings, setShowUserEngineSettings] = useState(false);
  const [showUserManagement, setShowUserManagement] = useState(false);
  const [showEncounteredTeams, setShowEncounteredTeams] = useState(false);
  const [showCombatHistory, setShowCombatHistory] = useState(false);
  const [showAnalysisHelp, setShowAnalysisHelp] = useState(false);
  const [showWinningPatternsLab, setShowWinningPatternsLab] = useState(false);
  const [showTeamByPosition, setShowTeamByPosition] = useState(false);
  const [showTeamCreator, setShowTeamCreator] = useState(false);
  const [showStats, setShowStats] = useState(false);
  const [showTeamLab1vs1, setShowTeamLab1vs1] = useState(false);
  const [teamByPositionInitialEnemyIds, setTeamByPositionInitialEnemyIds] =
    useState<string[]>([]);
  const [teamCreatorInitialEnemyIds, setTeamCreatorInitialEnemyIds] = useState<
    string[]
  >([]);
  const [teamLabInitialEnemyIds, setTeamLabInitialEnemyIds] = useState<string[]>([]);
  const [adminCombats, setAdminCombats] = useState<Combat[]>([]);
  const [combatHistoryUserId, setCombatHistoryUserId] = useState<string | null>(
    null
  );

  useEffect(() => {
    const openTeamByPosition = (event: Event) => {
      const ids = (event as CustomEvent<string[]>).detail;
      if (!Array.isArray(ids) || ids.length !== 5) return;
      setShowAdminPanel(false);
      setShowTeamCreator(false);
      setShowTeamByPosition(true);
      setTeamByPositionInitialEnemyIds(ids);
      void loadCombats()
        .then(setAdminCombats)
        .catch((error) => {
          console.error(
            "Impossible de charger les combats pour Team par position :",
            error
          );
          setAdminCombats([]);
        });
    };

    const openTeamCreatorD = (event: Event) => {
      const ids = (event as CustomEvent<string[]>).detail;
      if (!Array.isArray(ids) || ids.length !== 5) return;
      setShowAdminPanel(false);
      setShowTeamByPosition(false);
      setShowTeamCreator(true);
      setTeamCreatorInitialEnemyIds(ids);
    };

    const openTeamLab1vs1 = (event: Event) => {
      const ids = (event as CustomEvent<string[]>).detail;
      if (!Array.isArray(ids) || ids.length !== 5) return;
      setShowAdminPanel(false);
      setShowTeamCreator(false);
      setShowTeamByPosition(false);
      setTeamLabInitialEnemyIds(ids);
      void loadCombats()
        .then(setAdminCombats)
        .catch((error) => {
          console.error("Impossible de charger les combats pour Team Lab 1vs1 :", error);
          setAdminCombats([]);
        });
      setShowTeamLab1vs1(true);
    };

    document.addEventListener("admin:team-by-position", openTeamByPosition);
    document.addEventListener("admin:team-creator-d", openTeamCreatorD);
    document.addEventListener("admin:team-lab-1vs1", openTeamLab1vs1);

    return () => {
      document.removeEventListener(
        "admin:team-by-position",
        openTeamByPosition
      );
      document.removeEventListener("admin:team-creator-d", openTeamCreatorD);
      document.removeEventListener("admin:team-lab-1vs1", openTeamLab1vs1);
    };
  }, []);
  const [showLogin, setShowLogin] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  async function handleSignIn(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      await signIn(email.trim(), password);
      setPassword("");
      setShowLogin(false);
    } catch (error) {
      console.error("Erreur de connexion :", error);
      setError(
        error instanceof Error ? error.message : "Connexion impossible."
      );
    } finally {
      setSubmitting(false);
    }
  }

  function closeAdminArea() {
    setShowAdminPanel(false);
    setShowUserPanel(false);
    setShowUserManagement(false);
    setShowEncounteredTeams(false);
    setShowCombatHistory(false);
    setShowAnalysisHelp(false);
    setShowWinningPatternsLab(false);
    setShowTeamByPosition(false);
    setShowTeamCreator(false);
    setShowStats(false);
    setShowTeamLab1vs1(false);
  }

  function backToAdminPanel() {
    setShowUserManagement(false);
    setShowEncounteredTeams(false);
    setShowCombatHistory(false);
    setShowAnalysisHelp(false);
    setShowWinningPatternsLab(false);
    setShowTeamByPosition(false);
    setShowTeamCreator(false);
    setShowStats(false);
    setShowTeamLab1vs1(false);
    setShowAdminPanel(true);
  }

  async function handleSignOut() {
    setSubmitting(true);
    setError("");
    closeAdminArea();
    try {
      await signOut();
    } catch (error) {
      console.error("Erreur de déconnexion :", error);
      setError(
        error instanceof Error ? error.message : "Déconnexion impossible."
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function openCombatHistory() {
    setCombatHistoryUserId(null);
    setShowAdminPanel(false);
    setShowUserManagement(false);
    setShowEncounteredTeams(false);
    setShowAnalysisHelp(false);
    setShowCombatHistory(true);
    try {
      const history = await loadCombats();
      setAdminCombats(history);
    } catch (error) {
      console.error("Impossible de charger l'historique des combats :", error);
      setAdminCombats([]);
    }
  }

  useEffect(() => {
    const openHistoryForUser = (event: Event) => {
      const userId = (event as CustomEvent<string>).detail;
      if (!userId) return;

      setCombatHistoryUserId(userId);
      setShowAdminPanel(false);
      setShowUserManagement(false);
      setShowEncounteredTeams(false);
      setShowAnalysisHelp(false);
      setShowCombatHistory(true);

      void loadCombats()
        .then(setAdminCombats)
        .catch((error) => {
          console.error(
            "Impossible de charger l'historique des combats :",
            error
          );
          setAdminCombats([]);
        });
    };

    document.addEventListener("admin:combat-history-user", openHistoryForUser);
    return () =>
      document.removeEventListener(
        "admin:combat-history-user",
        openHistoryForUser
      );
  }, []);

  async function openStats() {
    setShowAdminPanel(false);
    setShowUserManagement(false);
    setShowEncounteredTeams(false);
    setShowCombatHistory(false);
    setShowAnalysisHelp(false);
    try {
      const history = await loadCombats();
      setAdminCombats(history);
    } catch (error) {
      console.error("Impossible de charger les combats pour les statistiques :", error);
      setAdminCombats([]);
    }
    setShowStats(true);
  }

  async function openAnalysisHelp() {
    setShowAdminPanel(false);
    setShowUserManagement(false);
    setShowEncounteredTeams(false);
    setShowCombatHistory(false);
    setShowAnalysisHelp(true);

    try {
      const history = await loadCombats();
      setAdminCombats(history);
    } catch (error) {
      console.error(
        "Impossible de charger les combats pour l'analyse :",
        error
      );
      setAdminCombats([]);
    }
  }

  function getUserName() {
    const metadata = session?.user?.user_metadata;
    return (
      profile?.display_name ||
      metadata?.display_name ||
      metadata?.username ||
      metadata?.name ||
      session?.user?.email?.split("@")[0] ||
      "Utilisateur"
    );
  }

  const isAdmin = profile?.role === "admin" && profile.active;

  if (loading) return null;

  if (session?.user) {
    return (
      <>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowUserPanel(true)}
            className="ui-button"
            aria-haspopup="dialog"
            aria-expanded={showUserPanel}
          >
            <span className="text-xs font-bold">
              <span
                aria-hidden="true"
                className="mr-1"
                style={{ color: "var(--ui-theme)" }}
              >
                👤︎
              </span>
              <span className="ui-text-primary">{getUserName()}</span>
            </span>
          </button>
        </div>

        <UserPanel
          open={showUserPanel}
          onClose={() => setShowUserPanel(false)}
          onManageHeroes={() => {
            setShowUserPanel(false);
            onManageHeroes();
          }}
          onOpenEngineSettings={() => {
            setShowUserPanel(false);
            setShowUserEngineSettings(true);
          }}
          theme={theme}
          onThemeChange={onThemeChange}
          userName={getUserName()}
          isAdmin={isAdmin}
          onOpenAdminPanel={() => {
            setShowUserPanel(false);
            setShowAdminPanel(true);
          }}
          onSignOut={handleSignOut}
          submitting={submitting}
        />

        {showUserEngineSettings && session.user.id && (
          <EngineSettings
            open
            mode="user"
            userId={session.user.id}
            onClose={() => setShowUserEngineSettings(false)}
            onBack={() => {
              setShowUserEngineSettings(false);
              setShowUserPanel(true);
            }}
          />
        )}

        {isAdmin && (
          <>
            <AdminPanel
              open={showAdminPanel}
              userId={session.user.id}
              onClose={closeAdminArea}
              onUserManagement={() => {
                setShowAdminPanel(false);
                setShowUserManagement(true);
              }}
              onEncounteredTeams={() => {
                setShowAdminPanel(false);
                setShowEncounteredTeams(true);
              }}
              onCombatHistory={openCombatHistory}
              onAnalysisHelp={openAnalysisHelp}
              onStats={openStats}
              onTeamLab1vs1={async () => {
                setShowAdminPanel(false);
                try {
                  const history = await loadCombats();
                  setAdminCombats(history);
                } catch (error) {
                  console.error("Impossible de charger les combats pour Team Lab 1vs1 :", error);
                  setAdminCombats([]);
                }
                setShowTeamLab1vs1(true);
              }}
              onWinningPatternsLab={() => {
                setShowAdminPanel(false);
                setShowWinningPatternsLab(true);
              }}
              onTeamByPosition={async () => {
                setShowAdminPanel(false);
                setShowTeamByPosition(true);
                try {
                  const history = await loadCombats();
                  setAdminCombats(history);
                } catch (error) {
                  console.error(
                    "Impossible de charger les combats pour Team par position :",
                    error
                  );
                  setAdminCombats([]);
                }
              }}
              onTeamCreator={() => {
                setShowAdminPanel(false);
                setShowTeamCreator(true);
              }}
            />

            <UserManagement
              open={showUserManagement}
              onClose={closeAdminArea}
              onBack={backToAdminPanel}
            />

            <EncounteredTeams
              open={showEncounteredTeams}
              onClose={closeAdminArea}
              onBack={backToAdminPanel}
            />

            <CombatHistory
              open={showCombatHistory}
              combats={adminCombats}
              initialUserId={combatHistoryUserId}
              onClose={closeAdminArea}
              onBack={backToAdminPanel}
            />

            <AnalysisHelp
              open={showAnalysisHelp}
              heroes={HEROES}
              combats={adminCombats}
              onClose={closeAdminArea}
              onBack={backToAdminPanel}
            />

            <Suspense fallback={null}>
              {showTeamLab1vs1 && (
                <TeamLab1vs1
                  open
                  initialEnemyIds={teamLabInitialEnemyIds}
                  combats={adminCombats}
                  heroes={HEROES}
                  onClose={closeAdminArea}
                  onBack={backToAdminPanel}
                  onCombatSaved={(savedCombat) => {
                    setAdminCombats((current) => [
                      savedCombat,
                      ...current.filter((combat) => combat.id !== savedCombat.id),
                    ]);
                  }}
                />
              )}
              {showStats && (
                <HeroAssociationStats
                  open
                  combats={adminCombats}
                  heroes={HEROES}
                  onClose={closeAdminArea}
                  onBack={backToAdminPanel}
                />
              )}
              <TeamByPosition
                open={showTeamByPosition}
                initialEnemyIds={teamByPositionInitialEnemyIds}
                combats={adminCombats}
                onClose={closeAdminArea}
                onBack={backToAdminPanel}
              />
              {showWinningPatternsLab && (
                <TeamLab
                  open
                  onClose={closeAdminArea}
                  onBack={backToAdminPanel}
                  enabledHeroIds={enabledHeroIds}
                />
              )}
              <TeamCreator
                open={showTeamCreator}
                initialEnemyIds={teamCreatorInitialEnemyIds}
                initialMode="enemyCrossAnalysis"
                onClose={closeAdminArea}
                onBack={backToAdminPanel}
                enabledHeroIds={enabledHeroIds}
              />
            </Suspense>
          </>
        )}
      </>
    );
  }

  if (!showLogin) {
    return (
      <button
        type="button"
        onClick={() => {
          setError("");
          setShowLogin(true);
        }}
        className="ui-button-sm ui-button-sky"
      >
        Connexion
      </button>
    );
  }

  return (
    <form
      onSubmit={handleSignIn}
      className="ui-panel-alt flex flex-col gap-2 rounded-lg border p-2 sm:flex-row sm:items-center"
    >
      <input
        type="email"
        value={email}
        onChange={(event) => setEmail(event.target.value)}
        placeholder="Email"
        autoComplete="email"
        className="ui-input w-40 rounded-md border px-2.5 py-1.5 text-xs outline-none sm:text-xs"
        required
      />
      <input
        type="password"
        value={password}
        onChange={(event) => setPassword(event.target.value)}
        placeholder="Mot de passe"
        autoComplete="current-password"
        className="ui-input w-32 rounded-md border px-2.5 py-1.5 text-xs outline-none sm:text-xs"
        required
      />
      <button
        type="submit"
        disabled={submitting}
        className="ui-button-sm ui-button-sky disabled:opacity-50"
      >
        {submitting ? "..." : "OK"}
      </button>
      <button
        type="button"
        onClick={() => {
          setShowLogin(false);
          setError("");
        }}
        className="ui-text-muted px-2 py-1.5 text-xs ui-muted-hover"
      >
        ✕
      </button>
      {error && <span className="ui-error text-[10px]">{error}</span>}
    </form>
  );
}
