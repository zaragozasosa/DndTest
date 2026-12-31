import { getWinner } from "../rules/creatures";
import type { Battle } from "../rules/types";
import type { BattleStore } from "../store";
import { byId } from "./dom";
import { keepLocks } from "./partySave";

const PARAMETER = "battle";

/** The battle named in the address, such as ?battle=goblin-hideout, or the first one. */
export const battleFromAddress = (battles: Battle[]): Battle =>
  battles.find((battle) => battle.id === new URLSearchParams(location.search).get(PARAMETER)) ?? battles[0];

/** Go to a battle by loading the page again. */
export const play = (battle: Battle): void => {
  keepLocks();
  location.assign(`?${PARAMETER}=${battle.id}`);
};

/** The battle list, plus the buttons shown when a battle ends. */
export function setupBattlePicker(store: BattleStore, battles: Battle[], current: Battle): void {
  const picker = byId("battle-picker") as HTMLSelectElement;
  picker.replaceChildren(...battles.map(({ id, name }) => new Option(name, id, false, id === current.id)));
  picker.addEventListener("change", () => play(battles[picker.selectedIndex]));

  const next = battles[battles.indexOf(current) + 1];
  const nextButton = byId("next-battle");
  const againButton = byId("new-battle");
  nextButton.addEventListener("click", () => play(next));
  againButton.addEventListener("click", () => play(current));

  const render = () => {
    const winner = getWinner(store.state);
    againButton.hidden = winner === null;
    nextButton.hidden = winner !== "heroes" || next === undefined;
  };
  store.subscribe(render);
  render();
}
