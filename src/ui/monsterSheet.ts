import { shieldMate, wardBonus } from "../rules/combat/modifiers";
import { getCreature, getStatBlock, isAlive } from "../rules/creatures";
import { GOBLIN_TACTICS, SHIELD_WALL, knownDefense, knowsDamageType, knowsPower, knowsStats, knowsType, knowsWeaknesses } from "../rules/knowledge";
import type { DamageType, Defense } from "../rules/types";
import type { BattleStore } from "../store";
import { effects, group } from "./characterSheet";
import { DEFENSE_NAMES, describeHp, describePower, describeRange, signed } from "./describe";
import { byId, element } from "./dom";
import { boldKeywords } from "./keywords";

/** Shows what the party knows about a monster. Returns a function that opens it for one of them. */
export function setupMonsterSheet(store: BattleStore): (creatureId: string) => void {
  const dialog = byId("monster-sheet") as HTMLDialogElement;
  let shownId = "";

  const render = () => {
    const { state, statBlocks } = store;
    const creature = getCreature(state, shownId);
    const block = getStatBlock(statBlocks, creature.statBlockId);
    const { id, level, role, type, minion, speed, features } = block;
    const all = knowsStats(state, id);

    byId("monster-sheet-name").textContent = `${creature.name} (${block.name.toLowerCase()})`;
    byId("monster-sheet-summary").textContent = creature.object
      ? "Protects the prophet: +2 to all his defenses while it stands. It can't move or attack, and you can destroy it."
      : knowsType(state, id)
      ? `${type}. Level ${level} ${role}${minion ? ", a minion: any hit takes it down" : ""}.`
      : "You don't know what this is.";

    const row = (name: string, value: string) => group("tr", "", element("th", name), element("td", value));
    const defenseRows = (Object.keys(DEFENSE_NAMES) as Defense[]).map((defense) => {
      const known = knownDefense(state, block, defense);
      const line = row(DEFENSE_NAMES[defense], describeRange(known));
      // Without this, a range looks like an odd stat.
      const unsure = (known.min ?? known.max) !== undefined && known.min !== known.max;
      if (unsure) line.lastElementChild!.append(" ", element("span", "(from your attacks)", "detail"));
      return line;
    });
    /** Only what the party has noticed, unless its check was good enough to know them all. */
    const typeRow = (name: string, amounts: Partial<Record<DamageType, number>> = {}) => {
      const known = (Object.entries(amounts) as [DamageType, number][]).filter(([type]) => knowsDamageType(state, id, type));
      return row(name, known.map(([type, amount]) => `${amount} ${type}`).join(", ") || (knowsWeaknesses(state, id) ? "Nothing" : "?"));
    };
    const table = group(
      "table", "",
      row("Health", describeHp(statBlocks, creature)),
      ...defenseRows,
      typeRow("Weak to", block.vulnerable),
      typeRow("Resists", block.resist),
      ...(creature.object ? [] : [row("Speed", all ? String(speed) : "?")]),
    );

    const entries = block.powers
      .filter((power) => knowsPower(state, id, power.id))
      .map((power) => group("li", power.usage ?? "at-will", element("strong", power.name), element("p", describePower(power, all ? "known" : "seen"))));
    if (all && features?.twoActions) {
      entries.push(group("li", "", element("strong", "Two actions"), element("p", "It gets two standard actions every turn, unless it starts the turn dazed.")));
    }
    if (all && features?.transforms) {
      entries.push(group("li", "", element("strong", "Transformation"), element("p", `Once bloodied, it changes: it shakes off every effect, pushes everyone next to it ${features.transforms.push} squares, and fights up close from then on.`)));
    }
    if (all && features?.leadership) {
      const { range, bonus } = features.leadership;
      entries.push(group("li", "", element("strong", "Leadership"), element("p", `Its allies within ${range} squares get ${signed(bonus)} to attack rolls.`)));
    }
    if (features?.goblinTactics && knowsPower(state, id, GOBLIN_TACTICS)) {
      entries.push(group("li", "", element("strong", "Goblin Tactics"), element("p", "When a melee attack misses it, it can shift 1 square. Uses its immediate action, so once per round.")));
    }
    if (all && block.leavesBones) {
      entries.push(group("li", "", element("strong", "Bones"), element("p", "It leaves bones that can be raised again, unless someone stands on them. If radiant damage finishes it, it burns to ash and leaves none.")));
    }
    const walls = features?.shieldWall !== undefined && knowsPower(state, id, SHIELD_WALL);
    const wallBonus = `${signed(features?.shieldWall ?? 0)} to AC`;
    if (walls) {
      entries.push(group("li", "", element("strong", "Shield Wall"), element("p", `${wallBonus} while next to another ${block.name.toLowerCase()}.`)));
    }
    const mate = walls && isAlive(creature) ? shieldMate(statBlocks, state, creature) : undefined;
    const others = mate ? [{ name: "Shield Wall", text: `${wallBonus} while next to ${mate.name}.` }] : [];
    // Anyone can see the crystals at work, so this needs no check.
    const ward = wardBonus(statBlocks, state, creature);
    if (ward > 0) others.push({ name: "Protected by crystals", text: `${signed(ward)} to all defenses. Goes down with each crystal you destroy.` });
    const powers = group("section", "", element("h3", "Powers"), group("ul", "entries powers", ...entries));
    const defensesTip = "more about its defenses each time you attack them";
    powers.append(element("p", all ? `You learn ${defensesTip}.` : `You learn what each of its powers does when it uses it, and ${defensesTip}.`, "detail"));

    byId("monster-sheet-content").replaceChildren(
      group("div", "", group("section", "", element("h3", "What you know"), table)),
      ...(creature.object ? [] : [group("div", "", effects(state, creature, others), powers)]),
    );
    for (const text of dialog.querySelectorAll<HTMLElement>("#monster-sheet-summary, #monster-sheet-content p:not(.detail)")) boldKeywords(text);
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
