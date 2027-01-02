import { group } from "./characterSheet";
import { byId, element } from "./dom";

const KEY = "dnd-house-rules-seen";

/** What someone who knows 4e wouldn't expect. Keep it short: README.md has the whole story. */
const RULES: [title: string, text: string][] = [
  ["Daily powers and action points", "The whole party shares one of each per fight."],
  ["Healing surges", "Not counted. Only the healing powers themselves run out."],
  ["Knowledge checks", "Rolled automatically at the start of the fight, and again if an enemy transforms. Right-click an enemy, or hold it on a phone, to see what you found out."],
  ["Hiding", "Only the rogue can hide. Enemies only search for you in thickets: behind a wall, they know which square you are in. Moving more than 2 squares gives you away, but you can try to hide again."],
  ["Switching weapons", "Takes a single minor action."],
  ["Automatic", "Opportunity attacks, Combat Challenge and Sneak Attack are used for you. Only a hidden rogue gets to choose whether to make an opportunity attack."],
  ["Charge", "Only for the fighter, the rogue and the cleric. Enemies don't charge."],
  ["Delaying", "You choose who to wait for when you delay, out of whoever acts later in the same round."],
  ["Dying", "HP stops at 0, and enemies leave dying heroes alone."],
  ["Not in the game", "Extra saving throws, long range, bull rush, grab, aid another, total defense and ready."],
];

function wasSeen(): boolean {
  try {
    return localStorage.getItem(KEY) !== null;
  } catch {
    return false;
  }
}

/** The list of changes from 4e. It opens by itself in the first fight, and from the "?" guide after that. */
export function setupHouseRules(): void {
  const dialog = byId("house-rules") as HTMLDialogElement;
  byId("house-rules-list").replaceChildren(...RULES.map(([title, text]) => group("li", "", element("strong", title), element("p", text))));
  byId("house-rules-close").addEventListener("click", () => dialog.close());
  dialog.addEventListener("close", () => {
    try {
      localStorage.setItem(KEY, "yes");
    } catch {
      // It will just show up again next time.
    }
  });
  byId("open-house-rules").addEventListener("click", () => {
    (byId("map-guide") as HTMLDialogElement).close();
    dialog.showModal();
  });
  if (!wasSeen()) dialog.showModal();
}
