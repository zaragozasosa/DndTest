# DND

A single-player, turn-based tactics game for the browser, using D&D 4e-style rules.
TypeScript, Phaser and Vite. There is no backend, and only the party is saved, in the browser.

## Commands

| Command | What it does |
|---|---|
| `npm install` | Install dependencies (first time only) |
| `npm run dev` | Start the game at http://localhost:5173 with live reload |
| `npm test` | Run the rules tests |
| `npm run build` | Type-check and build a static site into `dist/` |

Every push to `main` also publishes the game to GitHub Pages: https://zaragozasosa.github.io/DndTest/

## Layout

```
src/rules/            Game rules. Plain TypeScript: must not import Phaser or touch the DOM.
  combat/             One battle: engine.ts carries out actions, legal.ts says what is allowed.
  character/          Turns a character's abilities, class and gear into a stat block.
  ai.ts               Plays the monsters.
src/data/             Heroes, classes, races, feats, gear, monsters and battles.
src/game/             Phaser scene that draws the map and tokens, and the camera (zoom and scrolling).
src/ui/               HTML: sidebar, combat log and character sheet.
src/store.ts          Holds the current state and connects the rules to the UI.
tests/                Tests for the rules, AI and heroes.
docs/feats.md         Feats that would suit these heroes, and which ones are in the game.
```

The UI sends an action to `applyAction`, which returns a new state plus a list of
events. The scene animates the events, and the combat log lists them. State is plain
JSON data, so saving can be added later without restructuring.

## Heroes and monsters

Combat only knows stat blocks, which never change during a battle. A `Creature` in
the battle state stores what does change (HP, position, actions left) plus the id of
its stat block.

- **Monsters** have their final numbers written in `src/data/monsters/`. To add one,
  write a stat block there and a spawn in one of the battles.
- **Battles** in `src/data/battles/` are a map and a list of who starts where. Add new
  ones to the list in `index.ts`, in the order they are played.
- **Heroes** in `src/data/heroes/` list only choices: abilities, race, background, class, gear, feats
  and powers. `buildHero` works out the numbers and where each one comes from, which is
  what the character sheet shows.

Powers are data: a target, an attack and a list of effects. To add a new kind of
effect, extend `Effect` in `src/rules/types.ts` and handle it in
`src/rules/combat/effects.ts`.

Bonuses follow the 4e stacking rules, in `src/rules/bonuses.ts`: the highest of each type, plus every untyped
one. `attackBonus`, `damageBonus` and `defenseOf` list what applies in combat, and `buildHero` lists what is always on.
The two are stacked separately, so a typed bonus that is always on would still add to one of the same type that only
applies sometimes. Nothing in the game does that yet.

The game opens on the Tutorial screen, which lists the four fights in `src/data/battles/index.ts`. `?battle=crypt` in the
address goes straight to one. The party screen before each battle sums up each hero. Its Edit button changes a hero's ability scores (22-point buy), main weapon, at-will
powers and feats.
What each hero can pick is in `src/data/heroes/options.ts`, and the rules for it are in
`src/rules/character/choices.ts`. The hero files are the defaults. Heroes can be changed before every battle. The browser
remembers the choices in `localStorage`, but not battles.

## Working now

- Square grid with walls and difficult terrain (`~`, costs 2 squares)
- Thickets (`*`) give concealment: -2 to melee and ranged attacks on whoever stands inside. Areas ignore it
- Moves can be taken in parts, up to your speed. Any other action ends the move, except a free one (action points).
  A second move with the standard action has its own button
- Movement: diagonals cost 1, no cutting wall corners, pass through allies but not enemies
- Initiative, turn order, and standard/move/minor actions (a standard can be spent on a second move)
- Melee and ranged attacks against AC, Fortitude, Reflex or Will; walls block them
- Natural 1 misses, natural 20 hits, and criticals deal maximum damage
- HP, bloodied, defeat, and winning or losing the battle
- Opportunity attacks: leaving a square next to an enemy, or shooting beside one, gives it a free melee attack
- Cover, by the book: from the attacker's best corner, 1 or 2 blocked corners of the target give -2 to hit, and 3 or 4
  give -5. Walls block, and so do other enemies against ranged attacks. Areas measure it from their center
- Shifting: 1 square without provoking, but not into difficult terrain
- At-will, encounter and daily powers, and Second Wind once per battle
- The party shares one daily power and one action point per battle, whoever uses them. This is our own rule: by the
  book, each hero has their own. The amounts are in `src/rules/combat/turns.ts`
- An action point gives one extra standard action, and can be spent at any time in your turn
- Charge (fighter, rogue and cleric): a standard action to run 2 or more squares, up to your speed, each one closer to the target, and make a
  melee basic attack with +1. Nothing else can be done afterwards, except spending an action point. It is a power with `charge: true`,
  added in `src/rules/character/buildHero.ts` for classes with `canCharge`. By the book anyone can charge, and it also works with bull rush
- Heroes hold one weapon at a time, and switching takes a minor action. With a ranged weapon out they can't make
  opportunity attacks or help flank. By the book, a swap costs more, and they could still punch
- Monster knowledge: when a battle starts, every hero rolls once for each kind of monster, and the best
  roll counts. A monster can allow several skills, and each hero uses their best one. 15 tells you what it is, 20 its powers, and 25 its weaknesses and resistances. A natural 20 tells you all of that (our own rule). No check gives its defenses.
  Each hero has a fixed background (`src/data/backgrounds.ts`) that helps with a skill. The fighter's rerolls Nature checks below 15 by itself. You also
  learn powers when they are used, and your hits and misses narrow its defenses down ("12 to 14"). Click a monster in the turn order to see it all.
  Without the 20, a power you have seen only shows its range, damage type and effects. Attack bonuses and
  HP are never shown, only whether they are bloodied. The code is in `src/rules/knowledge.ts`
- Damage types, weaknesses and resistances: `vulnerable` adds to every damage of that type, zones included, and `resist`
  takes off. Weapons deal untyped damage. A check of 25 shows them, and so does seeing one at work. Radiant damage also
  leaves no bones behind (our own rule)
- Hazards are zones that belong to nobody, like the braziers in the Goblin hideout. Each battle lists its own
- Hide (`src/rules/combat/hiding.ts`): a free action for the rogue, right after a move, that gives up the squares left. It needs superior cover or to be out of
  sight, and has -5 after moving more than 2 squares. With Cunning Sneak, any wall or thicket in the way is enough after ending 3 squares away, with no -5.
  The button comes first when it can be used, and otherwise says what is missing.
  While choosing a move, a crossed-out eye marks the squares that could hide them from at least half of the enemies within 5 squares.
  A hidden hero has a dashed outline, and the enemies that can't see them have a crossed-out eye.
  They hide from each enemy separately, with one Stealth roll against 13, or 15 for
  bosses (`perception`, our own numbers).
  Behind a wall, enemies still know which square the hero is in, and just walk around it (our own simplification). In a thicket they
  can't target the hero. Each one that could attack them this turn rolls Perception against that Stealth roll, with a minor action. If it finds
  nothing, it attacks someone else, uses an area attack where the hero hid, or walks there. Walking into the hero finds them too.
  A hidden hero gets to choose whether to make an opportunity attack, once per turn, because it gives them away
- Goblin Tactics: a goblin shifts 1 square when a melee attack misses it, to get away or to flank, once per round
- The prophet's ritual, the last fight. A check with Arcana or Dungeoneering can also give you the weaknesses of its crystals. The prophet is an elite, with two standard actions per turn. Each crystal adds +2 to his
  defenses until it's destroyed (crystals are spawned with `object: true`). His eruptions go off at the start of his next turn, and once
  bloodied he turns into another stat block (`transforms`, in `src/rules/combat/transform.ts`; the heroes still standing check their knowledge again)
- The crypt: skeletons leave bones, which the necromancer raises with a minor action unless someone stands on them. The
  guards mark whoever they hit, and get +2 AC next to each other (Shield Wall)
- Heroic Effort, the fighter's default human bonus: +4 to an attack that missed, once per battle. Like Second Chance, the game
  stops to ask you. A third at-will can be chosen instead on the party screen
- Melee basic attacks for every hero, and ranged ones for the fighter (handaxe) and rogue (hand crossbow)
- Area attacks (blasts), and powers that do something on a miss
- Minions, which go down on any hit
- Four battles: an ambush by cultists, a goblin boss who gives nearby goblins +2 to hit, a crypt where a necromancer raises skeletons,
  and the prophet's ritual. An older one, the kobold lair, is still in `src/data/battles`, but not in the game
- Character sheet (view only): right-click a token on the map (or hold it on a touch screen), click a name in the turn order, or press C
- The fighter: Combat Challenge (marking), Combat Superiority, Cleave, Tide of Iron, Steel Serpent Strike
- Combat advantage (+2 to hit) from flanking, dazed targets and First Strike, for both sides
- The rogue, a halfling: Sneak Attack, First Strike, Artful Dodger or Cunning Sneak, and Weapon Talent or Sharpshooter Talent (both chosen on the party screen), Sly Flourish, Deft Strike, Dazing Strike
- Second Chance: when a monster hits the halfling, the game asks whether to make it roll again. The rules can't stop
  halfway through an action, so `BattleStore` asks first and then runs the same action again with the answer
- Feats: Toughness and Weapon Focus for the fighter, Backstabber for the rogue,
  Battle Healer for the cleric, Unarmored Agility for the wizard. Shield Push, Action Surge, Heavy Blade Expertise and Light Blade Expertise are ready to use too
- At-wills to choose instead of the default ones: Footwork Lure, Reaping Strike, Sure Strike, Piercing Strike, Riposte Strike, Lance of Faith,
  Sacred Flame
- Encounter powers to choose instead of the default ones: Hack and Hew (invigorating), King's Castle, Cause Fear
- Temporary HP
- Phones have their own layout: tabs for the actions, turn order and log, and a second tap to confirm moves and attacks
- A list of changes from 4e (`src/ui/houseRules.ts`) opens in the first fight, and from the "?" button after that. Keep it up to date when a
  rule changes. Enemies wait while any window is open
- Power details: right-click an action, or hold it on a touch screen
- Map zoom: mouse wheel, pinching or buttons. On phones, the map fills half the screen and starts zoomed in. Drag or use the arrow keys to move around. When zoomed in, the view follows
  the action if it is off screen
- The wizard, an eladrin who joins for the last fight: Freezing Burst, Arc Lightning, Grasping Shadows,
  Fountain of Flame, Fey Step (teleport). Scorching Burst and Thunderwave can be chosen instead
- Areas at a distance, which can hit allies, and zones that hurt whoever enters them
- Slides, where the player picks the square after the attack
- The cleric, a dwarf who joins for the crypt with a warhammer. The greatspear (reach 2) needs the Weapon Proficiency feat. Pick Battle
  Cleric's Lore or Healer's Lore, and Healing Strike or Cause Fear, on the party screen. Healing Word, Righteous Brand, Priest's Shield,
  Turn Undead, Beacon of Hope

A hero at 0 HP is dying, and makes a death save at the end of each of their turns: below 10 fails, and the third failure in a battle
kills. A 20, or any healing, wakes them up, still prone. Standing up takes a move action. The battle is lost once no hero is standing.

Saving throws (`src/rules/combat/saves.ts`) end effects marked `saveEnds`: 10 or more on a d20, at the end of each turn. So far that is only
ongoing damage, which hurts at the start of each turn. The cult slinger's Whispering Stone causes it.

Heroes can delay before doing anything else (`src/rules/combat/delay.ts`): they pick someone who acts later this round and go right after
them, for the rest of the fight. Effects follow the book: what helps them ends at once, and what hurts them stays until they have acted.

Moves can be undone if nothing reacted to them and the hero hasn't done anything else since. On touch screens, the first tap
on a square shows the path and the second one moves.

Simplified for now: HP never goes below 0, monsters leave dying heroes alone, nobody crawls or drops prone on purpose, and there is no Heal check to
stabilize them. There is no long range. Sneak Attack is used on the first hit that allows it.
Opportunity attacks and Combat Challenge are always taken automatically, using the attack marked `basic: true` in the stat block. Cleave
picks the weakest other enemy, and Tide of Iron pushes as straight as it can and
always follows. Healing Strike heals whoever is worst hurt, Righteous Brand
helps the ally closest to the target, and Priest's Shield covers the weakest ally next to the cleric. Healing surges aren't counted. Heroes have all 17 skills, but only the four for monster knowledge do anything.

## Monster AI

You play the heroes, and `chooseAction` in `src/rules/ai.ts` plays the monsters.
It picks one action at a time and goes through the same legality checks as you do.
Monsters prefer the attack that removes the biggest share of a target's remaining
HP, move to flank when they can, weigh that against marks and any free attacks they
would provoke, use thickets when it costs them little, and close in when out of range.

## Next

1. Choices in the middle of an action, such as whether to take a free attack
2. More content, then saves
