import { getWinner } from "../rules/creatures";
import type { BattleStore } from "../store";
import { byId } from "./dom";

const TABS = ["actions", "order", "log"] as const;
type Tab = (typeof TABS)[number];

/** On phones, the actions, the turn order and the log take turns in the same space. Elsewhere, style.css shows them all. */
export function setupTabs(store: BattleStore): void {
  const buttons = new Map(TABS.map((tab) => [tab, byId(`tab-${tab}`)]));
  const open = (tab: Tab) => {
    document.body.dataset.tab = tab;
    for (const [id, button] of buttons) button.setAttribute("aria-pressed", String(id === tab));
    if (tab !== "log") return;
    buttons.get("log")!.classList.remove("news");
    const log = byId("log");
    log.scrollTop = log.scrollHeight;
  };
  for (const [tab, button] of buttons) button.addEventListener("click", () => open(tab));

  store.subscribe((events) => {
    if (events.length === 0) return;
    if (document.body.dataset.tab !== "log") buttons.get("log")!.classList.add("news");
    if (getWinner(store.state)) open("log");
  });
  open("actions");
}
