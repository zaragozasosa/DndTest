import {
  activeCreature, canSpendActionPoint, getCreature, getStatBlock, getWinner, hasCondition, isAlive, isArea, isAttack, isBloodied, isDying, isReady, mainWeapon,
  otherWeapons, provokesWhenUsed, usesLeft,
} from "../rules/creatures";
import { delayOptions } from "../rules/combat/delay";
import { hideOption, hideProblem, type HideProblem } from "../rules/combat/hiding";
import { canStandUp, legalMoves, legalNewMoves, legalShifts, legalTargets, movementInProgress, opportunityAttackers } from "../rules/combat/legal";
import { wield } from "../rules/combat/step";
import type { Hero } from "../rules/character/types";
import type { Creature, LastMove, Power, Usage } from "../rules/types";
import type { BattleStore, Selection } from "../store";
import { actionIcon, iconFor, type ActionIcon } from "./actionIcons";
import { shortPower, situation } from "./attackText";
import { group } from "./characterSheet";
import { DEFENSE_NAMES, WINNER_TEXT, conditionName, describeHp, describePower, signed } from "./describe";
import { byId, element, isPhone, onLayoutChange } from "./dom";
import { onHold, powerCard, setupPowerCard, type Card } from "./powerCard";

const partition = <T>(list: T[], test: (item: T) => boolean): [T[], T[]] => [list.filter(test), list.filter((item) => !test(item))];

const HIDE_READY = '[data-power-id="hide"][aria-disabled="false"]';
const SHORT_ACTIONS = { standard: "Std", move: "Move", minor: "Min" };

/** Why the Hide button is greyed out: a few words for the button, and the whole story for when it's held. */
function explainHideProblem(problem: HideProblem, cunningSneak: boolean): { label: string; text: string } {
  switch (problem.reason) {
    case "hidden":
      return { label: "Already hidden", text: "You are already hidden. Attacking, moving more than 2 squares or stepping into clear view gives you away." };
    case "notMoved":
      return { label: "Move first", text: "You can only hide right after a move, before doing anything else. The squares with a crossed-out eye are good places to end it." };
    case "tooClose":
      return {
        label: "Too close",
        text: `You ended ${problem.distance} ${problem.distance === 1 ? "square" : "squares"} from where you started, in a straight line. Cunning Sneak needs at least ${problem.needed}. Move farther, or undo the move.`,
      };
    case "noCover":
      return {
        label: "No cover",
        text: cunningSneak
          ? "Nothing here blocks your enemies' view. End your move in a thicket, or where a wall is partly in the way, at least 3 squares from where you started."
          : "Your enemies can see you too well here. You need a wall that covers you almost completely. A thicket isn't enough without Cunning Sneak.",
      };
  }
}

/** Connects the HTML sidebar to the battle. */
export function setupSidebar(store: BattleStore, heroes: Record<string, Hero>, openSheet: (creatureId: string) => void): void {
  const openCard = setupPowerCard();
  /** What holding or right-clicking each button shows. */
  const cards = new Map<string, () => Card>();
  const endTurn = byId("end-turn") as HTMLButtonElement;
  const powers = byId("powers");

  const renderActions = () => {
    const { actions, extraStandard, surging, statBlockId } = activeCreature(store.state);
    const left = store.controller === "player" ? movementInProgress(store.statBlocks, store.state) : 0;
    const surge = getStatBlock(store.statBlocks, statBlockId).features?.actionSurge;
    const phone = isPhone();
    // The standard action from an action point comes after the normal one.
    const point = surge ? `Standard (+${surge} to hit)` : "Standard";
    const fromPoint = element("li", phone ? "+Std" : point, "available");
    fromPoint.setAttribute("aria-label", point);
    byId("actions").replaceChildren(
      ...(["standard", "move", "minor"] as const).flatMap((kind) => {
        const label = kind[0].toUpperCase() + kind.slice(1);
        if (kind === "move" && left > 0) return [element("li", phone ? `Move ${left}` : `${label} (${left} left)`, "available")];
        const available = actions[kind] && !(kind === "standard" && surging);
        const text = available ? label : `${label} (used)`;
        const item = element("li", phone ? SHORT_ACTIONS[kind] : text, available ? "available" : "used");
        item.setAttribute("aria-label", text);
        return kind === "standard" && (extraStandard || surging) ? [item, fromPoint] : [item];
      }),
      ...actionPointButton().map((button) => group("li", "point", button)),
    );
  };

  /** Takes two clicks, since there is only one per battle and it can't be taken back. */
  const actionPointButton = (): HTMLElement[] => {
    const creature = activeCreature(store.state);
    if (store.controller !== "player" || !canSpendActionPoint(store.state, creature)) return [];
    const surge = getStatBlock(store.statBlocks, creature.statBlockId).features?.actionSurge;
    const button = element("button", "+ Action point") as HTMLButtonElement;
    button.type = "button";
    button.className = "action-point";
    button.title = `One per battle for the whole party. Get another standard action this turn.${surge ? ` +${surge} to hit with it (Action Surge).` : ""}`;
    let confirming = false;
    const ask = (asking: boolean) => {
      confirming = asking;
      button.textContent = asking ? "Spend it?" : "+ Action point";
      button.classList.toggle("confirming", asking);
    };
    button.addEventListener("click", () => {
      if (confirming) store.dispatch({ type: "spendActionPoint", creatureId: creature.id });
      else ask(true);
    });
    button.addEventListener("blur", () => ask(false));
    return [button];
  };

  const hpText = (creature: Creature): string => describeHp(store.statBlocks, creature);

  const renderHp = () => {
    const creature = activeCreature(store.state);
    const hp = byId("active-hp");
    hp.hidden = getWinner(store.state) !== null;
    hp.textContent = `${creature.team === "heroes" && !isPhone() ? "HP: " : ""}${hpText(creature)}`;
    hp.classList.toggle("bloodied", isBloodied(store.statBlocks, creature));
  };

  const renderEquipment = () => {
    const { wielding, statBlockId } = activeCreature(store.state);
    const { shield } = getStatBlock(store.statBlocks, statBlockId);
    byId("equipment").textContent = `Equipped: ${[wielding, shield?.toLowerCase()].filter(Boolean).join(" and ")}`;
  };

  const renderPool = () => {
    byId("party-pool").textContent = `Party's daily power: ${store.state.pools.heroes.dailies > 0 ? "ready" : "used"}`;
  };

  const choiceButton = (options: {
    id: string;
    name: string;
    icon?: ActionIcon;
    detail: string;
    /** For phones, where there is less room. The name alone, if left out. */
    short?: { name?: string; detail?: string };
    tooltip: string;
    /** Everything about it. Leave it out to show the tooltip. */
    card?: () => Card;
    usable: boolean;
    usage: "at-will" | Usage | "";
    selected: boolean;
    onClick: () => void;
  }) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = options.usage;
    button.dataset.powerId = options.id;
    button.title = options.tooltip;
    // Not "disabled", because then it couldn't be held or right-clicked.
    button.setAttribute("aria-disabled", String(!options.usable));
    button.setAttribute("aria-pressed", String(options.selected));
    const { name, detail } = isPhone() ? { name: options.name, detail: "", ...options.short } : options;
    const side = group("span", "side", ...(options.icon ? [actionIcon(options.icon)] : []), ...(detail ? [element("span", detail)] : []));
    button.append(element("strong", name), side);
    const card = options.card ?? (() => ({
      name: options.name, usage: options.usage, summary: options.detail, rows: [["What it does", options.tooltip]], conditions: [],
    }));
    cards.set(options.id, card);
    button.addEventListener("click", () => (options.usable ? options.onClick() : openCard(card())));
    return button;
  };

  /** Select something to aim on the map, or cancel if it is already selected. */
  const toggle = (selection: Selection) => () => store.select(store.selection === selection ? null : selection);

  const powerDetail = (power: Power, usable: boolean): string => {
    const { state, statBlocks } = store;
    const creature = activeCreature(state);
    if (!usable) return "No target";
    if (provokesWhenUsed(power) && !power.moveFirst) {
      const threats = opportunityAttackers(statBlocks, state, creature, creature.pos);
      if (threats.length === 1) return `Provokes ${threats[0].name}`;
      if (threats.length > 1) return `Provokes ${threats.length} enemies`;
    }
    if (power.uses) return `${usesLeft(state, creature, power)} left`;
    return power.attack ? `+${power.attack.bonus} vs ${DEFENSE_NAMES[power.attack.vs]}` : "";
  };

  const shortDetail = (power: Power, usable: boolean): string => {
    const detail = powerDetail(power, usable);
    if (!usable) return "";
    if (detail.startsWith("Provokes")) return "Provokes";
    return power.attack && !power.uses ? signed(power.attack.bonus) : detail;
  };

  const cardFor = (power: Power, usable: boolean): Card => {
    const { statBlockId } = activeCreature(store.state);
    const detail = powerDetail(power, usable);
    const nobody = power.charge ? "Nobody you can charge from here. You need a clear way to an enemy, and room to move at least 2 squares." : "Nobody to target from where you are.";
    const now = usable ? `${detail.startsWith("Provokes") ? `${detail}.` : ""}${bonusHint(power)}` : nobody;
    return powerCard(power, heroes[statBlockId]?.attackParts[power.id], now.trim());
  };

  const powerButton = (power: Power) => {
    const creatureId = activeCreature(store.state).id;
    const usable = store.controller === "player" && legalTargets(store.statBlocks, store.state, power).length > 0;
    return choiceButton({
      id: power.id,
      name: power.name,
      icon: iconFor(power),
      detail: powerDetail(power, usable),
      short: { detail: shortDetail(power, usable) },
      tooltip: describePower(power),
      card: () => cardFor(power, usable),
      usable,
      usage: power.usage ?? "at-will",
      selected: store.selection === power,
      // Powers used on yourself have nothing to aim.
      onClick:
        power.target.type === "self"
          ? () => store.dispatch({ type: "usePower", creatureId, powerId: power.id, targetId: creatureId })
          : toggle(power),
    });
  };

  const shiftButton = () => {
    if (legalShifts(store.state).length === 0) return [];
    return [choiceButton({
      id: "shift",
      name: "Shift",
      icon: "move",
      detail: activeCreature(store.state).actions.move ? "1 square, safely" : "Uses your standard",
      tooltip: "Move 1 square without provoking opportunity attacks.",
      usable: true,
      usage: "",
      selected: store.selection === "shift",
      onClick: toggle("shift"),
    })];
  };

  const delayButton = () => {
    if (delayOptions(store.state).length === 0) return [];
    return [choiceButton({
      id: "delay",
      name: "Delay",
      icon: "delay",
      detail: "Act later this round",
      short: {},
      tooltip: "Before doing anything else, choose someone who acts later this round. You take your turn right after them, now and for the rest of the fight. Effects that help you and would end with your turn end now. The ones that hurt you stay until you have acted.",
      usable: true,
      usage: "",
      selected: store.selection === "delay",
      onClick: toggle("delay"),
    })];
  };

  const standButton = () => {
    const creature = activeCreature(store.state);
    if (!canStandUp(creature)) return [];
    return [choiceButton({
      id: "stand-up",
      name: "Stand up",
      icon: "move",
      detail: creature.actions.move ? "Uses your move" : "Uses your standard",
      tooltip: "Stop being prone, so you can move again and attack without the -2. It doesn't provoke opportunity attacks.",
      usable: true,
      usage: "",
      selected: false,
      onClick: () => store.dispatch({ type: "standUp", creatureId: creature.id }),
    })];
  };

  /** A second move has to be asked for, so nobody spends their standard action by accident. */
  const extraMoveButton = () => {
    if (!canMoveAgain()) return [];
    return [choiceButton({
      id: "extra-move",
      name: "Extra move",
      icon: "move",
      detail: "Uses your standard",
      tooltip: "Use your standard action to move up to your speed again. You lose any squares left in your first move.",
      usable: true,
      usage: "",
      selected: store.selection === "extraMove",
      onClick: toggle("extraMove"),
    })];
  };
  const canMoveAgain = (): boolean =>
    store.controller === "player" && !activeCreature(store.state).actions.move &&
    legalNewMoves(store.statBlocks, store.state).length > 0;

  /** Shows up after a move, greyed out if it's too late. */
  const undoButton = () => {
    if (!store.canUndoMove && !activeCreature(store.state).lastMove) return [];
    return [choiceButton({
      id: "undo-move",
      name: "Undo move",
      detail: store.canUndoMove ? "Back to where you were" : "Something happened",
      tooltip: "Take back your last move. Only if nothing reacted to it, such as an opportunity attack, and you haven't done anything else since.",
      usable: store.canUndoMove,
      usage: "",
      selected: false,
      onClick: () => store.undoMove(),
    })];
  };

  /** Greyed out until it is legal, with the reason. */
  const hideButton = () => {
    const creature = activeCreature(store.state);
    const { features } = getStatBlock(store.statBlocks, creature.statBlockId);
    if (!features?.canHide) return [];
    const { enemies, bonus } = hideOption(store.statBlocks, store.state);
    const problem = hideProblem(store.statBlocks, store.state);
    const whyNot = problem && explainHideProblem(problem, features.cunningSneak === true);
    const detail = whyNot?.label ?? `${signed(bonus)}, from ${enemies.length} ${enemies.length === 1 ? "enemy" : "enemies"}`;
    const who = whyNot ? "" : ` You can hide from ${enemies.map(({ name }) => name).join(", ")}.`;
    const tooltip = `Free action. A Stealth check right after moving.${who} You lose any squares left in your move.`;
    return [choiceButton({
      id: "hide",
      name: "Hide",
      icon: "hide",
      detail,
      short: { detail: whyNot?.label ?? `${signed(bonus)}, from ${enemies.length}` },
      tooltip: whyNot ? `${whyNot.text}\n\n${tooltip}` : tooltip,
      card: () => ({
        name: "Hide", usage: "", summary: detail, conditions: [],
        rows: [...(whyNot ? [["Why not now", whyNot.text] as [string, string]] : []), ["What it does", tooltip]],
      }),
      usable: !whyNot,
      usage: "",
      selected: false,
      onClick: () => store.dispatch({ type: "hide", creatureId: creature.id }),
    })];
  };

  /** One for each weapon the creature carries but isn't holding. */
  const switchButtons = () => {
    const creature = activeCreature(store.state);
    if (!creature.actions.minor) return [];
    const statBlock = getStatBlock(store.statBlocks, creature.statBlockId);
    const main = mainWeapon(statBlock);
    return otherWeapons(store.statBlocks, creature).map((weapon) => {
      const warning = weapon === main ? "" : " While it is out, you can't make opportunity attacks or help flank.";
      const unlocked = statBlock.powers.filter((power) => power.weapon === weapon).map(({ name }) => name).join(", ");
      return choiceButton({
        id: `switch-${weapon}`,
        name: "Switch weapon",
        icon: "swap",
        detail: `To ${weapon.toLowerCase()}`,
        short: { name: `Switch to ${weapon.toLowerCase()}` },
        tooltip: `Minor action. Put away the ${creature.wielding?.toLowerCase()} and take out the ${weapon.toLowerCase()}, for ${unlocked}.${warning}`,
        usable: true,
        usage: "",
        selected: false,
        onClick: () => store.dispatch({ type: "switchWeapon", creatureId: creature.id, weapon }),
      });
    });
  };
  /** A weapon that would give the player something to attack right now. */
  const usefulWeapon = (): string | undefined => {
    const { state, statBlocks } = store;
    const creature = activeCreature(state);
    if (!creature.actions.minor || hasCondition(creature, "dazed")) return undefined;
    return otherWeapons(statBlocks, creature).find((weapon) => {
      const switched = wield(state, creature.id, weapon);
      return store.powers.some((power) => isAttack(power) && legalTargets(statBlocks, switched, power).length > 0);
    });
  };

  /**
   * Only what the hero can do right now. Attacks that just lack a target stay, greyed
   * out, so the player can see what to move towards.
   */
  const choices = () => {
    if (store.controller !== "player") return [];
    const creature = activeCreature(store.state);
    const ready = store.powers.filter((power) => isReady(store.state, creature, power));
    const hide = hideButton();
    // It only works right now, so it goes where nobody misses it.
    const [now, later] = hideProblem(store.statBlocks, store.state) ? [[], hide] : [hide, []];
    const canTarget = (power: Power) => legalTargets(store.statBlocks, store.state, power).length > 0;
    const attacks = ready.filter((power) => isAttack(power) && !power.charge);
    if (!attacks.some(canTarget)) {
      // Nobody to attack from here, so first whatever gets the hero into the fight.
      const [charge, noCharge] = partition(ready.filter((power) => power.charge), canTarget);
      const [teleports, others] = partition(ready.filter((power) => !isAttack(power)), (power) => power.target.type === "teleport");
      return [
        ...now, ...standButton(), ...charge.map(powerButton), ...switchButtons(), ...extraMoveButton(), ...[...teleports, ...others].map(powerButton),
        ...shiftButton(), ...delayButton(), ...undoButton(), ...pointChoice(), ...[...attacks, ...noCharge].map(powerButton), ...later,
      ];
    }
    return [...now, ...standButton(), ...ready.map(powerButton), ...later, ...switchButtons(), ...extraMoveButton(), ...shiftButton(), ...delayButton(), ...undoButton(), ...pointChoice()];
  };

  /** Phones show it next to End turn, unless something else is there. */
  const pointChoice = () =>
    store.canUndoMove ? actionPointButton().map((button) => (button.classList.add("phone-only"), button)) : [];

  let shownMove: LastMove | null = null;
  const renderPowers = () => {
    // Rebuilding the buttons would drop keyboard focus, so put it back afterwards.
    const focused = (document.activeElement as HTMLElement | null)?.dataset.powerId;
    powers.replaceChildren(...choices());
    // After each move that lets someone hide, make sure the button can be seen.
    const { lastMove } = activeCreature(store.state);
    if (lastMove !== shownMove && powers.firstElementChild?.matches(HIDE_READY)) powers.scrollTop = 0;
    shownMove = lastMove;
    if (focused) powers.querySelector<HTMLElement>(`[data-power-id="${focused}"]`)?.focus();
  };

  const sheetButton = ({ id, name, team }: Creature) => {
    const button = element("button", name) as HTMLButtonElement;
    button.type = "button";
    button.title = team === "heroes" ? "Character sheet (C)" : "What you know about it";
    button.dataset.sheetId = id;
    button.addEventListener("click", () => openSheet(id));
    return button;
  };

  /** While delaying, the names are for choosing who to wait for. */
  const waitButton = ({ id, name }: Creature) => {
    const button = element("button", `After ${name}`, "wait") as HTMLButtonElement;
    button.type = "button";
    button.addEventListener("click", () => store.dispatch({ type: "delay", creatureId: activeCreature(store.state).id, afterId: id }));
    return button;
  };

  let delaying = false;
  const renderTurnOrder = () => {
    const options = store.selection === "delay" ? delayOptions(store.state).map(({ id }) => id) : [];
    const focused = (document.activeElement as HTMLElement | null)?.dataset.sheetId;
    const { state, statBlocks } = store;
    const activeId = getWinner(state) ? null : activeCreature(state).id;
    byId("turn-order").replaceChildren(
      ...state.turnOrder.map((id) => {
        const creature = getCreature(state, id);
        const item = element("li", "", creature.team);
        item.append(options.includes(id) ? waitButton(creature) : sheetButton(creature));
        if (options.length > 0 && !options.includes(id) && id !== activeId) item.classList.add("passed");
        if (id === activeId) item.setAttribute("aria-current", "true");
        if (!isAlive(creature)) {
          if (!isDying(creature)) item.classList.add("defeated");
        } else {
          const notes = [...(creature.delayed ? ["waiting"] : []), ...(creature.hiddenFrom.length > 0 ? ["hidden"] : []), ...creature.conditions.map(conditionName)];
          if (notes.length > 0) item.append(element("small", notes.join(", ")));
        }
        const bloodied = isBloodied(statBlocks, creature);
        item.append(element("span", hpText(creature), bloodied ? "bloodied" : ""));
        return item;
      }),
    );
    // It can be further down than the screen shows.
    if (options.length > 0 && !delaying && !isPhone()) byId("turn-order").scrollIntoView({ block: "nearest" });
    delaying = options.length > 0;
    if (focused) byId("turn-order").querySelector<HTMLElement>(`[data-sheet-id="${focused}"]`)?.focus();
  };

  /** What changes the selected power's attack roll and damage against each target. */
  const bonusHint = (power: Power): string =>
    legalTargets(store.statBlocks, store.state, power)
      .map((target) => ({ name: target.name, text: situation(store, power, target) }))
      .filter(({ text }) => text)
      .map(({ name, text }) => ` ${name}: ${text}.`)
      .join("");

  const hint = (): string => {
    if (store.offer) {
      const { type, creatureId } = store.offer;
      if (type === "opportunity") return `${getCreature(store.state, creatureId).name} is hidden. Decide over the map whether to attack.`;
      const [happened, power] = type === "secondChance" ? ["is hit", "Second Chance"] : ["misses", "Heroic Effort"];
      return `${getCreature(store.state, creatureId).name} ${happened}. Decide over the map whether to use ${power}.`;
    }
    if (store.controller === "ai") return "The enemy is taking their turn...";
    if (store.selection === null && store.state.slides.length > 0) {
      const { name } = getCreature(store.state, store.state.slides[0]);
      return `Choose where to slide ${name}. Esc leaves it there.`;
    }
    if (store.selection === "delay") return `Choose who ${activeCreature(store.state).name} waits for in the turn order. They keep that place for the rest of the fight. Esc cancels.`;
    if (store.selection === "extraMove") return "Choose where to move with your standard action. Esc cancels.";
    if (store.selection === "shift") return "Choose a square to shift to. Esc cancels.";
    if (store.stepTargetId) {
      const { name } = getCreature(store.state, store.stepTargetId);
      if (typeof store.selection === "object" && store.selection?.maxTargets) {
        return `Click a second target, or ${name} again to attack only them. Esc cancels.`;
      }
      if (store.selection?.moveFirst || store.selection?.charge) {
        return `Choose where to attack ${name} from. A red ring means a free attack against you. Esc cancels.`;
      }
      if (store.selection?.swap) {
        return "Choose an ally to switch places with after the attack, or your own square to stay. Esc cancels.";
      }
      return `Choose where to step. On a hit, you move there and ${name} slides into your square. Esc cancels.`;
    }
    if (store.selection && isArea(store.selection)) {
      const aim = store.selection.target.type === "burst" ? "Click any square it covers" : "Point at an area to aim (a gold ring means it hits an ally)";
      return `${describePower(store.selection)}${bonusHint(store.selection)} ${aim}, or Esc to cancel.`;
    }
    if (store.selection?.target.type === "teleport") return `${describePower(store.selection)} Choose a square, or Esc to cancel.`;
    if (store.selection) {
      return `${describePower(store.selection)}${bonusHint(store.selection)} Choose a target, or Esc to cancel.`;
    }
    if (canStandUp(activeCreature(store.state))) return "You are prone. Stand up to move, or attack from the ground with -2.";
    const moves = legalMoves(store.statBlocks, store.state);
    const canMove = moves.length > 0;
    const left = movementInProgress(store.statBlocks, store.state);
    const progress = left > 0 && !isPhone() ? `${left} ${left === 1 ? "square" : "squares"} left in this move. Attacking, or any other action, ends it. ` : "";
    const other = usefulWeapon();
    const orSwitch = other ? ` You could also switch to the ${other.toLowerCase()} and attack.` : "";
    const usable = store.powers.filter((power) => legalTargets(store.statBlocks, store.state, power).length > 0);
    const canAttack = usable.some(isAttack);
    if (moves.some((move) => move.provokes.length > 0)) {
      return `${progress}${matchMedia("(hover: none)").matches ? "Tap" : "Hover over"} a square to see who gets a free attack.`;
    }
    if (canMove && canAttack) return `${progress}Click a highlighted square to move, or pick an attack.`;
    if (canMove) return `${progress}Click a highlighted square to move.${orSwitch}`;
    if (hideOption(store.statBlocks, store.state).enemies.length > 0) return "You can try to hide before doing anything else.";
    if (canMoveAgain()) return `Your move is used up. ${canAttack ? "Pick an attack or Extra move" : "Pick Extra move to use your standard action"}, or end your turn.`;
    if (canAttack) return "Pick an attack, or end your turn.";
    const active = activeCreature(store.state);
    if (!active.actions.standard && canSpendActionPoint(store.state, active)) return "Spend the party's action point to act again, or end your turn.";
    if (other) return `Switch to the ${other.toLowerCase()} to attack, or end your turn.`;
    if (usable.length > 0) return "Pick a power, or end your turn.";
    return "Nothing left to do. End your turn.";
  };

  /** The strip under the map, on phones. There is no Esc key, and it has to be short. */
  const phoneHint = (): string => {
    const { selection, state, stepTargetId, controller } = store;
    if (getWinner(state)) return "The battle is over.";
    if (selection && typeof selection !== "string" && !stepTargetId && !store.offer) {
      const detail = powerDetail(selection, true);
      const warning = detail.startsWith("Provokes") ? `${detail}. ` : selection.charge ? "Ends your turn. " : "";
      const aim = isArea(selection) ? "Tap an area to aim." : selection.target.type === "teleport" ? "Choose a square." : "Choose a target.";
      return `${shortPower(selection)}.\n${warning}${aim}`;
    }
    if (controller === "player" && selection === null && state.slides.length === 0 && !canStandUp(activeCreature(state)) &&
      legalMoves(store.statBlocks, state).some(({ provokes }) => provokes.length === 0)) {
      return "Tap a square to move, or choose an action. Hold an action or a creature for details.";
    }
    return hint().replace(/ Esc (cancels|leaves it there)\./g, "").replace(/\bClick\b/g, "Tap");
  };

  /** Next to End turn, on phones: whichever of these matters most right now. */
  const sideButton = (): HTMLElement[] => {
    if (store.controller !== "player") return [];
    const make = (text: string, run: () => void) => {
      const button = element("button", text) as HTMLButtonElement;
      button.type = "button";
      button.addEventListener("click", run);
      return [button];
    };
    const { slides } = store.state;
    const creatureId = activeCreature(store.state).id;
    if (store.selection !== null) return make("Cancel", () => store.select(null));
    if (slides.length > 0) return make("Don't slide", () => store.dispatch({ type: "slide", creatureId, targetId: slides[0] }));
    if (store.canUndoMove) return make("Undo move", () => store.undoMove());
    return actionPointButton();
  };

  const render = () => {
    const winner = getWinner(store.state);
    byId("round").textContent = `Round ${store.state.round}`;
    byId("active-name").textContent = winner ? WINNER_TEXT[winner] : activeCreature(store.state).name;
    byId("turn-controls").hidden = winner !== null;
    byId("hint").textContent = hint();
    byId("phone-hint").textContent = phoneHint();
    byId("side-button").replaceChildren(...sideButton());
    endTurn.disabled = store.controller !== "player";

    // What monsters can do is their business.
    const enemyTurn = store.controller === "ai";
    for (const id of ["actions", "party-pool", "equipment", "powers", "powers-tip", "end-turn"]) byId(id).hidden = enemyTurn;

    renderHp();
    renderEquipment();
    renderActions();
    renderPool();
    renderPowers();
    renderTurnOrder();
  };

  endTurn.addEventListener("click", () => {
    store.dispatch({ type: "endTurn", creatureId: activeCreature(store.state).id });
  });

  onHold(powers, (id) => {
    const card = cards.get(id);
    if (card) openCard(card());
  });
  store.subscribe(render);
  onLayoutChange(render);
  render();
}
