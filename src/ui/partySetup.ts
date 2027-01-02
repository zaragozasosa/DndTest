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
import { partySummary } from "./partySummary";
import { powerCard, setupPowerCard } from "./powerCard";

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

/** The screen before each battle. It sums up every hero, and its Edit button lets you change them. Calls `start` with the finished heroes. */
export function setupParty(
  options: Record<string, HeroOptions>, battle: Battle, start: (heroes: Record<string, Hero>) => void,
): void {
  const screen = byId("party");
  screen.hidden = false;
  const party = loadParty(options);
  const ids = battle.spawns.filter((spawn) => spawn.team === "heroes").map((spawn) => spawn.statBlockId);
  let shown = ids[0];
  let editing = false;
  const openCard = setupPowerCard();

  const change = (changes: Partial<HeroChoices>) => {
    party[shown] = { ...party[shown], ...changes };
    saveParty(party);
    render();
  };

  const abilitySection = (character: Character, choices: HeroChoices): HTMLElement => {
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
        step(-1),
        element("strong", String(total)),
        step(1),
        element("span", signed(Math.floor((total - 10) / 2)), "modifier"),
        element("span", bonus ? `+${bonus} ${race.name.toLowerCase()}` : "", "detail"),
      );
    });

    const bonusChoice = element("select", "") as HTMLSelectElement;
    bonusChoice.dataset.key = "racial-bonus";
    bonusChoice.append(
      ...race.abilityBonus.choose.map((ability) => new Option(ABILITY_NAMES[ability], ability, false, ability === choices.racialBonus)),
    );
    bonusChoice.addEventListener("change", () => change({ racialBonus: bonusChoice.value as Ability }));
    const label = group("label", "racial", element("span", `${race.name} +2 to`), bonusChoice);

    const left = pointsLeft(choices.scores);
    const title = `Ability scores: ${left} ${left === 1 ? "point" : "points"} left`;
    return group("section", "", element("h3", title), group("ul", "scores", ...rows), label);
  };

  const weaponSection = (option: HeroOptions, choices: HeroChoices): HTMLElement => {
    const cards = option.weapons.map((weapon) => {
      const card = button(`weapon-${weapon.name}`, "", () => change({ weapon: weapon.name }));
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

  const atWillSection = (option: HeroOptions, choices: HeroChoices): HTMLElement => {
    const slots = atWillSlots(option.character.race, choices.heroicEffort);
    const cards = option.atWills.flatMap(({ id, powers }) => {
      const chosen = choices.atWills.includes(id);
      // Without a shield, a power that needs one is left out of the stat block.
      const built = heroFor(option, { ...choices, atWills: [id] }).statBlock.powers
        .filter((power) => powers.some((p) => p.id === power.id));
      const card = button(
        `at-will-${id}`, "",
        () => change({ atWills: chosen ? choices.atWills.filter((other) => other !== id) : [...choices.atWills, id] }),
        !chosen && (choices.atWills.length >= slots || built.length === 0),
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
  const encounterSection = (option: HeroOptions, choices: HeroChoices): HTMLElement[] => {
    if (!option.encounters) return [];
    const cards = option.encounters.map(({ id, powers }) => {
      const built = heroFor(option, { ...choices, encounter: id }).statBlock.powers.filter((power) => powers.some((p) => p.id === power.id));
      const text = (power: Power) => describePower(power).replace("Encounter, ", "");
      const card = button(`encounter-${id}`, "", () => change({ encounter: id }));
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
  const buildSection = ({ character }: HeroOptions, { character: hero, modifiers }: Hero): HTMLElement[] => {
    const { builds } = character.class;
    if (!builds) return [];
    const cards = builds.options.map(({ id, feature }) => {
      const { name, text } = feature(modifiers);
      const card = button(`build-${id}`, "", () => change({ build: id }));
      card.setAttribute("aria-pressed", String(buildOf(hero)?.id === id));
      card.append(element("strong", name), element("span", text));
      return card;
    });
    return [group("section", "", element("h3", builds.title), group("div", "cards", ...cards))];
  };

  const talentSection = ({ character }: HeroOptions, { character: hero }: Hero): HTMLElement[] => {
    const { talents } = character.class;
    if (!talents) return [];
    const cards = talents.options.map(({ id, name, text }) => {
      const card = button(`talent-${id}`, "", () => change({ talent: id }));
      card.setAttribute("aria-pressed", String(talentOf(hero)?.id === id));
      card.append(element("strong", name), element("span", text));
      return card;
    });
    return [group("section", "", element("h3", talents.title), group("div", "cards", ...cards))];
  };

  /** Humans pick between two bonuses. */
  const bonusSection = ({ character: { race } }: HeroOptions, choices: HeroChoices): HTMLElement[] => {
    if (!race.heroicEffort) return [];
    const { name, text } = race.heroicEffort;
    const cards = [
      { heroicEffort: true, title: name, detail: text },
      { heroicEffort: false, title: "Third at-will power", detail: "Choose three at-will powers instead of two." },
    ].map(({ heroicEffort, title, detail }) => {
      const card = button(`heroic-effort-${heroicEffort}`, "", () => change({ heroicEffort }));
      card.setAttribute("aria-pressed", String(choices.heroicEffort === heroicEffort));
      card.append(element("strong", title), element("span", detail));
      return card;
    });
    return [group("section", "", element("h3", `${race.name} bonus`), group("div", "cards", ...cards))];
  };

  const featSection = (option: HeroOptions, character: Character, choices: HeroChoices): HTMLElement => {
    const slots = featSlots(character.race);
    const cards = option.feats.flatMap(({ id, feat: make }) => {
      const feat = make(weaponOf(option, choices));
      const chosen = choices.feats.includes(id);
      const allowed = !feat.allows || feat.allows(character);
      const full = choices.feats.length >= slots;
      const card = button(
        `feat-${id}`, "",
        () => change({ feats: chosen ? choices.feats.filter((other) => other !== id) : [...choices.feats, id] }),
        !chosen && (full || !allowed),
      );
      card.setAttribute("aria-pressed", String(chosen));
      card.append(element("strong", feat.name), element("span", feat.text));
      if (!allowed) card.append(element("span", `Needs ${feat.prerequisite}`, "problem"));
      return [card];
    });
    const title = `Feats: ${choices.feats.length} of ${slots}`;
    return group("section", "", element("h3", title), group("div", "cards", ...cards));
  };

  const skillSection = (option: HeroOptions, choices: HeroChoices): HTMLElement => {
    const { character, statBlock, skillParts } = heroFor(option, choices);
    const { trainedSkills } = choices;
    const trained = trainedSkillsOf(character);
    const cards = SKILLS.map((skill) => {
      const chosen = trainedSkills.includes(skill);
      const card = button(
        `skill-${skill}`, "",
        () => change({ trainedSkills: chosen ? trainedSkills.filter((other) => other !== skill) : [...trainedSkills, skill] }),
        !chosen && !canTrain(character, trainedSkills, skill),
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
    return group(
      "div", "",
      group("section", "", element("h3", "Result"), table),
      equipment(hero),
      skills,
      features(`${character.class.name} features`, classFeatures),
      features(`${character.race.name} traits`, traits),
      ...(character.background ? [features("Background", [character.background])] : []),
    );
  };

  const render = () => {
    const focused = (document.activeElement as HTMLElement | null)?.dataset.key;
    const content = screen.querySelector("#party-content");
    const scroll = content?.scrollTop ?? 0;
    const option = options[shown];
    const choices = party[shown];
    const character = applyChoices(option, choices);

    const tabs = ids.map((id) => {
      const tab = button(`tab-${id}`, options[id].character.name, () => {
        shown = id;
        render();
      });
      tab.setAttribute("aria-pressed", String(id === shown));
      return tab;
    });

    const edit = button("edit", editing ? "Done" : "Edit", () => {
      editing = !editing;
      render();
      // Each view starts from its top. On phones, it's the page that scrolls.
      byId("party-content").scrollTop = 0;
      scrollTo(0, 0);
    });
    const reset = button("reset", "Reset to default", () => change(defaultChoices(option)));
    const chooser = () => group(
      "div", "",
      group("div", "status", reset, edit),
      abilitySection(character, choices),
      ...buildSection(option, heroFor(option, choices)),
      ...talentSection(option, heroFor(option, choices)),
      weaponSection(option, choices),
      ...bonusSection(option, choices),
      atWillSection(option, choices),
      ...encounterSection(option, choices),
      featSection(option, character, choices),
    );
    const hero = heroFor(option, choices);
    const body = editing
      ? group("div", "", chooser(), preview(hero, skillSection(option, choices)))
      : partySummary(hero, edit, (power) => openCard(powerCard(power, hero.attackParts[power.id])));
    body.id = "party-content";

    const problems = ids.flatMap((id) =>
      problemsWith(options[id], party[id]).map((problem) => `${options[id].character.name}: ${problem}.`),
    );
    const begin = button("start", "Start battle", startBattle, problems.length > 0);
    begin.classList.add("primary");

    screen.replaceChildren(
      group(
        "header", "",
        button("tutorial", "Back to tutorial", openTutorial),
        element("h1", "Your party"),
        element("p", battle.name, "detail"),
        group("div", "tabs", ...tabs),
        begin,
      ),
      body,
      // Why the battle can't start yet. It's at the bottom so the choices don't move when it appears.
      ...(problems.length > 0 ? [group("footer", "", element("p", problems.join(" "), "problem"))] : []),
    );
    body.scrollTop = scroll;
    if (focused) screen.querySelector<HTMLElement>(`[data-key="${focused}"]`)?.focus();
  };

  const startBattle = () => {
    saveParty(party);
    screen.hidden = true;
    document.body.classList.remove("choosing");
    start(Object.fromEntries(ids.map((id) => [id, buildHero(applyChoices(options[id], party[id]))])));
  };

  render();
}

/** The hero these choices make, without any feat that isn't allowed. */
function heroFor(option: HeroOptions, choices: HeroChoices): Hero {
  const character = applyChoices(option, choices);
  return buildHero({ ...character, feats: character.feats?.filter((feat) => !feat.allows || feat.allows(character)) });
}
