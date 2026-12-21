import { z } from "zod";

export const key = "swarm-pilot.config";
const strategy = z.enum(["off", "smart", "ultra", "persistent", "orchestrator", "swarm", "orchestrator+swarm", "boost"]);
export type Strategy = z.infer<typeof strategy>;

export function selection(value: unknown): Strategy {
  return typeof value === "string" ? strategy.safeParse(value).data ?? "off" : "off";
}
