import { describe, expect, it } from "vitest";
import { statBlocks } from "./testParty";
import { chooseAction } from "../src/rules/ai";
import { legalTargets } from "../src/rules/combat/legal";
import { getCreature, isAlive, markerOf } from "../src/rules/creatures";
import { SHIELD_WALL, knownDefense, knowsPower } from "../src/rules/knowledge";
import type { GameState } from "../src/rules/types";
import { act, attacks, battle, end, firstHits, patch, until, use } from "./testBattle";

const raise = statBlocks["cult-necromancer"].powers.find((power) => power.id === "raise-dead")!;
const raisable = (state: GameState) => legalTargets(statBlocks, state, raise).map((c) => c.id);

describe("raising skeletons", () => {
  const start = battle({ necromancer: [0, 0], bones: [4, 3], guard: [8, 6], fighter: [6, 3] });
  const fallen = patch(start, "bones", { hp: 0 });

  it("stands a fallen skeleton back up where it fell, once per turn", () => {
    const { state, events } = act(fallen, use("raise-dead", "bones", "necromancer"));
    expect(events).toEqual([{ type: "raised", creatureId: "bones", byId: "necromancer", powerId: "raise-dead" }]);
    expect(getCreature(state, "bones")).toMatchObject({ hp: 1, pos: { x: 4, y: 3 } });
    expect(getCreature(state, "necromancer").actions).toEqual({ standard: true, move: true, minor: false });
    expect(raisable(patch(state, "bones", { hp: 0 }))).toEqual([]);
    expect(knowsPower(state, "cult-necromancer", "raise-dead")).toBe(true);
    // Its turn comes next, as if nothing had happened.
    expect(end(state).turnOrder[end(state).turnIndex]).toBe("bones");
  });

  it("can't raise it while someone stands on the bones, or if it's standing or not a skeleton", () => {
    expect(raisable(fallen)).toEqual(["bones"]);
    expect(raisable(start)).toEqual([]);
    expect(raisable(patch(fallen, "fighter", { pos: { x: 4, y: 3 } }))).toEqual([]);
    expect(raisable(patch(start, "guard", { hp: 0 }))).toEqual([]);
  });

  it("is what the necromancer does first", () => {
    expect(chooseAction(statBlocks, fallen)).toMatchObject({ powerId: "raise-dead", targetId: "bones" });
  });
});

describe("skeleton guards", () => {
  it("get +2 AC next to each other, which the party learns by attacking one", () => {
    const start = battle({ fighter: [3, 3], guard: [4, 3], guard2: [4, 4] });
    const defense = (state: GameState) => {
      const [attack] = attacks(act(state, use("longsword", "guard")).events);
      return attack.type === "attackRolled" ? attack.defense : 0;
    };
    const { ac } = statBlocks["skeleton-guard"].defenses;
    expect(defense(start)).toBe(ac + 2);
    expect(defense(patch(start, "guard2", { pos: { x: 6, y: 3 } }))).toBe(ac);
    expect(defense(patch(start, "guard2", { hp: 0 }))).toBe(ac);

    const { state } = until({ ...start, knowledge: {} }, use("longsword", "guard"), firstHits);
    expect(knowsPower(state, "skeleton-guard", SHIELD_WALL)).toBe(true);
    // What you learn is its AC without the wall.
    const [attack] = attacks(until({ ...start, knowledge: {} }, use("longsword", "guard"), firstHits).events);
    expect(knownDefense(state, statBlocks["skeleton-guard"], "ac").max).toBe(attack.type === "attackRolled" ? attack.total - 2 : 0);
  });

  it("mark whoever they hit", () => {
    const start = battle({ guard: [3, 3], fighter: [4, 3] });
    const { state } = until(start, use("rusty-sword", "fighter", "guard"), (r) => firstHits(r) && isAlive(getCreature(r.state, "fighter")));
    expect(markerOf(state, getCreature(state, "fighter"))?.id).toBe("guard");
  });
});

it("grave ground hurts heroes who enter or stay, but not skeletons", () => {
  const start = battle({ necromancer: [0, 0], fighter: [5, 3], bones: [5, 4] });
  const { state } = act(start, use("grave-ground", "fighter", "necromancer", { x: 5, y: 3 }));
  expect(state.zones[0]).toMatchObject({ element: "shadow", team: "monsters", enemiesOnly: true });
  const before = getCreature(state, "fighter").hp;
  const after = end(end(state));
  expect(getCreature(after, "fighter").hp).toBe(before - 3);
  expect(isAlive(getCreature(after, "bones"))).toBe(true);
});
