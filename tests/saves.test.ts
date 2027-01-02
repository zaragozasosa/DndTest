import { describe, expect, it } from "vitest";
import { chooseAction } from "../src/rules/ai";
import { activeCreature, getCreature, getWinner } from "../src/rules/creatures";
import type { ActiveCondition, GameEvent, GameState } from "../src/rules/types";
import { describePower } from "../src/ui/describe";
import { act, battle, end, patch, use } from "./testBattle";
import { statBlocks } from "./testParty";

const ongoing = (amount = 3): ActiveCondition =>
  ({ type: "ongoing", sourceId: "cultist", until: null, saveEnds: true, ongoing: { amount, damageType: "psychic" } });
const start = battle({ cultist: [8, 3], fighter: [0, 3], rogue: [0, 5] });
const hurting = (state: GameState, id = "fighter") => getCreature(state, id).conditions.filter(({ type }) => type === "ongoing");
const finish = (state: GameState) => act(state, { type: "endTurn", creatureId: activeCreature(state).id });
const saves = (events: GameEvent[]) => events.filter((event) => event.type === "savingThrow");
/** The same battle with dice that make the active creature save, or not. */
const withSave = (state: GameState, saved: boolean): GameState => {
  for (let rng = 1; rng < 200; rng++) if (saves(finish({ ...state, rng }).events)[0]?.saved === saved) return { ...state, rng };
  throw new Error("No such dice");
};

describe("ongoing damage", () => {
  const sick = patch(start, "fighter", { conditions: [ongoing()] });

  it("hurts at the start of the turn, and a save at the end of it ends it", () => {
    const { hp } = getCreature(sick, "fighter");
    const turn = finish(sick);
    expect(turn.events.slice(-2)).toMatchObject([
      { type: "turnStarted", creatureId: "fighter" }, { type: "damaged", creatureId: "fighter", amount: 3, hp: hp - 3, ongoing: true, damageType: "psychic" },
    ]);
    const safe = finish(withSave(turn.state, true));
    expect(saves(safe.events)).toMatchObject([{ creatureId: "fighter", saved: true }]);
    expect(saves(safe.events)[0].roll).toBeGreaterThanOrEqual(10);
    expect(hurting(safe.state)).toEqual([]);
    const sorry = finish(withSave(turn.state, false));
    expect(saves(sorry.events)[0].roll).toBeLessThan(10);
    expect(hurting(sorry.state)).toHaveLength(1);
  });

  it("can drop a hero, who goes straight to death saves", () => {
    // Any dice but a natural 20 on the death save, which would wake them up.
    const weak = patch(sick, "fighter", { hp: 2 });
    const { state, events } = [1, 2, 3, 4, 5].map((rng) => finish({ ...weak, rng })).find((turn) => turn.events.every(({ type }) => type !== "healed"))!;
    expect(events.map(({ type }) => type)).toEqual(["turnStarted", "damaged", "defeated", "savingThrow", "deathSave", "turnStarted"]);
    expect(activeCreature(state).id).toBe("rogue");
  });

  it("ends the battle if it drops the last one standing", () => {
    const { state, events } = finish(patch(patch(sick, "fighter", { hp: 2 }), "rogue", { hp: 0 }));
    expect(getWinner(state)).toBe("monsters");
    expect(events.at(-1)).toEqual({ type: "battleEnded", winner: "monsters" });
  });

  it("doesn't hurt twice when its target delays, and waits for the real end of the turn", () => {
    const turn = end(sick);
    const { hp } = getCreature(turn, "fighter");
    const waiting = act(turn, { type: "delay", creatureId: "fighter", afterId: "rogue" });
    expect(saves(waiting.events)).toEqual([]);
    const later = finish(waiting.state);
    expect(activeCreature(later.state).id).toBe("fighter");
    expect(getCreature(later.state, "fighter").hp).toBe(hp);
    expect(saves(finish(later.state).events)).toHaveLength(1);
  });
});

describe("Whispering Stone", () => {
  const hitWith = (state: GameState) => {
    for (let rng = 1; rng < 200; rng++) {
      const result = act({ ...state, rng }, use("whispering-stone", "fighter", "cultist"));
      if (result.events.some((event) => event.type === "attackRolled" && event.outcome === "hit")) return result;
    }
    throw new Error("Never hits");
  };

  it("leaves ongoing damage behind, which doesn't add up", () => {
    expect(hurting(hitWith(start).state)).toMatchObject([{ saveEnds: true, until: null, ongoing: { amount: 3, damageType: "psychic" } }]);
    expect(hurting(hitWith(patch(start, "fighter", { conditions: [ongoing(5)] })).state)).toMatchObject([{ ongoing: { amount: 5 } }]);
    expect(hurting(hitWith(patch(start, "fighter", { conditions: [ongoing(1)] })).state)).toMatchObject([{ ongoing: { amount: 3 } }]);
  });

  it("is what the slinger starts with, once per battle", () => {
    expect(chooseAction(statBlocks, start)).toMatchObject({ type: "usePower", powerId: "whispering-stone" });
    expect(chooseAction(statBlocks, patch(start, "cultist", { usedPowers: ["whispering-stone"] }))).toMatchObject({ powerId: "sling" });
  });

  it("says what it does", () => {
    const power = statBlocks["cult-slinger"].powers.find(({ id }) => id === "whispering-stone")!;
    expect(describePower(power, "known")).toContain("1d6 psychic damage, ongoing 3 psychic damage (save ends)");
    expect(describePower(power, "seen")).toContain("ongoing damage (save ends)");
  });
});
