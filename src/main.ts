import * as Phaser from "phaser";
import { battles } from "./data/battles";
import { heroOptions } from "./data/heroes/options";
import { statBlocksWith } from "./data/statBlocks";
import { BattleScene } from "./game/BattleScene";
import type { Hero } from "./rules/character/types";
import { startBattle } from "./rules/combat/turns";
import { getCreature } from "./rules/creatures";
import { BattleStore } from "./store";
import "./style.css";
import { battleFromAddress, setupBattlePicker } from "./ui/battlePicker";
import { setupCharacterSheet } from "./ui/characterSheet";
import { setupCombatLog } from "./ui/combatLog";
import { setupDecision } from "./ui/decision";
import { byId } from "./ui/dom";
import { setupMonsterSheet } from "./ui/monsterSheet";
import { lockHeroes } from "./ui/partySave";
import { setupParty } from "./ui/partySetup";
import { setupSidebar } from "./ui/sidebar";

const battle = battleFromAddress(battles);
setupParty(heroOptions, battles, battle, begin);

function begin(heroes: Record<string, Hero>): void {
  const statBlocks = statBlocksWith(heroes);
  // Use a fixed number instead of Date.now() to replay the same dice every time.
  const { state, events } = startBattle(statBlocks, battle.map, battle.spawns, Date.now() | 0);
  const store = new BattleStore(statBlocks, state);

  const openHero = setupCharacterSheet(store, heroes);
  const openMonster = setupMonsterSheet(store);
  setupSidebar(store, (id) => (getCreature(store.state, id).team === "heroes" ? openHero(id) : openMonster(id)));
  setupCombatLog(store, events);
  setupDecision(store);
  setupBattlePicker(store, battles, battle);
  store.subscribe((events) => {
    if (events.some((event) => event.type === "battleEnded")) lockHeroes(Object.keys(heroes));
  });

  // Fill the panel, using every pixel of high-resolution screens. style.css stretches the canvas to fit.
  const panel = byId("map");
  const size = () => ({
    width: Math.max(1, Math.round(panel.clientWidth * window.devicePixelRatio)),
    height: Math.max(1, Math.round(panel.clientHeight * window.devicePixelRatio)),
  });
  new Phaser.Game({
    type: Phaser.AUTO,
    parent: "map",
    ...size(),
    backgroundColor: "#171a21",
    scale: { mode: Phaser.Scale.NONE },
    callbacks: {
      postBoot: (game) =>
        new ResizeObserver(() => {
          const { width, height } = size();
          game.scale.resize(width, height);
        }).observe(panel),
    },
    scene: new BattleScene(store),
  });
}
