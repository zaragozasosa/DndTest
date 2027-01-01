import type { Battle } from "../rules/types";
import { group } from "./characterSheet";
import { byId, element } from "./dom";
import { play } from "./navigation";

type ShowPicture = (battle: Battle, picture: HTMLCanvasElement) => void;

/** The first screen: every fight, in order, and any of them can be picked. `drawPictures` adds a preview of each map. */
export function setupTutorial(battles: Battle[], drawPictures: (show: ShowPicture) => void): void {
  const frames = new Map(battles.map((battle) => [battle.id, element("span", "", "preview")]));
  const fights = battles.map((battle, i) => {
    const heroes = battle.spawns.filter(({ team }) => team === "heroes").map(({ name }) => name);
    const button = group(
      "button", "",
      frames.get(battle.id)!,
      group("strong", "", element("span", `${i + 1}.`, "number"), new Text(` ${battle.name}`)),
      element("span", battle.summary),
      element("span", `Your party: ${heroes.join(", ")}`, "detail"),
    ) as HTMLButtonElement;
    button.type = "button";
    button.addEventListener("click", () => play(battle));
    return group("li", "", button);
  });
  byId("tutorial-fights").replaceChildren(...fights);
  byId("tutorial").hidden = false;
  drawPictures((battle, picture) => {
    picture.setAttribute("aria-hidden", "true"); // the text describes the fight
    frames.get(battle.id)!.append(picture);
  });
}
