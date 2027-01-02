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
  /**
   * Leave out the dice for a fixed amount. `brutal` dice are rolled again if they show that number or less,
   * and `critDice` are rolled on top of a critical hit.
   */
  | { type: "damage"; dice?: Dice; bonus: number; damageType?: DamageType; brutal?: number; critDice?: Dice }
  /** Flat damage to one other enemy next to the attacker. */
  | { type: "damageAnother"; amount: number }
  /** Push the target 1 square away and step into the square it left. */
  | { type: "pushAndFollow" }
  /** Push the target straight away, as far as there is room. */
  | { type: "push"; squares: number }
  /** Pull the target straight towards you, as far as there is room. */
  | { type: "pull"; squares: number }
  /** Shift 1 square and slide the target into the square you left. */
  | { type: "lure" }
  /** The target runs as far from you as it can: its speed plus this many squares. It provokes opportunity attacks. */
  | { type: "flee"; plus: number }
  /** Lasts until the end of the attacker's next turn, except weakened, which ends with the target's next turn, and prone, which ends when it stands up. */
  | {
      type: "condition";
      condition: "marked" | "slowed" | "immobilized" | "cantShift" | "dazed" | "blinded" | "weakened" | "prone";
    }
  /** More damage at the start of each of the target's turns, until it saves. */
  | { type: "ongoing"; amount: number; damageType: DamageType }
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
  /** The fallen target stands back up with all its HP. */
  | { type: "raise" }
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
  /** The bones of a fallen ally, unless someone is standing on them. */
  | { type: "fallen"; range: number }
  /** Move yourself straight to a square you can see. */
  | { type: "teleport"; range: number }
  | { type: "self" };

/**
 * Both work once per battle for now. The difference will matter once several
 * battles can happen between rests.
 */
export type Usage = "encounter" | "daily";

/** What a zone is made of. It only changes how it looks. */
export type ZoneElement = "fire" | "shadow" | "farRealm";

/** Weapons deal untyped damage. */
export type DamageType = "cold" | "fire" | "lightning" | "necrotic" | "psychic" | "radiant" | "thunder";

/** What an area power leaves behind. Each creature is hurt once per turn at most. */
export interface ZoneSpec {
  element: ZoneElement;
  damage: number;
  damageType?: DamageType;
  /** Also hurts whoever ends their turn inside, not just whoever enters. */
  endTurn?: true;
  /** Slowed until the end of its next turn. */
  slows?: true;
  enemiesOnly?: true;
  /**
   * Until the end of the user's next turn, or the whole battle. An "eruption" does nothing until the start
   * of the user's next turn. Then it hurts everyone still inside, and it's gone.
   */
  lasts: "nextTurn" | "battle" | "eruption";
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
  /** The second target gets an attack of its own, with its own damage roll. */
  secondAttack?: true;
  /** Temporary HP for the user when it hits, once per use. */
  invigorating?: number;
  /** After the attack, hit or miss, the user can switch places with an ally next to it. */
  swap?: true;
  /** Id of the power it is another version of. Using either one uses up both. */
  sharesUse?: string;
  /** For area powers. */
  zone?: ZoneSpec;
  /** Squares you can move before attacking, as part of the same action. */
  moveFirst?: number;
  /** Run at the target first, getting closer with every square. Nothing else can be done afterwards. */
  charge?: true;
  /** Name of the weapon that has to be in hand. Leave it out for monsters and spells, which don't track weapons. */
  weapon?: string;
  /** Made with a light blade, for feats that need one. */
  lightBlade?: true;
  /** Doesn't provoke opportunity attacks, although it's ranged or an area. */
  safe?: true;
  /** Leave out for powers that just work, without an attack roll. */
  attack?: { bonus: number; vs: Defense };
  /** Applied in order on a hit, or always if there is no attack roll. */
  hit: Effect[];
  /** Applied to the user after the attack, hit or miss. */
  effect?: Effect[];
}

export type AttackPower = Power & Required<Pick<Power, "attack">>;

export interface Features {
  /** Rolls again when a knowledge check with this skill wouldn't tell anything. */
  rerollsSkill?: Skill;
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
  /** Whoever its powers heal gets this bonus to attack rolls until the end of its next turn. */
  battleLore?: number;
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
  /** Can hide after a move. See hiding.ts. */
  canHide?: true;
  /** Hides more easily. */
  cunningSneak?: true;
  /** Racial bonus to AC against opportunity attacks. */
  nimbleReaction?: number;
  /** Can make an attack that hits it be rolled again, once per battle. */
  secondChance?: true;
  /** Penalty to the roll that Second Chance forces, which can't be a critical hit either. */
  nimbleDodge?: number;
  /** Can add to an attack roll that missed, once per battle. */
  heroicEffort?: true;
  /** Shifts 1 square when a melee attack misses it. */
  goblinTactics?: true;
  /** Bonus to AC while next to an ally that has this too. */
  shieldWall?: number;
  /** HP the user recovers when it uses a "heal" power. */
  battleHealer?: number;
  /** An elite monster: two standard actions per turn, unless it's dazed. */
  twoActions?: true;
  /** Bonus to all defenses for each of these still standing. */
  ward?: { statBlockId: string; bonus: number };
  /** Once bloodied, it turns into another stat block with the same max HP, loses every condition and pushes enemies next to it. */
  transforms?: { into: string; push: number };
}

export interface StatBlock {
  id: string;
  name: string;
  level: number;
  /** Monsters only: what it is, and the skills to know about it. */
  type?: string;
  knowledge?: Skill[];
  /** Monsters only: the Stealth check it takes to hide from it, if it isn't the usual. */
  perception?: number;
  /** Heroes only. */
  skills?: Record<Skill, number>;
  /** Monsters only. Just a label for now: the AI goes by a monster's powers. */
  role?: "brute" | "skirmisher" | "soldier" | "artillery" | "controller" | "lurker";
  maxHp: number;
  defenses: Record<Defense, number>;
  /** Squares per move action. */
  /** Extra damage every time it takes damage of this type. */
  vulnerable?: Partial<Record<DamageType, number>>;
  /** Damage of this type is reduced by this much. */
  resist?: Partial<Record<DamageType, number>>;
  speed: number;
  initiativeMod: number;
  /** Minions go down on any hit, and never take damage from a miss. Give them 1 HP. */
  minion?: true;
  undead?: true;
  /** Leaves bones where it falls, which a "raise" power can stand back up. Not if radiant damage finished it. */
  leavesBones?: true;
  /** Drawn with tentacles around its token. */
  tentacles?: true;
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
  /** A thing that can be destroyed. It gets no turns, can't be moved or affected, and its side can't win with only these left. */
  object?: true;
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
 * Ongoing damage hurts at the start of each turn.
 */
export type ConditionType =
  | "marked" | "slowed" | "immobilized" | "cantShift" | "dazed" | "blinded" | "weakened"
  | "prone" | "guarded" | "shielded" | "branded" | "beacon" | "exposed" | "emboldened" | "riposte" | "ongoing";

export interface ActiveCondition {
  type: ConditionType;
  /** Who caused it. For a mark, who the enemy should be attacking. */
  sourceId: string;
  /** For "branded" and "exposed", who gets the bonus. */
  allyId?: string;
  /** Ends at the start or end of this creature's turn, after skipping `skip` of them. Null lasts all battle. */
  until: { creatureId: string; when: "start" | "end"; skip: number } | null;
  /** A saving throw at the end of its turn can end it. */
  saveEnds?: true;
  /** For "ongoing", how much it hurts. */
  ongoing?: { amount: number; damageType: DamageType };
}

/** A move that was just made, or is still going. */
export interface LastMove {
  start: Pos;
  squares: number;
  /** Ids of enemies that couldn't see the creature when it started. */
  hiddenFrom: string[];
}

export interface Creature extends Spawn {
  /** 0 means defeated, or dying for a hero. */
  hp: number;
  /** Failed death saves. They add up for the whole battle, and the third one kills. */
  deathFailures: number;
  /** Lost before real HP. They don't add up: only the highest amount counts. */
  tempHp: number;
  initiative: number;
  actions: ActionBudget;
  /** Squares left in the move it has started. Any other action, except a free one, ends the move. */
  movementLeft: number;
  /** What it just did, if that was a move. It can try to hide until it does something else. */
  lastMove: LastMove | null;
  /** Ids of enemies that can't see it. */
  hiddenFrom: string[];
  /** Its last Stealth check that worked, and where: all that whoever searches for it has to go on. */
  hiding: { total: number; pos: Pos } | null;
  /** Each creature gets one opportunity attack per turn, anyone's turn. */
  opportunityUsed: boolean;
  /** Immediate actions, such as Combat Challenge, come back at the start of your own turn. */
  immediateUsed: boolean;
  /** Sneak Attack also comes back at the start of your own turn. */
  sneakAttackUsed: boolean;
  /** Is waiting to act later this round. */
  delayed?: true;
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
  /** Radiant damage finished it, so there are no bones to raise. */
  burned?: true;
}

export interface Zone extends Omit<ZoneSpec, "lasts"> {
  id: string;
  name: string;
  /** Whoever made it, and their side. Null for part of the map. */
  sourceId: string | null;
  team: Team | null;
  squares: Pos[];
  until: ActiveCondition["until"];
  /** Hasn't gone off yet. */
  erupts?: true;
  /** Ids of creatures already hurt this turn. */
  hurt: string[];
}

export interface GameMap {
  width: number;
  height: number;
  /** Row by row: the square at (x, y) is tiles[y * width + x]. */
  tiles: Terrain[];
}

/** Part of the map that hurts anyone who enters it or ends their turn there. */
export type Hazard = Pick<Zone, "name" | "element" | "damage" | "damageType" | "squares">;

/** Where a battle happens and who is in it. */
export interface Battle {
  id: string;
  name: string;
  /** What to expect, for the Tutorial screen. */
  summary: string;
  /** The part of the map to show there: its top left corner and its width, in squares. */
  preview: { x: number; y: number; width: number };
  map: GameMap;
  spawns: Spawn[];
  hazards?: Hazard[];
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
  /** Types of damage that did more or less to it than expected. */
  damageTypes: DamageType[];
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
  /** Stop being prone, with a move action, or the standard one if that is gone. */
  | { type: "standUp"; creatureId: string }
  /** Get another standard action, once the first has been spent. */
  | { type: "spendActionPoint"; creatureId: string }
  /** Try to hide, right after moving. Takes no action, but gives up any squares left. */
  | { type: "hide"; creatureId: string }
  /** Look for an enemy that is hidden in a thicket, with a minor action. */
  | { type: "search"; creatureId: string; targetId: string }
  /** Put one weapon away and take out another, with a minor action. */
  | { type: "switchWeapon"; creatureId: string; weapon: string }
  /** Before doing anything else: act right after someone who goes later this round, and keep that place. */
  | { type: "delay"; creatureId: string; afterId: string }
  | { type: "endTurn"; creatureId: string };

export type AttackKind = "normal" | "opportunity" | "challenge" | "riposte";
export type AttackOutcome = "miss" | "hit" | "critical";
/** Why an attacker has combat advantage. */
export type Advantage = "flanking" | "hidden" | "dazed" | "blinded" | "prone" | "firstStrike";

/** One hero's knowledge check. A natural 20 tells the party everything, whatever the total. */
export interface KnowledgeRoll {
  creatureId: string;
  skill: Skill;
  total: number;
  /** The total of the first roll, if this is the second. */
  rerolled?: number;
  natural20?: true;
}

/** What actually happened, for the UI to animate and log. */
/** How the damage of an attack adds up. */
export interface DamageRoll {
  userId: string;
  /** Dice and what they came to, or a fixed amount if there are no dice. */
  parts: { amount: number; dice?: Dice; from?: string }[];
  /** On a critical hit the dice count as their maximum, except the extra ones of a high crit weapon. */
  critical: boolean;
  /** How many times the sum was halved, rounding down. */
  halved: number;
}

export type GameEvent =
  | { type: "initiativeRolled"; creatureId: string; roll: number; total: number }
  /** Every hero's roll about one kind of monster, each with their best skill for it. */
  | { type: "knowledgeChecked"; statBlockId: string; rolls: KnowledgeRoll[] }
  | { type: "turnStarted"; creatureId: string; round: number }
  | { type: "delayed"; creatureId: string; afterId: string }
  | {
      type: "moved";
      creatureId: string;
      path: Pos[];
      cost: number;
      /** "power" and "charge" mean the move was part of an attack, and "fear" that it was forced to run. */
      spent: "move" | "standard" | "power" | "charge" | "fear";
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
   * temporary HP took. changed is what its weakness added to the amount, or its
   * resistance took off if it's negative. rolled is how an attack got there, before that change.
   * ongoing means it came from ongoing damage.
   */
  | { type: "damaged"; creatureId: string; amount: number; hp: number; sneakAttack: number; absorbed: number; damageType?: DamageType; changed?: number; rolled?: DamageRoll; ongoing?: true }
  /** A roll at the end of its turn to get rid of an effect. */
  | { type: "savingThrow"; creatureId: string; condition: ActiveCondition; roll: number; saved: boolean }
  | { type: "tempHpGained"; creatureId: string; amount: number }
  /** revived means it was dying, and is awake again. */
  | { type: "healed"; creatureId: string; amount: number; hp: number; revived?: true }
  /** A dying hero's roll at the end of its turn. failures is the total so far. */
  | { type: "deathSave"; creatureId: string; roll: number; failures: number }
  | { type: "stoodUp"; creatureId: string }
  /** The player took back a move that nobody had reacted to. */
  | { type: "moveUndone"; creatureId: string; to: Pos }
  | { type: "actionPointSpent"; creatureId: string }
  /** creatureId made the attacker roll again. The new attackRolled comes next. */
  | { type: "secondChance"; creatureId: string; attackerId: string }
  /** creatureId added to an attack roll that missed. The new attackRolled comes next, with the same roll. */
  | { type: "heroicEffort"; creatureId: string }
  /** A Stealth check. Nobody in `from` can see it now. */
  | { type: "hid"; creatureId: string; roll: number; total: number; from: string[] }
  /** These enemies can see it again. `because` is what it did to give itself away, if anything. */
  | { type: "spotted"; creatureId: string; by: string[]; because?: "attacked" | "moved" | "bumped" }
  /** creatureId's Perception check to find targetId. */
  | { type: "searched"; creatureId: string; targetId: string; total: number; stealth: number; found: boolean }
  /** An area attack where someone hid, and nobody was there. */
  | { type: "hitNobody"; creatureId: string; powerId: string }
  | { type: "weaponSwitched"; creatureId: string; weapon: string }
  /** burned means it left no bones, although it usually does. dying means it can still be saved. */
  | { type: "defeated"; creatureId: string; burned?: true; dying?: true }
  /** creatureId stood back up, because of someone's power. */
  | { type: "raised"; creatureId: string; byId: string; powerId: string }
  | { type: "conditionApplied"; creatureId: string; condition: ConditionType; sourceId: string; allyId?: string; ongoing?: ActiveCondition["ongoing"] }
  | { type: "pushed"; creatureId: string; to: Pos; squares: number }
  | { type: "pulled"; creatureId: string; to: Pos; squares: number }
  | { type: "slid"; creatureId: string; to: Pos }
  | { type: "teleported"; creatureId: string; to: Pos }
  /** creatureId made the zone. */
  | { type: "zoneCreated"; creatureId: string; name: string; powerId: string; center: Pos; erupts: boolean }
  /** creatureId's zone went off. */
  | { type: "zoneErupted"; creatureId: string; name: string; center: Pos }
  /** creatureId became something else, now that it's bloodied. */
  | { type: "transformed"; creatureId: string }
  /** creatureId is about to take damage from it. */
  | { type: "zoneHurt"; creatureId: string; name: string }
  /** The attacker stepped into the square its target was pushed out of. */
  | { type: "followed"; creatureId: string; to: Pos }
  /** The attacker shifted, and then its target slid into the square it left. */
  | { type: "steppedAway"; creatureId: string; to: Pos }
  /** It shifted because a melee attack missed it. */
  | { type: "goblinTactics"; creatureId: string; to: Pos }
  | { type: "lured"; creatureId: string; to: Pos }
  /** creatureId and an ally next to it switched places. */
  | { type: "swapped"; creatureId: string; to: Pos; allyId: string; allyTo: Pos }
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

/** creatureId is hidden, and could make an opportunity attack against targetId. That would give it away. */
export interface OpportunityOffer {
  type: "opportunity";
  creatureId: string;
  targetId: string;
  powerId: string;
}

/** Something creatureId could do in the middle of someone's action. */
export type Offer = SecondChanceOffer | HeroicEffortOffer | OpportunityOffer;

/** Whether to use it. Asked in the middle of an action, so it has to answer right away. */
export type Decide = (offer: Offer) => boolean;

export type ActionResult =
  | { ok: true; state: GameState; events: GameEvent[] }
  | { ok: false; reason: string };
