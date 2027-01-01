import { HEROIC_EFFORT_BONUS, getCreature, getStatBlock } from "../rules/creatures";
import { knownDefense } from "../rules/knowledge";
import type { Offer } from "../rules/types";
import type { BattleStore } from "../store";
import { DEFENSE_NAMES, describeRange } from "./describe";
import { byId } from "./dom";

interface Question {
  text: string;
  detail: string;
  use: string;
  skip: string;
}

/** Asks the player, over the map, whether to use a power that can change an attack, or to attack from hiding. */
export function setupDecision(store: BattleStore): void {
  const panel = byId("decision");
  byId("decision-use").addEventListener("click", () => store.answer(true));
  byId("decision-skip").addEventListener("click", () => store.answer(false));

  const render = () => {
    const { offer } = store;
    panel.hidden = offer === null;
    if (!offer) return;
    const { text, detail, use, skip } = questionFor(store, offer);
    byId("decision-text").textContent = text;
    byId("decision-detail").textContent = detail;
    byId("decision-use").textContent = use;
    byId("decision-skip").textContent = skip;
  };
  store.subscribe(render);
  render();
}

function questionFor({ state, statBlocks }: BattleStore, offer: Offer): Question {
  if (offer.type === "opportunity") {
    const hider = getCreature(state, offer.creatureId);
    const sneak = getStatBlock(statBlocks, hider.statBlockId).features?.sneakAttack && !hider.sneakAttackUsed;
    return {
      text: `${getCreature(state, offer.targetId).name} lets its guard down next to ${hider.name}, who is hidden.`,
      detail: `An opportunity attack would give ${hider.name} away to everyone.${sneak ? " A hit could use Sneak Attack, which comes back at the start of your turn." : ""}`,
      use: "Attack",
      skip: "Stay hidden",
    };
  }
  const attacker = getCreature(state, offer.type === "secondChance" ? offer.attackerId : offer.creatureId);
  const target = getCreature(state, offer.type === "secondChance" ? offer.creatureId : offer.targetId);
  const powerName = getStatBlock(statBlocks, attacker.statBlockId).powers.find((p) => p.id === offer.powerId)!.name;
  const defense = DEFENSE_NAMES[offer.vs];
  if (offer.type === "secondChance") {
    const { nimbleDodge } = getStatBlock(statBlocks, target.statBlockId).features ?? {};
    const dodge = nimbleDodge ? ` with -${nimbleDodge} (Nimble Dodge)` : "";
    return {
      text: `${attacker.name} ${offer.critical ? "lands a critical hit on" : "hits"} ${target.name} with ${powerName}: ${offer.total} vs ${defense} ${offer.defense}.`,
      detail: `Second Chance makes it roll again${dodge}, once per battle. The new roll counts, even if it's worse for you.`,
      use: "Use Second Chance",
      skip: "Take the hit",
    };
  }
  // Includes what this miss shows, but not whether the bonus would be enough.
  const { min = 0, max } = knownDefense(state, getStatBlock(statBlocks, target.statBlockId), offer.vs);
  const known = describeRange({ min: Math.max(min, offer.total + 1), max });
  return {
    text: `${attacker.name} misses ${target.name} with ${powerName}: ${offer.total} vs ${defense}.`,
    detail: `Heroic Effort would make it ${offer.total + HEROIC_EFFORT_BONUS}, once per battle. As far as you know, ${target.name}'s ${defense} is ${known}.`,
    use: "Use Heroic Effort",
    skip: "Accept the miss",
  };
}
