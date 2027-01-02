import { chooseAction } from "./rules/ai";
import { activeCreature, getStatBlock, getWinner } from "./rules/creatures";
import { applyAction } from "./rules/combat/engine";
import type { Action, GameEvent, GameState, Offer, Power, StatBlocks } from "./rules/types";

/**
 * What the player is choosing a target or square for. Null means a normal move, "extraMove" is
 * another one with the standard action, and "delay" is choosing who to wait for.
 */
export type Selection = Power | "shift" | "extraMove" | "delay" | null;

/** Called after every change. Events are empty when only the selection changed. */
type Listener = (events: GameEvent[]) => void;

/** Holds the current battle and tells the scene and sidebar when it changes. */
export class BattleStore {
  private listeners: Listener[] = [];
  private selected: Selection = null;
  private stepTarget: string | null = null;
  /** How things were before each move that can still be taken back, oldest first. */
  private beforeMoves: GameState[] = [];
  private waiting: { action: Action; answers: boolean[]; offer: Offer } | null = null;

  constructor(readonly statBlocks: StatBlocks, private current: GameState) {}

  get state(): GameState {
    return this.current;
  }

  get selection(): Selection {
    return this.selected;
  }

  /** The target already picked for the selected power, while the player chooses a square or a second target. */
  get stepTargetId(): string | null {
    return this.stepTarget;
  }

  /** What the player has to decide before the current action can finish. */
  get offer(): Offer | null {
    return this.waiting?.offer ?? null;
  }

  /** Whose turn it is to act: you play the heroes, and the AI plays the monsters. */
  get controller(): "player" | "ai" | null {
    if (getWinner(this.current)) return null;
    return activeCreature(this.current).team === "heroes" ? "player" : "ai";
  }

  /** Play one action of the active monster's turn. */
  playMonsterAction(): void {
    if (this.controller === "ai" && !this.waiting) this.dispatch(chooseAction(this.statBlocks, this.current));
  }

  /** The active creature's powers. */
  get powers(): Power[] {
    return getStatBlock(this.statBlocks, activeCreature(this.current).statBlockId).powers;
  }

  subscribe(listener: Listener): void {
    this.listeners.push(listener);
  }

  select(selection: Selection): void {
    if (selection === this.selected && !this.stepTarget) return;
    this.selected = selection;
    this.stepTarget = null;
    this.notify([]);
  }

  /** Pick the target of a power that also needs a square. The square is chosen next. */
  chooseStep(targetId: string): void {
    this.stepTarget = targetId;
    this.notify([]);
  }

  dispatch(action: Action): void {
    if (!this.waiting) this.run(action, []);
  }

  get canUndoMove(): boolean {
    return this.beforeMoves.length > 0 && !this.waiting;
  }

  /** Go back to the start of the last move, even if it was taken in parts. */
  undoMove(): void {
    if (!this.canUndoMove) return;
    this.current = this.beforeMoves.pop()!;
    this.selected = null;
    this.stepTarget = null;
    const { id, pos } = activeCreature(this.current);
    this.notify([{ type: "moveUndone", creatureId: id, to: pos }]);
  }

  /** Moves can be taken back until something reacts to them, or the hero does something else. */
  private rememberMove(action: Action, events: GameEvent[]): void {
    const quiet = (action.type === "move" || action.type === "shift") && this.controller === "player" &&
      events.every(({ type }) => type === "moved" || type === "spotted");
    if (!quiet) this.beforeMoves = [];
    // The rest of a move goes back to where the move began.
    else if (!events.some((event) => event.type === "moved" && event.continued)) this.beforeMoves.push(this.current);
  }

  /** Use what was offered or not, and carry on with the attack. */
  answer(use: boolean): void {
    if (!this.waiting) return;
    const { action, answers } = this.waiting;
    this.waiting = null;
    this.run(action, [...answers, use]);
  }

  /**
   * The rules can't pause halfway through an action. So when they need an answer from the player,
   * forget the result, ask, and run the same action again. The dice are seeded, so nothing else changes.
   */
  private run(action: Action, answers: boolean[]): void {
    let asked = 0;
    const open: Offer[] = [];
    const result = applyAction(this.statBlocks, this.current, action, (offer) => {
      if (asked < answers.length) return answers[asked++];
      open.push(offer);
      return false;
    });
    if (result.ok && open.length > 0) {
      this.waiting = { action, answers, offer: open[0] };
      this.notify([]);
      return;
    }
    if (!result.ok) {
      // The UI only offers legal actions, so reaching this means a UI bug.
      console.warn(`Rejected ${action.type}: ${result.reason}`);
      return;
    }
    this.rememberMove(action, result.events);
    this.current = result.state;
    this.selected = null;
    this.stepTarget = null;
    this.notify(result.events);
  }

  private notify(events: GameEvent[]): void {
    for (const listener of this.listeners) listener(events);
  }
}
