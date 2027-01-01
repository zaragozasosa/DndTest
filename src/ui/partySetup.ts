import { ABILITY_NAMES, SKILLS, SKILL_NAMES, buildHero, buildOf, talentOf, trainedSkillsOf } from "../rules/character/buildHero";
import {
  applyChoices, atWillSlots, canChange, canTrain, defaultChoices, featSlots, pointsLeft, isProficient, problemsWith, racialBonusTo, skillSlots, weaponOf,
  type HeroChoices, type HeroOptions,
} from "../rules/character/choices";
import type { Ability, Character, Hero } from "../rules/character/types";
import type { Battle, Power } from "../rules/types";
import { openTutorial } from "./navigation";
import { equipment, explain, features, group } from "./characterSheet";
import { describePower, signed, weaponExtras } from "./describe";
import { byId, element } from "./dom";
import { loadParty, saveParty } from "./partySave";

const ABILITIES = Object.keys(ABILITY_NAMES) as Ability[];

/** A button that keeps keyboard focus when the screen is drawn again. `key` must be unique. */
function button(key: string, text: string, onClick: () => void, disabled = false): HTMLButtonElement {
  const node = element("button", text) as HTMLButtonElement;
  node.type = "button";
  node.dataset.key = key;
  node.disabled = disabled;
  node.addEventListener("click", onClick);
  return node;
}

/**
 * The screen before each battle. Heroes who haven't finished a battle yet can be changed, and
 * the rest are shown as they are. Calls `start` with the finished heroes.
 */
export function setupParty(
  options: Record<string, HeroOptions>, battle: Battle, start: (heroes: Record<string, Hero>) => void,
): void {
  const screen = byId("party");
  screen.hidden = false;
  const party = loadParty(options);
  const ids = battle.spawns.filter((spawn) => spawn.team === "heroes").map((spawn) => spawn.statBlockId);
  const isLocked = (id: string) => party.locked.includes(id);
  // Open on the first hero there is something to choose for.
  let shown = ids.find((id) => !isLocked(id)) ?? ids[0];

  const change = (changes: Partial<HeroChoices>) => {
    party.choices[shown] = { ...party.choices[shown], ...changes };
    saveParty(party);
    render();
  };

  const abilitySection = (character: Character, choices: HeroChoices, locked: boolean): HTMLElement => {
    const { race } = character;
    const rows = ABILITIES.map((ability) => {
      const name = ABILITY_NAMES[ability];
      const step = (by: 1 | -1) => {
        const node = button(
          `${ability}${by}`, by > 0 ? "+" : "\u2212",
          () => change({ scores: { ...choices.scores, [ability]: choices.scores[ability] + by } }),
          !canChange(choices.scores, ability, by),
        );
        node.setAttribute("aria-label", `${by > 0 ? "Raise" : "Lower"} ${name}`);
        return node;
      };
      const bonus = racialBonusTo(race, choices.racialBonus, ability);
      const total = character.abilities[ability];
      return group(
        "li", "",
        element("span", name),
        ...(locked ? [] : [step(-1)]),
        element("strong", String(total)),
        ...(locked ? [] : [step(1)]),
        element("span", signed(Math.floor((total - 10) / 2)), "modifier"),
        element("span", bonus ? `+${bonus} ${race.name.toLowerCase()}` : "", "detail"),
      );
    });

    const bonusChoice = element("select", "") as HTMLSelectElement;
    bonusChoice.dataset.key = "racial-bonus";
    bonusChoice.disabled = locked;
    bonusChoice.append(
      ...race.abilityBonus.choose.map((ability) => new Option(ABILITY_NAMES[ability], ability, false, ability === choices.racialBonus)),
    );
    bonusChoice.addEventListener("change", () => change({ racialBonus: bonusChoice.value as Ability }));
    const label = group("label", "racial", element("span", `${race.name} +2 to`), bonusChoice);

    const left = pointsLeft(choices.scores);
    const title = locked ? "Ability scores" : `Ability scores: ${left} ${left === 1 ? "point" : "points"} left`;
    return group("section", "", element("h3", title), group("ul", "scores", ...rows), label);
  };

  const weaponSection = (option: HeroOptions, choices: HeroChoices, locked: boolean): HTMLElement => {
    const cards = option.weapons.map((weapon) => {
      const card = button(`weapon-${weapon.name}`, "", () => change({ weapon: weapon.name }), locked);
      card.setAttribute("aria-pressed", String(weapon.name === weaponOf(option, choices).name));
      const hero = heroFor(option, { ...choices, weapon: weapon.name });
      const basic = hero.statBlock.powers.find((power) => power.basic)!;
      const [damage] = basic.hit;
      const numbers = damage.type === "damage" ? `${signed(basic.attack!.bonus)} to hit, ${damage.dice}${signed(damage.bonus)}` : "";
      card.append(element("strong", weapon.name), element("span", numbers));
      if (weapon.twoHanded && option.character.shield) {
        const lost = option.character.powers.filter((power) => power.needsShield).map((power) => power.name);
        card.append(element("span", `Two-handed: no ${["shield", ...lost].join(", no ")}`, "detail"));
      }
      if (weapon.reach) card.append(element("span", `Reaches ${weapon.reach} squares away`, "detail"));
      if (weapon.brutal || weapon.highCrit) card.append(element("span", weaponExtras(weapon).replace(/^./, (first) => first.toUpperCase()), "detail"));
      if (!isProficient(weapon, hero.character)) card.append(element("span", `Needs the ${weapon.needsFeat} feat`, "problem"));
      return card;
    });
    return group("section", "", element("h3", "Weapon"), group("div", "cards", ...cards));
  };

  const atWillSection = (option: HeroOptions, choices: HeroChoices, locked: boolean): HTMLElement => {
    const slots = atWillSlots(option.character.race, choices.heroicEffort);
    const cards = option.atWills.flatMap(({ id, powers }) => {
      const chosen = choices.atWills.includes(id);
      if (locked && !chosen) return [];
      // Without a shield, a power that needs one is left out of the stat block.
      const built = heroFor(option, { ...choices, atWills: [id] }).statBlock.powers
        .filter((power) => powers.some((p) => p.id === power.id));
      const card = button(
        `at-will-${id}`, "",
        () => change({ atWills: chosen ? choices.atWills.filter((other) => other !== id) : [...choices.atWills, id] }),
        locked || (!chosen && (choices.atWills.length >= slots || built.length === 0)),
      );
      card.setAttribute("aria-pressed", String(chosen));
      card.append(element("strong", powers[0].name));
      const text = (power: Power) => describePower(power).replace("At-will, ", "");
      card.append(...built.map((power, i) => element("span", i === 0 ? text(power) : `${power.name}: ${text(power)}`, i === 0 ? "" : "detail")));
      if (built.length === 0) card.append(element("span", "Needs a shield", "problem"));
      return [card];
    });
    const title = `At-will powers: ${choices.atWills.length} of ${slots}`;
    return group("section", "", element("h3", title), group("div", "cards", ...cards));
  };

  /** For heroes who have more than one encounter power to pick from. */
  const encounterSection = (option: HeroOptions, choices: HeroChoices, locked: boolean): HTMLElement[] => {
    if (!option.encounters) return [];
    const cards = option.encounters.map(({ id, powers }) => {
      const built = heroFor(option, { ...choices, encounter: id }).statBlock.powers.filter((power) => powers.some((p) => p.id === power.id));
      const text = (power: Power) => describePower(power).replace("Encounter, ", "");
      const card = button(`encounter-${id}`, "", () => change({ encounter: id }), locked);
      card.setAttribute("aria-pressed", String(choices.encounter === id));
      card.append(
        element("strong", powers[0].name),
        ...built.map((power, i) => element("span", i === 0 ? text(power) : `${power.name}: ${text(power)}`, i === 0 ? "" : "detail")),
      );
      if (powers[0].invigorating && !built[0].invigorating) {
        card.append(element("span", "Invigorating: train Endurance to get temporary HP when you hit", "detail"));
      }
      return card;
    });
    return [group("section", "", element("h3", "Encounter power"), group("div", "cards", ...cards))];
  };

  /** Clerics pick a lore, and rogues their tactics. */
  const buildSection = ({ character }: HeroOptions, { character: hero, modifiers }: Hero, locked: boolean): HTMLElement[] => {
    const { builds } = character.class;
    if (!builds) return [];
    const cards = builds.options.map(({ id, feature }) => {
      const { name, text } = feature(modifiers);
      const card = button(`build-${id}`, "", () => change({ build: id }), locked);
      card.setAttribute("aria-pressed", String(buildOf(hero)?.id === id));
      card.append(element("strong", name), element("span", text));
      return card;
    });
    return [group("section", "", element("h3", builds.title), group("div", "cards", ...cards))];
  };

  const talentSection = ({ character }: HeroOptions, { character: hero }: Hero, locked: boolean): HTMLElement[] => {
    const { talents } = character.class;
    if (!talents) return [];
    const cards = talents.options.map(({ id, name, text }) => {
      const card = button(`talent-${id}`, "", () => change({ talent: id }), locked);
      card.setAttribute("aria-pressed", String(talentOf(hero)?.id === id));
      card.append(element("strong", name), element("span", text));
      return card;
    });
    return [group("section", "", element("h3", talents.title), group("div", "cards", ...cards))];
  };

  /** Humans pick between two bonuses. */
  const bonusSection = ({ character: { race } }: HeroOptions, choices: HeroChoices, locked: boolean): HTMLElement[] => {
    if (!race.heroicEffort) return [];
    const { name, text } = race.heroicEffort;
    const cards = [
      { heroicEffort: true, title: name, detail: text },
      { heroicEffort: false, title: "Third at-will power", detail: "Choose three at-will powers instead of two." },
    ].map(({ heroicEffort, title, detail }) => {
      const card = button(`heroic-effort-${heroicEffort}`, "", () => change({ heroicEffort }), locked);
      card.setAttribute("aria-pressed", String(choices.heroicEffort === heroicEffort));
      card.append(element("strong", title), element("span", detail));
      return card;
    });
    return [group("section", "", element("h3", `${race.name} bonus`), group("div", "cards", ...cards))];
  };

  const featSection = (option: HeroOptions, character: Character, choices: HeroChoices, locked: boolean): HTMLElement => {
    const slots = featSlots(character.race);
    const cards = option.feats.flatMap(({ id, feat: make }) => {
      const feat = make(weaponOf(option, choices));
      const chosen = choices.feats.includes(id);
      if (locked && !chosen) return [];
      const allowed = !feat.allows || feat.allows(character);
      const full = choices.feats.length >= slots;
      const card = button(
        `feat-${id}`, "",
        () => change({ feats: chosen ? choices.feats.filter((other) => other !== id) : [...choices.feats, id] }),
        locked || (!chosen && (full || !allowed)),
      );
      card.setAttribute("aria-pressed", String(chosen));
      card.append(element("strong", feat.name), element("span", feat.text));
      if (!allowed) card.append(element("span", `Needs ${feat.prerequisite}`, "problem"));
      return [card];
    });
    const title = `Feats: ${choices.feats.length} of ${slots}`;
    return group("section", "", element("h3", title), group("div", "cards", ...cards));
  };

  const skillSection = (option: HeroOptions, choices: HeroChoices, locked: boolean): HTMLElement => {
    const { character, statBlock, skillParts } = heroFor(option, choices);
    const { trainedSkills } = choices;
    const trained = trainedSkillsOf(character);
    const cards = SKILLS.map((skill) => {
      const chosen = trainedSkills.includes(skill);
      const card = button(
        `skill-${skill}`, "",
        () => change({ trainedSkills: chosen ? trainedSkills.filter((other) => other !== skill) : [...trainedSkills, skill] }),
        locked || (!chosen && !canTrain(character, trainedSkills, skill)),
      );
      card.setAttribute("aria-pressed", String(trained.includes(skill)));
      card.title = explain(skillParts[skill]);
      card.append(element("span", SKILL_NAMES[skill]), element("strong", signed(statBlock.skills![skill])));
      return card;
    });
    const always = character.class.skills.trained.map((skill) => SKILL_NAMES[skill]).join(" and ");
    return group(
      "section", "",
      element("h3", `Trained skills: ${trainedSkills.length} of ${skillSlots(character)}`),
      ...(always ? [element("p", `Every ${character.class.name.toLowerCase()} is also trained in ${always}.`, "detail")] : []),
      group("div", "cards skills", ...cards),
    );
  };

  /** The right side: what the choices add up to. The skills are here to balance the two columns. */
  const preview = (hero: Hero, skills: HTMLElement): HTMLElement => {
    const { character, statBlock, parts, features: classFeatures, traits } = hero;
    const row = (name: string, value: string, detail: string) =>
      group("tr", "", element("th", name), element("td", value), element("td", detail));
    const { ac, fortitude, reflex, will } = statBlock.defenses;
    const table = group(
      "table", "",
      row("Hit points", String(statBlock.maxHp), explain(parts.maxHp)),
      row("AC", String(ac), explain(parts.ac)),
      row("Fortitude", String(fortitude), explain(parts.fortitude)),
      row("Reflex", String(reflex), explain(parts.reflex)),
      row("Will", String(will), explain(parts.will)),
      row("Speed", String(statBlock.speed), explain(parts.speed)),
      row("Initiative", signed(statBlock.initiativeMod), explain(parts.initiative)),
    );
    const powers = statBlock.powers.map((power) =>
      group("li", power.usage ?? "at-will", element("strong", power.name), element("p", describePower(power))),
    );
    return group(
      "div", "",
      group("section", "", element("h3", "Result"), table),
      equipment(hero),
      skills,
      features(`${character.class.name} features`, classFeatures),
      features(`${character.race.name} traits`, traits),
      group("section", "", element("h3", "Powers"), group("ul", "entries powers", ...powers)),
    );
  };

  const render = () => {
    const focused = (document.activeElement as HTMLElement | null)?.dataset.key;
    const content = screen.querySelector("#party-content");
    const scroll = content?.scrollTop ?? 0;
    const option = options[shown];
    const choices = party.choices[shown];
    const locked = isLocked(shown);
    const character = applyChoices(option, choices);

    const tabs = ids.map((id) => {
      const tab = button(`tab-${id}`, options[id].character.name, () => {
        shown = id;
        render();
      });
      tab.setAttribute("aria-pressed", String(id === shown));
      return tab;
    });

    const status = locked
      ? `${character.name} has finished a battle, so these choices are final until you restart the game.`
      : `${character.name} can be changed until they finish a battle.`;
    const reset = button("reset", "Reset to default", () => change(defaultChoices(option)));
    const chooser = group(
      "div", "",
      group("div", "status", element("p", status, "detail"), ...(locked ? [] : [reset])),
      abilitySection(character, choices, locked),
      ...buildSection(option, heroFor(option, choices), locked),
      ...talentSection(option, heroFor(option, choices), locked),
      weaponSection(option, choices, locked),
      ...bonusSection(option, choices, locked),
      atWillSection(option, choices, locked),
      ...encounterSection(option, choices, locked),
      featSection(option, character, choices, locked),
    );
    const body = group("div", "", chooser, preview(heroFor(option, choices), skillSection(option, choices, locked)));
    body.id = "party-content";

    const problems = ids.flatMap((id) =>
      problemsWith(options[id], party.choices[id]).map((problem) => `${options[id].character.name}: ${problem}.`),
    );
    const begin = button("start", "Start battle", startBattle, problems.length > 0);
    begin.classList.add("primary");
    const unlock = button("unlock", "Rebuild party", () => {
      party.locked = [];
      saveParty(party);
      render();
    });
    unlock.title = "Lets you change every hero again";

    screen.replaceChildren(
      group(
        "header", "",
        button("tutorial", "Back to tutorial", openTutorial),
        element("h1", "Your party"),
        element("p", battle.name, "detail"),
        group("div", "tabs", ...tabs),
      ),
      body,
      group("footer", "", element("p", problems.join(" "), "problem"), ...(party.locked.length > 0 ? [unlock] : []), begin),
    );
    body.scrollTop = scroll;
    if (focused) screen.querySelector<HTMLElement>(`[data-key="${focused}"]`)?.focus();
  };

  const startBattle = () => {
    saveParty(party);
    screen.hidden = true;
    document.body.classList.remove("choosing");
    start(Object.fromEntries(ids.map((id) => [id, buildHero(applyChoices(options[id], party.choices[id]))])));
  };

  render();
}

/** The hero these choices make, without any feat that isn't allowed. */
function heroFor(option: HeroOptions, choices: HeroChoices): Hero {
  const character = applyChoices(option, choices);
  return buildHero({ ...character, feats: character.feats?.filter((feat) => !feat.allows || feat.allows(character)) });
}
