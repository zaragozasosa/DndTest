import { ABILITY_NAMES, SKILLS, SKILL_NAMES, implementOf, rangeOf, trainedSkillsOf } from "../rules/character/buildHero";
import type { Ability, Feature, Hero, HeroPower } from "../rules/character/types";
import { getCreature, HEROIC_EFFORT, SECOND_CHANCE, activeCreature, isAlive, isBloodied, isDying, surgeValue, usesLeft } from "../rules/creatures";
import { totalBonus } from "../rules/bonuses";
import type { Bonus, Creature, GameState } from "../rules/types";
import type { BattleStore } from "../store";
import { describeCondition, describePower, signed, weaponExtras } from "./describe";
import { byId, element } from "./dom";

/** "10 base + 7 Scale armor - 1 something" */
export const explain = (parts: Bonus[]): string =>
  parts
    .map(({ label, value }, i) => {
      const sign = value < 0 ? "- " : i > 0 ? "+ " : "";
      return `${sign}${Math.abs(value)} ${label}`;
    })
    .join(" ");

export function group(tag: string, className: string, ...children: Node[]): HTMLElement {
  const node = element(tag, "", className);
  node.append(...children);
  return node;
}

function abilities({ character, modifiers }: Hero): HTMLElement {
  const tiles = (Object.keys(ABILITY_NAMES) as Ability[]).map((key) =>
    group(
      "li", "",
      element("span", ABILITY_NAMES[key]),
      element("strong", String(character.abilities[key])),
      element("span", signed(modifiers[key])),
    ),
  );
  return group("section", "", element("h3", "Abilities"), group("ul", "abilities", ...tiles));
}

function numbers(store: BattleStore, hero: Hero, creature: Creature): HTMLElement {
  const { statBlock, parts, surgesPerDay } = hero;
  const { ac, fortitude, reflex, will } = statBlock.defenses;
  const row = (name: string, value: string, detail: string, className = "") =>
    group("tr", "", element("th", name), element("td", value, className), element("td", detail));
  const bloodied = isBloodied(store.statBlocks, creature);
  const table = group(
    "table", "",
    row("Hit points", `${creature.hp}/${statBlock.maxHp}${creature.tempHp ? ` +${creature.tempHp} temporary` : ""}`, explain(parts.maxHp), bloodied ? "bloodied" : ""),
    row("Bloodied", String(Math.floor(statBlock.maxHp / 2)), "half your hit points, or less"),
    row("Healing surge", String(surgeValue(statBlock.maxHp)), `${surgesPerDay} per day (not counted yet)`),
    row("Action points", String(store.state.pools[creature.team].actionPoints), "shared by the party, for one extra standard action"),
    row("AC", String(ac), explain(parts.ac)),
    row("Fortitude", String(fortitude), explain(parts.fortitude)),
    row("Reflex", String(reflex), explain(parts.reflex)),
    row("Will", String(will), explain(parts.will)),
    row("Speed", String(statBlock.speed), explain(parts.speed)),
    row("Initiative", signed(statBlock.initiativeMod), explain(parts.initiative)),
  );
  return group("section", "", element("h3", "Combat"), table);
}

function skills({ character, skillParts }: Hero): HTMLElement {
  const trained = trainedSkillsOf(character);
  const items = SKILLS.map((skill) => {
    const item = group(
      "li", trained.includes(skill) ? "trained" : "",
      element("span", SKILL_NAMES[skill]), element("strong", signed(totalBonus(skillParts[skill]))),
    );
    item.title = explain(skillParts[skill]);
    return item;
  });
  return group("section", "", element("h3", "Skills"), group("ul", "skills", ...items), element("p", "Trained skills are highlighted.", "detail"));
}

export function features(title: string, list: Feature[]): HTMLElement {
  const items = list.map(({ name, text }) => group("li", "", element("strong", name), element("p", text)));
  return group("section", "", element("h3", title), group("ul", "entries", ...items));
}

function powers({ statBlock, attackParts }: Hero, state: GameState, creature: Creature): HTMLElement {
  const items = statBlock.powers.map((power) => {
    const used = usesLeft(state, creature, power) === 0;
    const item = group(
      "li", power.usage ?? "at-will",
      element("strong", used ? `${power.name} (used)` : power.name),
      element("p", describePower(power)),
    );
    const attack = attackParts[power.id];
    if (attack) item.append(element("p", `To hit: ${explain(attack)}`, "detail"));
    return item;
  });
  return group("section", "", element("h3", "Powers"), group("ul", "entries powers", ...items));
}

/** What the hero wears and carries. */
export function equipment({ character }: Hero): HTMLElement {
  const { armor, shield, race } = character;
  const weapons = new Set(character.powers.flatMap(({ attack }: HeroPower) => (attack?.weapon ? [attack.weapon] : [])));
  const lines = [
    `${armor.name}: +${armor.ac} AC${armor.speedPenalty && !race.ignoresArmorSpeed ? `, -${armor.speedPenalty} speed` : ""}`,
    ...(shield ? [`${shield.name}: +${shield.bonus} AC and Reflex`] : []),
    ...[...weapons].map(
      (weapon) => {
        const { name, dice, proficiency, reach, twoHanded } = weapon;
        const range = rangeOf(character, weapon);
        const extras = weaponExtras(weapon);
        return `${name}: ${dice} damage, +${proficiency} proficiency${range ? `, range ${range}` : ""}${reach ? `, reach ${reach}` : ""}${twoHanded ? ", two-handed" : ""}${extras && `, ${extras}`}`;
      },
    ),
    // A staff is already listed as a weapon.
    ...(implementOf(character) === "holy symbol" ? ["Holy symbol: for prayers that don't use a weapon"] : []),
  ];
  return group("section", "", element("h3", "Equipment"), group("ul", "gear", ...lines.map((line) => element("li", line))));
}

/** Buffs and debuffs on a creature right now. `others` are any that aren't conditions. */
export function effects(state: GameState, creature: Creature, more: { name: string; text: string }[] = []): HTMLElement {
  const names = creature.hiddenFrom.map((id) => getCreature(state, id).name).join(", ");
  const hidden = {
    name: "Hidden",
    text: `From ${names}. Combat advantage against them, and they get -5 to hit you and no opportunity attacks. In a thicket, they can't target you until they find you. Until you attack, move more than 2 squares, or they can see you clearly.`,
  };
  const others = names ? [hidden, ...more] : more;
  if (creature.conditions.length + others.length === 0) {
    return group("section", "", element("h3", "Effects"), element("p", "None right now.", "detail"));
  }
  return features("Effects", [...others, ...creature.conditions.map((condition) => describeCondition(state, condition))]);
}

/** A read-only sheet for the heroes. Returns a function that opens it for one of them. */
export function setupCharacterSheet(store: BattleStore, heroes: Record<string, Hero>): (creatureId: string) => void {
  const dialog = byId("sheet") as HTMLDialogElement;
  const content = byId("sheet-content");
  const tabs = byId("sheet-tabs");
  let shownId = "";

  const party = () => store.state.creatures.filter((creature) => creature.team === "heroes");

  const render = () => {
    const creature = party().find((c) => c.id === shownId);
    if (!creature) return;
    const hero = heroes[creature.statBlockId];
    const { level, race, class: characterClass, feats = [] } = hero.character;

    byId("sheet-name").textContent = creature.name;
    byId("sheet-summary").textContent = `Level ${level} ${race.name} ${characterClass.name}${isAlive(creature) ? "" : isDying(creature) ? ", dying" : ", dead"}`;
    for (const tab of tabs.querySelectorAll("button")) {
      tab.setAttribute("aria-pressed", String(tab.dataset.creatureId === shownId));
    }
    content.replaceChildren(
      group("div", "", abilities(hero), numbers(store, hero, creature), skills(hero), equipment(hero)),
      group(
        "div", "",
        effects(store.state, creature),
        features(`${characterClass.name} features`, hero.features),
        features(`${race.name} traits`, hero.traits.map((feature) =>
          (feature.grants?.secondChance && creature.usedPowers.includes(SECOND_CHANCE)) ||
        (feature.grants?.heroicEffort && creature.usedPowers.includes(HEROIC_EFFORT)) ? { ...feature, name: `${feature.name} (used)` } : feature)),
        ...(hero.character.background ? [features("Background", [hero.character.background])] : []),
        ...(feats.length > 0 ? [features("Feats", feats)] : []),
        powers(hero, store.state, creature),
      ),
    );
  };

  const open = (creatureId: string) => {
    shownId = creatureId;
    render();
    if (!dialog.open) dialog.showModal();
    content.scrollTop = 0;
  };

  tabs.replaceChildren(
    ...party().map((creature) => {
      const tab = element("button", creature.name) as HTMLButtonElement;
      tab.type = "button";
      tab.dataset.creatureId = creature.id;
      tab.addEventListener("click", () => open(creature.id));
      return tab;
    }),
  );
  byId("sheet-close").addEventListener("click", () => dialog.close());
  // A click on the dialog itself, not its contents, is a click on the backdrop.
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key.toLowerCase() !== "c" || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
    if (dialog.open) {
      dialog.close();
      return;
    }
    // Whoever is acting, or the first hero during a monster's turn.
    const active = activeCreature(store.state);
    open(active.team === "heroes" ? active.id : party()[0].id);
  });
  // HP and conditions can change while the sheet is open.
  store.subscribe(() => {
    if (dialog.open) render();
  });

  return open;
}
