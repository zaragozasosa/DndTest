import type { HeroPower } from "../../rules/character/types";

/** Every hero can do this once per battle. */
export const secondWind: HeroPower = {
  id: "second-wind",
  name: "Second Wind",
  action: "standard",
  usage: "encounter",
  hit: [{ type: "secondWind" }],
};
