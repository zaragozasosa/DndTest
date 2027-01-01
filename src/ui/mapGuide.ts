import type { PictureId } from "../game/mapPictures";
import { group } from "./characterSheet";
import { byId, element } from "./dom";

const ENTRIES: [PictureId, string][] = [
  ["wall", "Wall. Blocks movement and attacks."],
  ["difficult", "Difficult terrain. Each square costs 2 to enter."],
  ["thicket", "Partial concealment. -2 to hit anyone inside, except with area powers."],
  ["healthy", "Enemy with more than half its HP."],
  ["bloodied", "Bloodied enemy. It has half its HP or less."],
  ["dying", "Dying hero, faded and with the letter on its side. Heal them before they fail three death saves, rolled at the end of their turns."],
  ["prone", "Prone creature, with its letter on its side. It gets -2 to attack, is easier to hit in melee, and has to stand up to move."],
  ["marker", "Creature that is marking another one."],
  ["marked", "Marked creature. It gets -2 to attack anyone except whoever marked it."],
  ["safeZone", "Damaging area that only hurts enemies. Your heroes are safe in it."],
  ["dangerousZone", "Damaging area that can hurt your heroes."],
  ["eruption", "An eruption about to go off. Leave before its creator's next turn, or it hurts you."],
  ["crystal", "Crystal. Makes the prophet harder to hit until you destroy it."],
  ["hide", "Hiding spot. Shown while the rogue moves: they could hide here from at least half of the enemies within 5 squares."],
  ["hidden", "Hidden creature. It has combat advantage against enemies that can't see it, and they get -5 to hit it. In a thicket, they have to find it first."],
  ["unaware", "Enemy that can't see the hidden creature. While you choose a move, it means they could be hidden from in that square."],
  ["bones", "Bones of a fallen skeleton. It can be raised again, unless someone stands on them. Radiant damage leaves none."],
];

/** The "?" button, which explains what you see on the map. */
export function setupMapGuide(picture: (id: PictureId) => HTMLCanvasElement): void {
  const dialog = byId("map-guide") as HTMLDialogElement;
  const open = () => {
    if (byId("map-guide-list").childElementCount === 0) {
      byId("map-guide-list").append(...ENTRIES.map(([id, text]) => {
        const image = picture(id);
        image.setAttribute("aria-hidden", "true"); // the text says it all
        return group("li", "", image, element("span", text));
      }));
    }
    dialog.showModal();
  };

  byId("map-help").addEventListener("click", open);
  byId("map-guide-close").addEventListener("click", () => dialog.close());
  // A click on the dialog itself, not its contents, is a click on the backdrop.
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key !== "?" || event.repeat) return;
    if (dialog.open) dialog.close();
    else if (!document.querySelector("dialog[open]")) open();
  });
}
