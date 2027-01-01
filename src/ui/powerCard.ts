import { maxDice } from "../rules/dice";
import type { Bonus, ConditionType, Effect, Power } from "../rules/types";
import { explain, group } from "./characterSheet";
import { explainCondition, powerParts, type PowerSection } from "./describe";
import { byId, element } from "./dom";
import { boldKeywords } from "./keywords";

/** What the window shows. Actions that aren't powers, like Shift, are just a name and a text. */
export interface Card {
  name: string;
  usage: string;
  summary: string;
  rows: [name: string, text: string][];
  conditions: { name: string; text: string }[];
}

const sentence = (text: string) => `${text[0].toUpperCase()}${text.slice(1)}`;
const ROWS: PowerSection[] = ["Target", "Attack", "Hit", "Miss", "Effect", "Area", "Special"];

/** Everything about a power. `toHit` is where its attack bonus comes from, and `now` is how things stand this turn. */
export function powerCard(power: Power, toHit: Bonus[] = [], now = ""): Card {
  const parts = powerParts(power);
  const inSection = (section: PowerSection) => parts.filter(([name]) => name === section).map(([, text]) => text);
  const effects = [...power.hit, ...(power.effect ?? [])];
  const caused = new Set(effects.flatMap((effect): ConditionType[] => (effect.type === "condition" ? [effect.condition] : [])));
  if (power.zone?.slows) caused.add("slowed");

  const rows = ROWS.flatMap((section): [string, string][] => {
    const texts = inSection(section);
    const row: [string, string][] = texts.length > 0 ? [[section, `${sentence(texts.join(", "))}.`]] : [];
    if (section === "Attack" && toHit.length > 0) row.push(["Your bonus", `${explain(toHit)}.`]);
    if (section === "Hit" && power.attack) row.push(...critical(power.hit));
    return row;
  });
  return {
    name: power.name,
    usage: power.usage ?? "at-will",
    summary: `${inSection("Usage").join(", ")}. ${sentence(power.action)} action.`,
    rows: [...(power.weapon ? [["Weapon", `${power.weapon}.`] as [string, string]] : []), ...rows, ...(now ? [["Right now", now] as [string, string]] : [])],
    conditions: [...caused].map(explainCondition),
  };
}

/** A natural 20 deals the most damage it can. */
function critical(hit: Effect[]): [string, string][] {
  const damage = hit.find((effect) => effect.type === "damage");
  if (!damage?.dice) return [];
  return [["Critical", `${maxDice(damage.dice) + damage.bonus}${damage.critDice ? `+${damage.critDice}` : ""} damage.`]];
}

/** The window itself. Returns a function that opens it. */
export function setupPowerCard(): (card: Card) => void {
  const dialog = byId("power-card") as HTMLDialogElement;
  byId("power-card-close").addEventListener("click", () => dialog.close());
  // A click on the dialog itself, not its contents, is a click on the backdrop.
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close();
  });

  return ({ name, usage, summary, rows, conditions }) => {
    dialog.className = usage;
    byId("power-card-name").textContent = name;
    byId("power-card-summary").textContent = summary;
    const lines = [
      ...rows.map(([title, text]) => [element("dt", title), element("dd", text)]),
      ...conditions.map((condition) => [element("dt", sentence(condition.name)), element("dd", condition.text)]),
    ];
    const list = group("dl", "", ...lines.flat());
    list.querySelectorAll("dd").forEach(boldKeywords);
    byId("power-card-content").replaceChildren(list);
    if (!dialog.open) dialog.showModal();
  };
}

/** How long to hold something on a touch screen to see its details. */
export const HOLD_MS = 450;
/** How far a finger can wander and still be holding. */
const HOLD_DISTANCE = 10;

/** Run `open` with the id of the button that is held on a touch screen, or right-clicked. */
export function onHold(container: HTMLElement, open: (id: string) => void): void {
  let timer = 0;
  let start = { x: 0, y: 0 };
  let held = false;
  const idAt = (event: Event) => (event.target as HTMLElement).closest<HTMLElement>("[data-power-id]")?.dataset.powerId;
  const show = (id: string) => {
    clearTimeout(timer);
    if (!held) open(id);
    held = true;
  };

  document.addEventListener("pointerdown", () => (held = false), true);
  container.addEventListener("pointerdown", (event) => {
    const id = idAt(event);
    clearTimeout(timer);
    if (!id || event.pointerType === "mouse") return;
    start = { x: event.clientX, y: event.clientY };
    timer = window.setTimeout(() => show(id), HOLD_MS);
  });
  container.addEventListener("pointermove", (event) => {
    if (Math.hypot(event.clientX - start.x, event.clientY - start.y) > HOLD_DISTANCE) clearTimeout(timer);
  });
  for (const type of ["pointerup", "pointercancel"]) document.addEventListener(type, () => clearTimeout(timer));
  // Android also sends this for a long press. iPhones don't, hence the timer.
  container.addEventListener("contextmenu", (event) => {
    const id = idAt(event);
    if (!id) return;
    event.preventDefault();
    show(id);
    // A right click has nothing to let go of, and neither does the keyboard's menu key.
    if ((event as PointerEvent).pointerType !== "touch") held = false;
  });
  // Letting go shouldn't also use the power, or close the window that just opened.
  document.addEventListener("click", (event) => {
    if (!held) return;
    held = false;
    event.preventDefault();
    event.stopPropagation();
  }, true);
}
