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
- **Heroes** in `src/data/heroes/` list only choices: abilities, race, class, gear, feats
  and powers. `buildHero` works out the numbers and where each one comes from, which is
  what the character sheet shows.

Powers are data: a target, an attack and a list of effects. To add a new kind of
effect, extend `Effect` in `src/rules/types.ts` and handle it in
`src/rules/combat/effects.ts`.

Bonuses follow the 4e stacking rules, in `src/rules/bonuses.ts`: the highest of each type, plus every untyped
one. `attackBonus`, `damageBonus` and `defenseOf` list what applies in combat, and `buildHero` lists what is always on.
The two are stacked separately, so a typed bonus that is always on would still add to one of the same type that only
applies sometimes. Nothing in the game does that yet.

The party screen before each battle changes a hero's ability scores (22-point buy), main weapon, at-will
powers and feats.
What each hero can pick is in `src/data/heroes/options.ts`, and the rules for it are in
`src/rules/character/choices.ts`. The hero files are the defaults. Heroes who finish a battle, won or lost,
are locked until you choose "Rebuild party" or start the game again by opening or refreshing the page. The browser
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
- Shifting: 1 square without provoking, but not into difficult terrain
- At-will, encounter and daily powers, and Second Wind once per battle
- The party shares one daily power and one action point per battle, whoever uses them. This is our own rule: by the
  book, each hero has their own. The amounts are in `src/rules/combat/turns.ts`
- An action point gives one extra standard action, and can be spent at any time in your turn
- Heroes hold one weapon at a time, and switching takes a minor action. With a ranged weapon out they can't make
  opportunity attacks or help flank. By the book, a swap costs more, and they could still punch
- Monster knowledge: when a battle starts, every hero rolls Arcana, Dungeoneering, Nature or Religion for each kind of
  monster, and the best roll counts. 15 tells you what it is, and 20 its powers and (our own rule) defenses. You also
  learn powers when they are used, and your hits and misses narrow its defenses down ("12 to 14"). Click a monster in the turn order to see it all.
  Monsters' HP is never shown, only whether they are bloodied. The code is in `src/rules/knowledge.ts`
- Heroic Effort, which a human can take on the party screen instead of a third at-will: +4 to an attack that missed, once
  per battle. Like Second Chance, the game stops to ask you
- Melee basic attacks for every hero, and ranged ones for the fighter (handaxe) and rogue (hand crossbow)
- Area attacks (blasts), and powers that do something on a miss
- Minions, which go down on any hit
- Four battles: an ambush by cultists, a goblin boss who gives nearby goblins +2 to hit, a crypt of undead,
  and an open kobold lair with lots of minions
- Character sheet (view only): click a hero in the turn order, or press C
- The fighter: Combat Challenge (marking), Combat Superiority, Cleave, Tide of Iron, Footwork Lure, Steel Serpent Strike
- Combat advantage (+2 to hit) from flanking, dazed targets and First Strike, for both sides
- The rogue, a halfling: Sneak Attack, First Strike, Artful Dodger, Sly Flourish, Deft Strike, Dazing Strike
- Second Chance: when a monster hits the halfling, the game asks whether to make it roll again. The rules can't stop
  halfway through an action, so `BattleStore` asks first and then runs the same action again with the answer
- Feats: Shield Push and Action Surge for the fighter, Backstabber for the rogue,
  Toughness for the cleric. Weapon Focus, Heavy Blade Expertise and Light Blade Expertise are ready to use too
- At-wills to choose instead of the default ones: Reaping Strike, Sure Strike, Piercing Strike, Riposte Strike, Lance of Faith,
  Sacred Flame
- Temporary HP
- Map zoom: mouse wheel or buttons. Drag or use the arrow keys to move around. When zoomed in, the view follows
  the action if it is off screen
- The wizard, an eladrin who joins for the kobold lair: Freezing Burst, Arc Lightning, Grasping Shadows,
  Fountain of Flame, Fey Step (teleport). Scorching Burst and Thunderwave can be chosen instead
- Areas at a distance, which can hit allies, and zones that hurt whoever enters them
- Slides, where the player picks the square after the attack
- The cleric, a shield dwarf who joins for the crypt: Healing Word, Healer's Lore, Righteous Brand, Priest's Shield,
  Healing Strike, Turn Undead, Beacon of Hope

Simplified for now: heroes are defeated at 0 HP (no death saves, and healing can't bring them back), and there is no
cover or long range. Sneak Attack is used on the first hit that allows it.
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
