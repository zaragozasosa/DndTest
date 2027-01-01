import * as Phaser from "phaser";
import { battles } from "./data/battles";
import { heroOptions } from "./data/heroes/options";
import { statBlocksWith } from "./data/statBlocks";
import { BattleScene } from "./game/BattleScene";
import { battlePictures, mapPicture } from "./game/mapPictures";
import type { Hero } from "./rules/character/types";
import { startBattle } from "./rules/combat/turns";
import { getCreature } from "./rules/creatures";
import type { Battle } from "./rules/types";
import { BattleStore } from "./store";
import "./style.css";
import { setupCharacterSheet } from "./ui/characterSheet";
import { setupCombatLog } from "./ui/combatLog";
import { setupDecision } from "./ui/decision";
import { byId } from "./ui/dom";
import { setupMapGuide } from "./ui/mapGuide";
import { setupMonsterSheet } from "./ui/monsterSheet";
import { battleFromAddress, setupNavigation } from "./ui/navigation";
import { lockHeroes, locksOnLoad } from "./ui/partySave";
import { setupParty } from "./ui/partySetup";
import { setupSidebar } from "./ui/sidebar";
import { setupTabs } from "./ui/tabs";
import { setupTutorial } from "./ui/tutorial";

const battle = battleFromAddress(battles);
if (battle) {
  setupParty(heroOptions, battle, (heroes) => begin(battle, heroes));
} else {
  locksOnLoad();
  setupTutorial(battles, (show) => battlePictures(battles, show));
}

function begin(battle: Battle, heroes: Record<string, Hero>): void {
  const statBlocks = statBlocksWith(heroes);
  // Use a fixed number instead of Date.now() to replay the same dice every time.
  const { state, events } = startBattle(statBlocks, battle.map, battle.spawns, Date.now() | 0, battle.hazards);
  const store = new BattleStore(statBlocks, state);

  const openHero = setupCharacterSheet(store, heroes);
  const openMonster = setupMonsterSheet(store);
  const openSheet = (id: string) => (getCreature(store.state, id).team === "heroes" ? openHero(id) : openMonster(id));
  setupSidebar(store, heroes, openSheet);
  setupCombatLog(store, events);
  setupTabs(store);
  setupDecision(store);
  setupNavigation(store, battles, battle);
  store.subscribe((events) => {
    if (events.some((event) => event.type === "battleEnded")) lockHeroes(Object.keys(heroes));
  });

  // Fill the panel, using every pixel of high-resolution screens. style.css stretches the canvas to fit.
  const panel = byId("map");
  const size = () => ({
    width: Math.max(1, Math.round(panel.clientWidth * window.devicePixelRatio)),
    height: Math.max(1, Math.round(panel.clientHeight * window.devicePixelRatio)),
  });
  const scene = new BattleScene(store, openSheet);
  setupMapGuide((id) => mapPicture(scene, id));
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
    scene,
  });
}
