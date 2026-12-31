import { getCreature, getStatBlock } from "../rules/creatures";
import { knownDefense, knowsEverything, knowsPower, knowsType } from "../rules/knowledge";
import type { Defense } from "../rules/types";
import type { BattleStore } from "../store";
import { group } from "./characterSheet";
import { CONDITION_NAMES, DEFENSE_NAMES, describeHp, describePower, describeRange, signed } from "./describe";
import { byId, element } from "./dom";

/** Shows what the party knows about a monster. Returns a function that opens it for one of them. */
export function setupMonsterSheet(store: BattleStore): (creatureId: string) => void {
  const dialog = byId("monster-sheet") as HTMLDialogElement;
  let shownId = "";

  const render = () => {
    const { state, statBlocks } = store;
    const creature = getCreature(state, shownId);
    const block = getStatBlock(statBlocks, creature.statBlockId);
    const { id, level, role, type, minion, speed, features } = block;
    const all = knowsEverything(state, id);

    byId("monster-sheet-name").textContent = `${creature.name} (${block.name.toLowerCase()})`;
    byId("monster-sheet-summary").textContent = knowsType(state, id)
      ? `${type}. Level ${level} ${role}${minion ? ", a minion: any hit takes it down" : ""}.`
      : "You don't know what this is.";

    const row = (name: string, value: string, detail = "") =>
      group("tr", "", element("th", name), element("td", value), element("td", detail));
    const defenseRows = (Object.keys(DEFENSE_NAMES) as Defense[]).map((defense) =>
      row(DEFENSE_NAMES[defense], describeRange(knownDefense(state, block, defense))),
    );
    const conditions = creature.conditions.map((c) => CONDITION_NAMES[c.type]).filter(Boolean).join(", ");
    const table = group(
      "table", "",
      row("Health", describeHp(statBlocks, creature), conditions),
      ...defenseRows,
      row("Speed", all ? String(speed) : "?"),
    );

    const entries = block.powers
      .filter((power) => knowsPower(state, id, power.id))
      .map((power) => group("li", power.usage ?? "at-will", element("strong", power.name), element("p", describePower(power))));
    if (all && features?.leadership) {
      const { range, bonus } = features.leadership;
      entries.push(group("li", "", element("strong", "Leadership"), element("p", `Its allies within ${range} squares get ${signed(bonus)} to attack rolls.`)));
    }
    const powers = group("section", "", element("h3", "Powers"), group("ul", "entries powers", ...entries));
    if (!all) powers.append(element("p", "You learn each of its powers when it uses it, and more about its defenses each time you attack them.", "detail"));

    byId("monster-sheet-content").replaceChildren(
      group("div", "", group("section", "", element("h3", "What you know"), table)),
      group("div", "", powers),
    );
  };

  byId("monster-sheet-close").addEventListener("click", () => dialog.close());
  // A click on the dialog itself, not its contents, is a click on the backdrop.
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close();
  });
  store.subscribe(() => {
    if (dialog.open) render();
  });

  return (creatureId) => {
    shownId = creatureId;
    render();
    if (!dialog.open) dialog.showModal();
  };
}
