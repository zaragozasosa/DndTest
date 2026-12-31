export interface Pos {
  x: number;
  y: number;
}

/** Thickets are lightly obscured: whoever stands in one has concealment. */
export type Terrain = "floor" | "wall" | "difficult" | "thicket";
export type Team = "heroes" | "monsters";
export type Defense = "ac" | "fortitude" | "reflex" | "will";

/** Dice as text, such as "1d8" or "2d6". */
export type Dice = `${number}d${number}`;

/** Leave the type out for untyped bonuses. See stackBonuses for why it matters. */
/** Only the ones that tell you about monsters are used so far: see knowledge.ts. */
export type Skill =
  | "acrobatics" | "arcana" | "athletics" | "bluff" | "diplomacy" | "dungeoneering" | "endurance" | "heal" | "history"
  | "insight" | "intimidate" | "nature" | "perception" | "religion" | "stealth" | "streetwise" | "thievery";

export type BonusType = "ability" | "armor" | "enhancement" | "feat" | "item" | "power" | "proficiency" | "racial" | "shield";

/** One piece of a number, such as +2 from leather armor. Penalties are negative. */
export interface Bonus {
  /** Where it comes from. */
  label: string;
  value: number;
  type?: BonusType;
}

// ---------------------------------------------------------------------------
// Definitions: written in src/data, and never changed during a battle.
// ---------------------------------------------------------------------------

/** Something a power does. Add new kinds here and handle them in applyEffect. */
export type Effect =
  /** Leave out the dice for a fixed amount. */
  | { type: "damage"; dice?: Dice; bonus: number }
  /** Flat damage to one other enemy next to the attacker. */
  | { type: "damageAnother"; amount: number }
  /** Push the target 1 square away and step into the square it left. */
  | { type: "pushAndFollow" }
  /** Push the target straight away, as far as there is room. */
  | { type: "push"; squares: number }
  /** Shift 1 square and slide the target into the square you left. */
  | { type: "lure" }
  /** Lasts until the end of the attacker's next turn, except weakened: that ends with the target's next turn. */
  | {
      type: "condition";
      condition: "marked" | "slowed" | "immobilized" | "cantShift" | "dazed" | "blinded" | "weakened";
    }
  /** The target recovers a quarter of its max HP, plus these dice. */
  | { type: "heal"; dice: Dice }
  /** The same without dice, for whoever is worst hurt within range: you or an ally. */
  | { type: "healAlly"; range: number }
  /** You and nearby allies recover a few HP, and your healing is stronger for the rest of the battle. */
  | { type: "beacon"; radius: number }
  /** The ally within range who is closest to the target gets a bonus to melee attacks on it. */
  | { type: "brand"; range: number }
  /** Once everyone has been attacked, the player chooses where to slide the target, 1 square. */
  | { type: "slide" }
  /** The ally closest to the target gets a bonus to its next attack on it. */
  | { type: "expose" }
  /** The ally who is worst hurt gets temporary HP. */
  | { type: "tempHp"; amount: number }
  /** If the target attacks you before your next turn, you make the power's `riposte` attack first. */
  | { type: "riposte" }
  /** +1 AC for you and one ally next to you. */
  | { type: "shieldAlly" }
  /** Heal a quarter of max HP, and +2 to all defenses until the start of your next turn. */
  | { type: "secondWind" };

export type Targeting =
  | { type: "melee"; reach: number }
  | { type: "ranged"; range: number }
  /** Every enemy in a square area next to the attacker. `size` is its width, and must be odd. */
  | { type: "blast"; size: number; everyone?: true }
  /** A square area centered up to `range` squares away. `everyone` includes allies, and you. */
  | { type: "area"; radius: number; range: number; everyone?: true }
  /** Every enemy within `radius` squares of the attacker. */
  | { type: "burst"; radius: number; undeadOnly?: true }
  /** You or one ally. */
  | { type: "ally"; range: number }
  /** Move yourself straight to a square you can see. */
  | { type: "teleport"; range: number }
  | { type: "self" };

/**
 * Both work once per battle for now. The difference will matter once several
 * battles can happen between rests.
 */
export type Usage = "encounter" | "daily";

/** What an area power leaves behind. Each creature is hurt once per turn at most. */
export interface ZoneSpec {
  damage: number;
  /** Also hurts whoever ends their turn inside, not just whoever enters. */
  endTurn?: true;
  /** Slowed until the end of its next turn. */
  slows?: true;
  enemiesOnly?: true;
  /** Until the end of the user's next turn, or the whole battle. */
  lasts: "nextTurn" | "battle";
}

export interface Power {
  id: string;
  name: string;
  /** The action it costs to use. */
  action: ActionKind;
  /** The melee attack this creature uses for opportunity attacks. */
  basic?: true;
  /** Just an ordinary attack: opportunity attacks are always melee. */
  rangedBasic?: true;
  /** Leave this out for at-will powers. */
  usage?: Usage;
  /** How many times it can be used per battle, if more than once. */
  uses?: number;
  /** Not used up on a miss. */
  reliable?: true;
  /** Deals half its damage, and nothing else, on a miss. */
  halfOnMiss?: true;
  /** Fixed damage on a miss. */
  missDamage?: number;
  /** The attack a "riposte" effect sets up. */
  riposte?: AttackPower;
  target: Targeting;
  /** Can attack a second creature too. */
  maxTargets?: 2;
  /** For area powers. */
  zone?: ZoneSpec;
  /** Squares you can move before attacking, as part of the same action. */
  moveFirst?: number;
  /** Name of the weapon that has to be in hand. Leave it out for monsters and spells, which don't track weapons. */
  weapon?: string;
  /** Made with a light blade, for feats that need one. */
  lightBlade?: true;
  /** Leave out for powers that just work, without an attack roll. */
  attack?: { bonus: number; vs: Defense };
  /** Applied in order on a hit, or always if there is no attack roll. */
  hit: Effect[];
  /** Applied to the user after the attack, hit or miss. */
  effect?: Effect[];
}

export type AttackPower = Power & Required<Pick<Power, "attack">>;

export interface Features {
  /**
   * Attacking an enemy marks it. A marked enemy next to you that shifts, or
   * attacks someone else, takes a basic attack from you first.
   */
  combatChallenge?: true;
  /** Bonus to opportunity attack rolls, which also stop a moving enemy on a hit. */
  combatSuperiority?: number;
  /** Extra damage once per round, on a hit with combat advantage. */
  sneakAttack?: Dice;
  /** Combat advantage against anyone who hasn't had a turn yet. */
  firstStrike?: true;
  /** Bonus to AC against opportunity attacks. */
  artfulDodger?: number;
  /** Allies within `range` squares get this bonus to attack rolls. */
  leadership?: { range: number; bonus: number };
  /** Added whenever its powers heal someone. */
  healersLore?: number;
  /** Squares taken off any push or slide. */
  standYourGround?: number;
  /** Squares a hit with Combat Challenge pushes the target. */
  shieldPush?: number;
  /** Bonus to attack rolls made with the action from an action point. */
  actionSurge?: number;
  /** Bonus to attack rolls with a light blade and combat advantage. */
  nimbleBlade?: number;
  /** Bonus to damage on a hit with a light blade and combat advantage. */
  lightBladeDamage?: number;
  /** Bonus to all defenses against opportunity attacks. */
  opportunityDefense?: number;
  /** Bonus to AC against opportunity attacks, from Defensive Mobility. */
  defensiveMobility?: number;
  /** Racial bonus to AC against opportunity attacks. */
  nimbleReaction?: number;
  /** Can make an attack that hits it be rolled again, once per battle. */
  secondChance?: true;
  /** Can add to an attack roll that missed, once per battle. */
  heroicEffort?: true;
  /** HP the user recovers when it uses a "heal" power. */
  battleHealer?: number;
}

export interface StatBlock {
  id: string;
  name: string;
  level: number;
  /** Monsters only: what it is, and the skill to know about it. */
  type?: string;
  knowledge?: Skill;
  /** Heroes only. */
  skills?: Record<Skill, number>;
  /** Monsters only. Just a label for now: the AI goes by a monster's powers. */
  role?: "brute" | "skirmisher" | "soldier" | "artillery" | "controller" | "lurker";
  maxHp: number;
  defenses: Record<Defense, number>;
  /** Squares per move action. */
  speed: number;
  initiativeMod: number;
  /** Minions go down on any hit, and never take damage from a miss. Give them 1 HP. */
  minion?: true;
  undead?: true;
  /** Name of its shield, to show it. The defenses already include it. */
  shield?: string;
  features?: Features;
  powers: Power[];
}

/** Every stat block in the game, by id. */
export type StatBlocks = Record<string, StatBlock>;

/** Puts one creature on the map at the start of a battle. */
export interface Spawn {
  id: string;
  name: string;
  statBlockId: string;
  team: Team;
  pos: Pos;
}

// ---------------------------------------------------------------------------
// Battle state: plain JSON data, so it can be saved later.
// ---------------------------------------------------------------------------

export type ActionKind = "standard" | "move" | "minor";

/** Which of this turn's actions are still available. */
export type ActionBudget = Record<ActionKind, boolean>;

/**
 * Dazed creatures get one action per turn, can't make opportunity or immediate
 * attacks, can't flank, and grant combat advantage.
 * Blinded creatures take -5 to melee and ranged attack rolls, can't make
 * opportunity attacks, can't flank, and grant combat advantage.
 * Weakened creatures deal half damage.
 */
export type ConditionType =
  | "marked" | "slowed" | "immobilized" | "cantShift" | "dazed" | "blinded" | "weakened"
  | "guarded" | "shielded" | "branded" | "beacon" | "exposed" | "riposte";

export interface ActiveCondition {
  type: ConditionType;
  /** Who caused it. For a mark, who the enemy should be attacking. */
  sourceId: string;
  /** For "branded" and "exposed", who gets the bonus. */
  allyId?: string;
  /** Ends at the start or end of this creature's turn, after skipping `skip` of them. Null lasts all battle. */
  until: { creatureId: string; when: "start" | "end"; skip: number } | null;
}

export interface Creature extends Spawn {
  /** 0 means defeated. */
  hp: number;
  /** Lost before real HP. They don't add up: only the highest amount counts. */
  tempHp: number;
  initiative: number;
  actions: ActionBudget;
  /** Squares left in the move it has started. Any other action, except a free one, ends the move. */
  movementLeft: number;
  /** Each creature gets one opportunity attack per turn, anyone's turn. */
  opportunityUsed: boolean;
  /** Immediate actions, such as Combat Challenge, come back at the start of your own turn. */
  immediateUsed: boolean;
  /** Sneak Attack also comes back at the start of your own turn. */
  sneakAttackUsed: boolean;
  /** Has had at least one turn in this battle. */
  hasActed: boolean;
  /** Has a second standard action waiting, from an action point spent before using the first. */
  extraStandard: boolean;
  /** Its standard action came from an action point, and hasn't been used yet. */
  surging: boolean;
  /** Name of the weapon in hand, or null if it doesn't track weapons. */
  wielding: string | null;
  /** Ids of encounter and daily powers already spent, once for each use. */
  usedPowers: string[];
  conditions: ActiveCondition[];
}

export interface Zone extends Omit<ZoneSpec, "lasts"> {
  id: string;
  name: string;
  /** The side that made it. */
  team: Team;
  squares: Pos[];
  until: ActiveCondition["until"];
  /** Ids of creatures already hurt this turn. */
  hurt: string[];
}

export interface GameMap {
  width: number;
  height: number;
  /** Row by row: the square at (x, y) is tiles[y * width + x]. */
  tiles: Terrain[];
}

/** Where a battle happens and who is in it. */
export interface Battle {
  id: string;
  name: string;
  map: GameMap;
  spawns: Spawn[];
}

/** What one side shares for the whole battle, whoever uses it. */
export interface Pool {
  dailies: number;
  actionPoints: number;
}

/** What is known about a number: it's no lower than min, and no higher than max. */
export interface Range {
  min?: number;
  max?: number;
}

/** What the party has learned about one kind of monster. */
export interface Knowledge {
  /** The party's best check. */
  best: number;
  /** Ids of powers it has used. */
  powers: string[];
  /** What hits and misses have shown about its defenses. */
  defenses: Partial<Record<Defense, Range>>;
}

export interface GameState {
  map: GameMap;
  /** Includes defeated creatures. */
  creatures: Creature[];
  /** Creature ids, highest initiative first. */
  turnOrder: string[];
  turnIndex: number;
  round: number;
  zones: Zone[];
  pools: Record<Team, Pool>;
  /** By stat block id. */
  knowledge: Record<string, Knowledge>;
  /** Ids of creatures the active one can still slide, in order. Any other action gives them up. */
  slides: string[];
  /** Seeded dice state: the same seed always gives the same rolls. */
  rng: number;
}

// ---------------------------------------------------------------------------
// Actions in, events out.
// ---------------------------------------------------------------------------

/** What a player or the AI asks to do. */
export type Action =
  /**
   * Carries on with a move already started, or starts one with the move action. `newMove` always starts
   * another, giving up any squares left, and uses the standard action if the move action is gone.
   */
  | { type: "move"; creatureId: string; to: Pos; newMove?: true }
  | { type: "shift"; creatureId: string; to: Pos }
  /**
   * `to` is one of stepSquares: where to end up with a "lure" power, or where to
   * attack from with a `moveFirst` power. For a blast, it is the center of an area
   * that includes the target. Left out, the rules pick a sensible one.
   */
  | { type: "usePower"; creatureId: string; powerId: string; targetId: string; to?: Pos; alsoTargetId?: string }
  /** Slide the first creature in `slides`. Leave out `to` to leave it where it is. */
  | { type: "slide"; creatureId: string; targetId: string; to?: Pos }
  /** Get another standard action, once the first has been spent. */
  | { type: "spendActionPoint"; creatureId: string }
  /** Put one weapon away and take out another, with a minor action. */
  | { type: "switchWeapon"; creatureId: string; weapon: string }
  | { type: "endTurn"; creatureId: string };

export type AttackKind = "normal" | "opportunity" | "challenge" | "riposte";
export type AttackOutcome = "miss" | "hit" | "critical";
/** Why an attacker has combat advantage. */
export type Advantage = "flanking" | "dazed" | "blinded" | "firstStrike";

/** What actually happened, for the UI to animate and log. */
export type GameEvent =
  | { type: "initiativeRolled"; creatureId: string; roll: number; total: number }
  /** Every hero's roll about one kind of monster. */
  | { type: "knowledgeChecked"; statBlockId: string; skill: Skill; rolls: { creatureId: string; total: number }[] }
  | { type: "turnStarted"; creatureId: string; round: number }
  | {
      type: "moved";
      creatureId: string;
      path: Pos[];
      cost: number;
      /** "power" means the move was part of an attack. */
      spent: "move" | "standard" | "power";
      manner: "walk" | "shift";
      /** True for the rest of a move that was taken in parts, or interrupted by an opportunity attack. */
      continued: boolean;
    }
  | {
      type: "attackRolled";
      creatureId: string;
      targetId: string;
      powerId: string;
      roll: number;
      total: number;
      vs: Defense;
      defense: number;
      outcome: AttackOutcome;
      kind: AttackKind;
      /** Set if the total includes +2 for combat advantage. */
      advantage: Advantage | null;
      /** Bonuses and penalties that counted, on top of the power's own attack bonus. */
      bonuses: Bonus[];
    }
  /**
   * creatureId is whoever was hurt, and hp is what they have left. sneakAttack is
   * how much of the amount came from Sneak Attack, and absorbed is how much
   * temporary HP took.
   */
  | { type: "damaged"; creatureId: string; amount: number; hp: number; sneakAttack: number; absorbed: number }
  | { type: "tempHpGained"; creatureId: string; amount: number }
  | { type: "healed"; creatureId: string; amount: number; hp: number }
  | { type: "actionPointSpent"; creatureId: string }
  /** creatureId made the attacker roll again. The new attackRolled comes next. */
  | { type: "secondChance"; creatureId: string; attackerId: string }
  /** creatureId added to an attack roll that missed. The new attackRolled comes next, with the same roll. */
  | { type: "heroicEffort"; creatureId: string }
  | { type: "weaponSwitched"; creatureId: string; weapon: string }
  | { type: "defeated"; creatureId: string }
  | { type: "conditionApplied"; creatureId: string; condition: ConditionType; sourceId: string; allyId?: string }
  | { type: "pushed"; creatureId: string; to: Pos; squares: number }
  | { type: "slid"; creatureId: string; to: Pos }
  | { type: "teleported"; creatureId: string; to: Pos }
  /** creatureId made the zone. */
  | { type: "zoneCreated"; creatureId: string; name: string }
  /** creatureId is about to take damage from it. */
  | { type: "zoneHurt"; creatureId: string; name: string }
  /** The attacker stepped into the square its target was pushed out of. */
  | { type: "followed"; creatureId: string; to: Pos }
  /** The attacker shifted, and then its target slid into the square it left. */
  | { type: "steppedAway"; creatureId: string; to: Pos }
  | { type: "lured"; creatureId: string; to: Pos }
  /** Its attack was lost, because it was pushed out of reach first. */
  | { type: "attackLost"; creatureId: string; targetId: string }
  /** An opportunity attack or a push ended this creature's movement. */
  | { type: "stopped"; creatureId: string }
  | { type: "battleEnded"; winner: Team };

/** An attack that hits someone who could use Second Chance against it. */
export interface SecondChanceOffer {
  type: "secondChance";
  creatureId: string;
  attackerId: string;
  powerId: string;
  total: number;
  vs: Defense;
  defense: number;
  critical: boolean;
}

/** creatureId's attack missed, and Heroic Effort could still make it hit. */
export interface HeroicEffortOffer {
  type: "heroicEffort";
  creatureId: string;
  targetId: string;
  powerId: string;
  total: number;
  vs: Defense;
}

/** Something creatureId could use in the middle of an attack. */
export type Offer = SecondChanceOffer | HeroicEffortOffer;

/** Whether to use it. Asked in the middle of an action, so it has to answer right away. */
export type Decide = (offer: Offer) => boolean;

export type ActionResult =
  | { ok: true; state: GameState; events: GameEvent[] }
  | { ok: false; reason: string };
