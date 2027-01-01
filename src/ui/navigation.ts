// Going from one screen to another. Each fight has its own address, and without one it's the Tutorial screen.
import { getWinner } from "../rules/creatures";
import type { Battle } from "../rules/types";
import type { BattleStore } from "../store";
import { byId } from "./dom";
import { keepLocks } from "./partySave";

const PARAMETER = "battle";

/** The battle named in the address, such as ?battle=goblin-hideout, if there is one. */
export const battleFromAddress = (battles: Battle[]): Battle | undefined =>
  battles.find((battle) => battle.id === new URLSearchParams(location.search).get(PARAMETER));

/** Go to a battle by loading the page again. It starts on the party screen. */
export const play = (battle: Battle): void => {
  keepLocks();
  location.assign(`?${PARAMETER}=${battle.id}`);
};

export const openTutorial = (): void => {
  keepLocks();
  location.assign(location.pathname);
};

/** The way back to the Tutorial screen, plus the buttons shown when a battle ends. */
export function setupNavigation(store: BattleStore, battles: Battle[], current: Battle): void {
  const next = battles[battles.indexOf(current) + 1];
  const nextButton = byId("next-battle");
  const againButton = byId("new-battle");
  nextButton.addEventListener("click", () => play(next));
  againButton.addEventListener("click", () => play(current));
  byId("open-tutorial").addEventListener("click", openTutorial);

  const render = () => {
    const winner = getWinner(store.state);
    againButton.hidden = winner === null;
    nextButton.hidden = winner !== "heroes" || next === undefined;
  };
  store.subscribe(render);
  render();
}
