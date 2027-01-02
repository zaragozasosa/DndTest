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
    if (tab === "order") showTurn();
    if (tab !== "log") return;
    buttons.get("log")!.classList.remove("news");
    const log = byId("log");
    log.scrollTop = log.scrollHeight;
  };
  /** Scroll the turn order to whoever is acting, with whoever acted just before above them. */
  const showTurn = () => {
    const current = document.querySelector<HTMLElement>("#turn-order [aria-current]");
    if (!current) return;
    const order = byId("order");
    order.scrollTop += current.getBoundingClientRect().top - order.getBoundingClientRect().top - current.offsetHeight - 5;
  };
  for (const [tab, button] of buttons) button.addEventListener("click", () => open(tab));

  let delaying = false;
  store.subscribe((events) => {
    // Who to wait for is chosen in the turn order.
    if (delaying !== (store.selection === "delay")) {
      delaying = !delaying;
      open(delaying ? "order" : "actions");
    }
    if (events.length === 0) return;
    if (document.body.dataset.tab !== "log") buttons.get("log")!.classList.add("news");
    if (events.some(({ type }) => type === "turnStarted")) showTurn();
    if (getWinner(store.state)) open("log");
  });
  open("actions");
}
