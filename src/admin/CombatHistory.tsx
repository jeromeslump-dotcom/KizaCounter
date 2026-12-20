import { useEffect, useMemo, useState } from "react";
import type { Combat, Hero } from "../types";
import { HEROES } from "../data/heroes";
import HeroListItem from "../components/HeroListItem";
import { deleteCombat } from "../storage/combatStorage";
import { loadTeamOrders, type TeamOrder } from "../storage/teamOrderStorage";
import { teamKey } from "../engine/teamUtils";
import { supabase } from "../storage/supabase";
import CombatOrderEditor from "./CombatOrderEditor";

interface CombatHistoryProps {
  open: boolean;
  combats: Combat[];
  onClose: () => void;
  onBack: () => void;
  initialUserId?: string | null;
}

interface Profile {
  id: string;
  display_name: string | null;
}

interface OrderEditorState {
  teamIds: string[];
  title: string;
}

const COMBATS_PER_PAGE = 100;

export default function CombatHistory({
  open,
  combats,
  onClose,
  onBack,
  initialUserId = null,
}: CombatHistoryProps) {
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [teamOrders, setTeamOrders] = useState<Map<string, string[]>>(
    new Map()
  );
  const [teamOrdersLoading, setTeamOrdersLoading] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deletedIds, setDeletedIds] = useState<Set<string>>(new Set());
  const [orderEditor, setOrderEditor] = useState<OrderEditorState | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [showOnlyOrderToEdit, setShowOnlyOrderToEdit] = useState(false);
  const [selectedUserId, setSelectedUserId] = useState<string | null>(
    initialUserId
  );

  const visibleCombats = useMemo(
    () =>
      combats.filter(
        (combat) =>
          (!combat.id || !deletedIds.has(combat.id)) &&
          (!selectedUserId || combat.user_id === selectedUserId)
      ),
    [combats, deletedIds, selectedUserId]
  );

  const combatsWithOrderToEdit = useMemo(
    () =>
      visibleCombats.filter(
        (combat) =>
          !teamOrders.has(teamKey(combat.enemy_heroes)) ||
          !teamOrders.has(teamKey(combat.my_heroes))
      ),
    [visibleCombats, teamOrders]
  );

  const displayedCombats = useMemo(
    () => (showOnlyOrderToEdit ? combatsWithOrderToEdit : visibleCombats),
    [showOnlyOrderToEdit, combatsWithOrderToEdit, visibleCombats]
  );

  const userIds = useMemo(
    () =>
      Array.from(
        new Set(
          combats
            .filter((combat) => !combat.id || !deletedIds.has(combat.id))
            .map((combat) => combat.user_id)
            .filter((id): id is string => Boolean(id))
        )
      ),
    [combats, deletedIds]
  );

  const totalPages = Math.max(
    1,
    Math.ceil(displayedCombats.length / COMBATS_PER_PAGE)
  );

  const paginatedCombats = useMemo(
    () =>
      displayedCombats.slice(
        (currentPage - 1) * COMBATS_PER_PAGE,
        currentPage * COMBATS_PER_PAGE
      ),
    [displayedCombats, currentPage]
  );

  useEffect(() => {
    setCurrentPage(1);
  }, [showOnlyOrderToEdit, selectedUserId]);

  useEffect(() => {
    if (open) setSelectedUserId(initialUserId);
  }, [open, initialUserId]);

  useEffect(() => {
    setCurrentPage((page) => Math.min(page, totalPages));
  }, [totalPages]);

  useEffect(() => {
    if (!open) return;

    let cancelled = false;

    setTeamOrdersLoading(true);
    setTeamOrders(new Map());
    setShowOnlyOrderToEdit(false);

    async function loadOrders() {
      try {
        const orders = await loadTeamOrders();

        if (!cancelled) {
          setTeamOrders(
            new Map(
              orders.map((o: TeamOrder) => [o.team_key, o.ordered_hero_ids])
            )
          );
        }
      } catch (error) {
        console.error("Erreur chargement des ordres d'équipes :", error);
      } finally {
        if (!cancelled) setTeamOrdersLoading(false);
      }
    }

    void loadOrders();

    return () => {
      cancelled = true;
    };
  }, [open]);

  useEffect(() => {
    let cancelled = false;

    async function loadProfiles() {
      if (!userIds.length) {
        setProfiles([]);
        return;
      }

      const { data, error } = await supabase
        .from("profiles")
        .select("id, display_name")
        .in("id", userIds);

      if (error) {
        console.error("Erreur chargement des utilisateurs :", error);
        return;
      }

      if (!cancelled) {
        setProfiles((data ?? []) as Profile[]);
      }
    }

    void loadProfiles();

    return () => {
      cancelled = true;
    };
  }, [userIds]);

  if (!open) return null;

  const totalCombats = visibleCombats.length;
  const victories = visibleCombats.filter((combat) => combat.won).length;

  const getHero = (id: string) => HEROES.find((hero) => hero.id === id);

  const getUserName = (id?: string | null) =>
    !id
      ? "Utilisateur inconnu"
      : profiles.find((p) => p.id === id)?.display_name?.trim() ||
        "Utilisateur";

  const getTeamHeroes = (ids: string[]) =>
    ids.map(getHero).filter((hero): hero is Hero => Boolean(hero));

  const getDisplayedOrder = (ids: string[]) =>
    teamOrders.get(teamKey(ids)) ?? ids;

  const openOrderEditor = (teamIds: string[], title: string) =>
    setOrderEditor({ teamIds: [...teamIds], title });

  const handleOrderSaved = (orderedHeroIds: string[]) => {
    if (!orderEditor) return;

    setTeamOrders((current) =>
      new Map(current).set(teamKey(orderEditor.teamIds), orderedHeroIds)
    );

    setOrderEditor(null);
  };

  async function handleDelete(combat: Combat) {
    if (!combat.id) return;

    if (
      !window.confirm("Supprimer définitivement ce combat de l'historique ?")
    ) {
      return;
    }

    try {
      setDeletingId(combat.id);
      await deleteCombat(combat.id);
      setDeletedIds((current) => new Set(current).add(combat.id!));
    } catch (error) {
      console.error("Erreur suppression combat :", error);
      window.alert("Impossible de supprimer ce combat.");
    } finally {
      setDeletingId(null);
    }
  }

  function HeroPortrait({ heroId }: { heroId: string }) {
    const hero = getHero(heroId);

    if (!hero) {
      return (
        <div className="min-w-0 text-center">
          <span className="ui-text-soft block truncate text-[8px]">
            {heroId}
          </span>
        </div>
      );
    }

    return <HeroListItem hero={hero} size="history" />;
  }

  if (orderEditor) {
    const editorHeroes = getTeamHeroes(orderEditor.teamIds);

    return (
      <div
        className="fixed inset-0 z-[90] flex items-center justify-center bg-black/75 p-3 backdrop-blur-sm sm:p-4"
        onClick={onClose}
        role="presentation"
      >
        <section
          className="ui-modal flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border shadow-2xl"
          role="dialog"
          aria-modal="true"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="ui-text-soft border-b ui-divider px-5 py-2 text-center text-[10px] font-black uppercase tracking-wide">
            {orderEditor.title}
          </div>

          <CombatOrderEditor
            heroes={editorHeroes}
            initialOrder={teamOrders.get(teamKey(orderEditor.teamIds))}
            onBack={() => setOrderEditor(null)}
            onSaved={handleOrderSaved}
          />
        </section>
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/75 p-3 backdrop-blur-sm sm:p-4"
      onClick={onClose}
      role="presentation"
    >
      <section
        className="ui-modal flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-3xl border shadow-2xl"
        role="dialog"
        aria-modal="true"
        aria-labelledby="combat-history-title"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="ui-modal-header p-5 sm:p-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2
                id="combat-history-title"
                className="ui-text-primary text-xl font-black"
              >
                📜 Historique des combats
              </h2>

              <p className="ui-text-secondary mt-1 text-xs sm:text-sm">
                Historique commun des combats enregistrés.
              </p>

              <div className="mt-3 flex flex-wrap items-center gap-2">
                <div
                  className="inline-flex items-center rounded-lg border px-3 py-1.5"
                  style={{
                    borderColor: "rgb(from var(--ui-theme) r g b / 0.7)",
                  }}
                >
                  <span className="text-xs font-bold text-white">
                    {totalCombats} combats · {victories} victoires
                  </span>
                </div>

                <label className="inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-bold"
                  style={{ borderColor: "rgb(from var(--ui-theme) r g b / 0.7)" }}>
                  <span aria-hidden="true">👤</span>
                  <span className="sr-only">Filtrer par utilisateur</span>
                  <select
                    value={selectedUserId ?? ""}
                    onChange={(event) =>
                      setSelectedUserId(event.target.value || null)
                    }
                    className="max-w-[190px] bg-transparent text-xs font-bold outline-none"
                    aria-label="Filtrer l'historique par utilisateur"
                  >
                    <option value="">Tous les utilisateurs</option>
                    {userIds.map((userId) => (
                      <option
                        key={userId}
                        value={userId}
                        style={{
                          backgroundColor: "var(--ui-panel)",
                          color: "var(--ui-text-primary)",
                        }}
                      >
                        {getUserName(userId)}
                      </option>
                    ))}
                  </select>
                </label>

                <button
                  type="button"
                  onClick={() => setShowOnlyOrderToEdit((active) => !active)}
                  disabled={
                    !teamOrdersLoading && !combatsWithOrderToEdit.length
                  }
                  aria-pressed={showOnlyOrderToEdit}
                  title={
                    teamOrdersLoading
                      ? "Vérification des ordres..."
                      : combatsWithOrderToEdit.length
                        ? "Afficher uniquement les combats dont au moins un ordre doit être édité"
                        : "Aucun combat avec un ordre à éditer"
                  }
                  className="inline-flex items-center rounded-lg border px-3 py-1.5 text-xs font-black transition disabled:cursor-not-allowed disabled:opacity-40"
                  style={{
                    borderColor: "rgb(from var(--ui-theme) r g b / 0.7)",
                    backgroundColor: showOnlyOrderToEdit
                      ? "var(--ui-theme)"
                      : "rgb(from var(--ui-theme) r g b / 0.12)",
                    color: showOnlyOrderToEdit
                      ? "#fff"
                      : "var(--ui-text-primary)",
                  }}
                >
                  {teamOrdersLoading
                    ? "⏳ Vérification..."
                    : `✏️ Éditer l'ordre${combatsWithOrderToEdit.length ? ` (${combatsWithOrderToEdit.length})` : ""}`}
                </button>
              </div>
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

        <div className="min-h-0 overflow-y-auto p-4 sm:p-6">
          {!displayedCombats.length ? (
            <p className="ui-text-soft py-12 text-center text-sm">
              {showOnlyOrderToEdit
                ? "Tous les combats ont déjà un ordre connu."
                : "Aucun combat enregistré."}
            </p>
          ) : (
            <div className="space-y-3">
              {paginatedCombats.map((combat, index) => {
                const combatNumber =
                  (currentPage - 1) * COMBATS_PER_PAGE + index + 1;

                const enemyKnown = teamOrders.has(teamKey(combat.enemy_heroes));

                const teamKnown = teamOrders.has(teamKey(combat.my_heroes));

                const orderButton = (
                  ids: string[],
                  title: string,
                  known: boolean
                ) => (
                  <button
                    type="button"
                    onClick={() => openOrderEditor(ids, title)}
                    disabled={teamOrdersLoading}
                    className={`combat-history-order-button ${
                      teamOrdersLoading
                        ? "combat-history-order-button-loading"
                        : known
                          ? "combat-history-order-button-known"
                          : "combat-history-order-button-unknown"
                    }`}
                  >
                    {teamOrdersLoading
                      ? "⏳ Vérification..."
                      : known
                        ? "✓ Ordre connu"
                        : "✏️ Éditer l'ordre"}
                  </button>
                );

                return (
                  <div
                    key={
                      combat.id ?? `${combat.created_at ?? "combat"}-${index}`
                    }
                    className="ui-card is-active rounded-2xl p-4"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="ui-text-primary text-xs font-bold">
                            Combat #{combatNumber}
                          </span>

                          <span
                            className={
                              combat.won
                                ? "combat-history-result-success"
                                : "combat-history-result-danger"
                            }
                          >
                            {combat.won ? "Victoire" : "Défaite"}
                          </span>
                        </div>

                        <div className="ui-text-soft mt-1 text-[10px]">
                          {combat.created_at
                            ? new Date(combat.created_at).toLocaleString(
                                "fr-FR",
                                {
                                  dateStyle: "short",
                                  timeStyle: "short",
                                }
                              )
                            : "Date inconnue"}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleDelete(combat)}
                        disabled={!combat.id || deletingId === combat.id}
                        className="ui-button-sm combat-history-delete"
                      >
                        {deletingId === combat.id ? "…" : "🗑️ Supprimer"}
                      </button>
                    </div>

                    <div className="mt-3 grid gap-3 lg:grid-cols-2">
                      <div className="combat-history-section">
                        <div className="mb-2 flex items-center justify-between gap-2">
                          <div className="ui-text-soft text-[10px] font-black uppercase tracking-wide">
                            Ennemis
                          </div>

                          <div className="flex flex-wrap items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                document.dispatchEvent(
                                  new CustomEvent("combat-history:reuse-enemy-team", {
                                    detail: combat.enemy_heroes,
                                  })
                                )
                              }
                              className="ui-button-sm"
                              title="Recharger ces cinq héros dans la sélection des ennemis"
                            >
                              ↩ Réutiliser l'équipe
                            </button>
                            {orderButton(
                              combat.enemy_heroes,
                              "Ordre des ennemis",
                              enemyKnown
                            )}
                          </div>
                        </div>

                        <div className="grid grid-cols-5 gap-1 sm:gap-2">
                          {getDisplayedOrder(combat.enemy_heroes).map(
                            (id, i) => (
                              <HeroPortrait key={`${id}-${i}`} heroId={id} />
                            )
                          )}
                        </div>
                      </div>

                      <div className="combat-history-section">
                        <div className="mb-2 flex items-center justify-between gap-2">
                          <div className="ui-text-soft text-[10px] font-black uppercase tracking-wide">
                            Équipe
                          </div>

                          {orderButton(
                            combat.my_heroes,
                            "Ordre de mon équipe",
                            teamKnown
                          )}
                        </div>

                        <div className="grid grid-cols-5 gap-1 sm:gap-2">
                          {getDisplayedOrder(combat.my_heroes).map((id, i) => (
                            <HeroPortrait key={`${id}-${i}`} heroId={id} />
                          ))}
                        </div>
                      </div>
                    </div>

                    <div className="ui-text-secondary mt-3 flex items-center gap-2 border-t ui-divider pt-2 text-[10px]">
                      <span>👤</span>
                      <span>Enregistré par :</span>

                      <strong className="ui-text-primary">
                        {getUserName(combat.user_id)}
                      </strong>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {totalPages > 1 && (
          <nav
            className="flex flex-wrap items-center justify-between gap-2 border-t ui-divider px-4 py-3 sm:px-5 sm:py-4"
            aria-label="Pagination de l'historique"
          >
            <span className="ui-text-soft text-[10px] font-semibold">
              Page {currentPage} / {totalPages} · {COMBATS_PER_PAGE} combats max
            </span>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setCurrentPage((page) => Math.max(1, page - 1))}
                disabled={currentPage === 1}
                className="ui-button-sm disabled:cursor-not-allowed disabled:opacity-40"
              >
                ← Précédente
              </button>

              <button
                type="button"
                onClick={() =>
                  setCurrentPage((page) => Math.min(totalPages, page + 1))
                }
                disabled={currentPage === totalPages}
                className="ui-button-sm disabled:cursor-not-allowed disabled:opacity-40"
              >
                Suivante →
              </button>
            </div>
          </nav>
        )}

        <footer className="ui-modal-footer flex justify-end px-4 py-3 sm:px-5 sm:py-4">
          <button type="button" onClick={onBack} className="ui-button">
            ← Retour au Admin Panel
          </button>
        </footer>
      </section>
    </div>
  );
}
