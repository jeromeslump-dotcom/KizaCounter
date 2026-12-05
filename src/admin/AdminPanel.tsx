import { useEffect, useState, type ReactNode } from "react";
import EngineSettings from "./EngineSettings";
import AnalysisHelp from "./AnalysisHelp";
import type { Combat } from "../types";
import type { Hero } from "../data/heroes";

interface AdminPanelProps {
  open: boolean;
  userId: string;
  onClose: () => void;
  onUserManagement: () => void;
  onEncounteredTeams: () => void;
  onCombatHistory: () => void;
  onAnalysisHelp: () => void;
  onWinningPatternsLab: () => void;
  onStats: () => void;
  onTeamLab1vs1: () => void;
  onTeamByPosition: () => void;
  onTeamCreator: () => void;
  heroes?: Hero[];
  combats?: Combat[];
}

interface AdminActionProps {
  icon: ReactNode;
  title: string;
  description?: string;
  onClick: () => void;
}

function AdminAction({ icon, title, description, onClick }: AdminActionProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="ui-card is-active w-full rounded-xl p-4 text-left transition hover:scale-[1.01]"
    >
      <span className="flex items-start gap-3">
        <span
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border ui-divider text-lg"
          aria-hidden="true"
        >
          {icon}
        </span>
        <span className="min-w-0">
          <span className="ui-text-primary block text-sm font-black">
            {title}
          </span>
          {description && (
            <span className="ui-text-secondary mt-1 block text-xs leading-relaxed">
              {description}
            </span>
          )}
        </span>
      </span>
    </button>
  );
}

export default function AdminPanel({
  open,
  userId,
  onClose,
  onUserManagement,
  onEncounteredTeams,
  onCombatHistory,
  onAnalysisHelp,
  onWinningPatternsLab,
  onStats,
  onTeamLab1vs1,
  onTeamByPosition,
  onTeamCreator,
  heroes = [],
  combats = [],
}: AdminPanelProps) {
  const [showEngineSettings, setShowEngineSettings] = useState(false);
  const [showAnalysisHelp, setShowAnalysisHelp] = useState(false);
  const [showStatsMenu, setShowStatsMenu] = useState(false);

  useEffect(() => {
    if (!open) {
      setShowEngineSettings(false);
      setShowAnalysisHelp(false);
    }
  }, [open]);

  function handleClose() {
    setShowStatsMenu(false);
    onClose();
  }

  if (!open) return null;

  if (showEngineSettings) {
    return (
      <EngineSettings
        open
        mode="admin"
        userId={userId}
        onClose={onClose}
        onBack={() => setShowEngineSettings(false)}
      />
    );
  }

  if (showAnalysisHelp) {
    return (
      <AnalysisHelp
        open
        heroes={heroes}
        combats={combats}
        onClose={onClose}
        onBack={() => setShowAnalysisHelp(false)}
      />
    );
  }

  const action = (title: string, description: string, onClick: () => void) => (
    <AdminAction
      icon={title === "Équipes rencontrées" ? "⚔️" : title === "Aide à l'analyse" ? "🔎" : title === "Créateur d'équipes" ? "🧪" : title === "Team par position" ? "📍" : title === "Team Lab — zones" ? "🗺️" : "📊"}
      title={title}
      description={description}
      onClick={onClick}
    />
  );

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 p-3 backdrop-blur-sm sm:p-4"
      onClick={handleClose}
      role="presentation"
    >
      <section
        className="ui-modal w-full max-w-lg overflow-hidden rounded-3xl border shadow-2xl"
        role="dialog"
        aria-modal="true"
        aria-labelledby="admin-panel-title"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="ui-modal-header p-5 sm:p-6">
          <div className="ui-modal-header-inner">
            <div>
              <h2
                id="admin-panel-title"
                className="ui-text-primary text-xl font-black"
              >
                ⚙️ {showStatsMenu ? "Stats" : "Admin Panel"}
              </h2>
              <p className="ui-text-secondary mt-1 text-xs sm:text-sm">
                {showStatsMenu
                  ? "Consulter et comparer les performances issues des combats enregistrés"
                  : "Gestion de l'application"}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="ui-button-icon"
              aria-label="Fermer"
            >
              ✕
            </button>
          </div>
        </header>

        <div className="flex flex-col gap-3 p-4 sm:p-5">
          {showStatsMenu ? (
            <>
              {action(
                "Équipes rencontrées",
                "Voir les compositions ennemies qui posent le plus de problèmes",
                onEncounteredTeams
              )}
              {action(
                "Aide à l'analyse",
                "Analyser les combats correspondant exactement à une équipe ennemie",
                onAnalysisHelp
              )}
              {action(
                "Créateur d'équipes",
                "Créer et tester de nouvelles équipes à partir de l'historique des combats",
                onTeamCreator
              )}
              {action(
                "Team par position",
                "Classer les héros selon leurs performances dans chaque position historique",
                onTeamByPosition
              )}
              {action(
                "Team Lab — zones",
                "Visualiser les 4 répartitions ATK, MATK, DEF et MDEF sur les 20 zones",
                onWinningPatternsLab
              )}
              {action(
                "Team Lab — 1vs1",
                "Comparer les résultats historiques de chaque héros contre les cinq héros ennemis",
                onTeamLab1vs1
              )}
              {action(
                "Associations de héros",
                "Classer les performances des héros, duos et trios dans les combats réels",
                onStats
              )}
            </>
          ) : (
            <>
              <AdminAction
                icon="👥"
                title="Gestion des utilisateurs"
                description="Rechercher les utilisateurs et gérer leurs rôles"
                onClick={onUserManagement}
              />
              <AdminAction
                icon="📜"
                title="Historique des combats"
                description="Consulter, rechercher et gérer les combats enregistrés"
                onClick={onCombatHistory}
              />
              <AdminAction
                icon="📊"
                title="Stats"
                description="Regrouper les outils d'analyse et les statistiques des combats"
                onClick={() => setShowStatsMenu(true)}
              />
              <AdminAction
                icon="⚙️"
                title="Réglages du moteur"
                description="Définir les valeurs par défaut partagées avec tous les utilisateurs"
                onClick={() => setShowEngineSettings(true)}
              />
            </>
          )}
        </div>

        <footer className="ui-modal-footer flex justify-between px-4 py-3 sm:px-5 sm:py-4">
          {showStatsMenu ? (
            <button
              type="button"
              onClick={() => setShowStatsMenu(false)}
              className="ui-button"
            >
              ← Retour
            </button>
          ) : (
            <span />
          )}
          <button type="button" onClick={onClose} className="ui-button">
            Fermer
          </button>
        </footer>
      </section>
    </div>
  );
}
