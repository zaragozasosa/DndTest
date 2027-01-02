// The party screen's first view of a hero: only what you need to know to play them.
import { ABILITY_NAMES, SKILL_NAMES, trainedSkillsOf } from "../rules/character/buildHero";
import type { Ability, Hero } from "../rules/character/types";
import type { Power } from "../rules/types";
import { actionIcon, iconFor } from "./actionIcons";
import { equipment, group } from "./characterSheet";
import { DEFENSE_NAMES, damageName, signed } from "./describe";
import { element } from "./dom";

const GROUPS: [usage: string, title: string][] = [
  ["at-will", "At-will powers"], ["encounter", "Encounter powers, once per battle"], ["daily", "Daily power, one for the whole party"],
];

/** "+8 vs AC, 1d8+5 damage", or a few words for powers that don't attack. */
export function briefPower({ attack, hit, target, uses }: Power): string {
  const times = uses ? `, ${uses} per battle` : "";
  if (target.type === "teleport") return `teleport ${target.range} squares${times}`;
  if (!attack) return `${target.type === "self" ? "heal yourself" : "heal an ally"}${times}`;
  const damage = hit.find((effect) => effect.type === "damage");
  const amount = damage && `${damage.dice ?? ""}${damage.dice ? (damage.bonus ? signed(damage.bonus) : "") : damage.bonus} ${damageName(damage.damageType)}`;
  return [`${signed(attack.bonus)} vs ${DEFENSE_NAMES[attack.vs]}`, ...(amount ? [amount] : [])].join(", ") + times;
}

const tile = (name: string, value: string, extra?: string): HTMLElement =>
  group("li", "", element("span", name), element("strong", value), ...(extra ? [element("span", extra)] : []));

/** `open` shows everything about a power. */
export function partySummary(hero: Hero, edit: HTMLElement, open: (power: Power) => void): HTMLElement {
  const { character, modifiers, statBlock } = hero;
  const { defenses } = statBlock;
  const feats = character.feats ?? [];

  const scores = (Object.keys(ABILITY_NAMES) as Ability[]).map((ability) => {
    const item = tile(ability.toUpperCase(), String(character.abilities[ability]), signed(modifiers[ability]));
    item.title = ABILITY_NAMES[ability];
    return item;
  });
  const skills = trainedSkillsOf(character)
    .map((skill) => ({ name: SKILL_NAMES[skill], bonus: statBlock.skills![skill] }))
    .sort((a, b) => a.name.localeCompare(b.name))
    .map(({ name, bonus }) => group("li", "", element("span", name), element("strong", signed(bonus))));

  const powerRow = (power: Power): HTMLElement => {
    const button = element("button", "", power.usage ?? "at-will") as HTMLButtonElement;
    button.type = "button";
    button.dataset.key = `power-${power.id}`;
    button.append(actionIcon(iconFor(power)), element("strong", power.name), element("span", briefPower(power)));
    button.addEventListener("click", () => open(power));
    return group("li", "", button);
  };
  const powers = GROUPS.flatMap(([usage, title]) => {
    const list = statBlock.powers.filter((power) => (power.usage ?? "at-will") === usage);
    return list.length > 0 ? [group("section", "", element("h3", title), group("ul", "brief", ...list.map(powerRow)))] : [];
  });

  return group(
    "div", "",
    group(
      "div", "",
      group("div", "status", element("h2", `${character.race.name} ${character.class.name.toLowerCase()}`), edit),
      group("section", "", element("h3", "Ability scores"), group("ul", "abilities six", ...scores)),
      group(
        "section", "", element("h3", "Result"),
        group("ul", "abilities", tile("Hit points", String(statBlock.maxHp)), tile("Speed", String(statBlock.speed)), tile("Initiative", signed(statBlock.initiativeMod))),
        group("ul", "abilities four", ...(["ac", "fortitude", "reflex", "will"] as const).map((defense) => tile(DEFENSE_NAMES[defense], String(defenses[defense])))),
      ),
      equipment(hero),
      ...(feats.length > 0 ? [group("section", "", element("h3", feats.length === 1 ? "Feat" : "Feats"), element("p", feats.map(({ name }) => name).join(", ")))] : []),
      group("section", "", element("h3", "Trained skills"), group("ul", "skills", ...skills)),
    ),
    group("div", "", ...powers, element("p", "Select a power to see all its details.", "detail")),
  );
}
