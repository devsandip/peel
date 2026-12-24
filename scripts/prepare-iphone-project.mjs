import { existsSync, mkdtempSync, renameSync } from "node:fs";
import { join } from "node:path";

// Tauri keeps an existing recipe even when a different configuration is passed.
// Preserve it before initialization so the generator can apply this build's identity.
export function preserveGeneratedIphoneRecipe(apple) {
  const recipe = join(apple, "project.yml");
  if (!existsSync(recipe)) return;
  const backup = mkdtempSync(join(apple, ".recipe-backup-"));
  renameSync(recipe, join(backup, "project.yml"));
}
