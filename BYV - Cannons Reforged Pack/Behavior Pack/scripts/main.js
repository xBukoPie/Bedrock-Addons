import { system } from "@minecraft/server";

// Keep runtime registration separate from the pure assembly and tuning modules.
// The first milestone intentionally registers no gameplay components yet.
system.run(() => {
  console.warn("[BYV Cannons Reforged] Core initialized; cannon gameplay components are not yet registered.");
});
