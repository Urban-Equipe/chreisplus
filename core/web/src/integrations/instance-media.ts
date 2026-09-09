import { cpSync, existsSync, rmSync } from "node:fs";
import { join } from "node:path";

/** Copy the selected instance's canonical images into the Astro public dir. */
export function syncInstanceMedia(
  instanceDir: string,
  publicDir: string,
): void {
  const publicBilderDir = join(publicDir, "bilder");
  rmSync(publicBilderDir, { recursive: true, force: true });

  const sourceBilderDir = join(instanceDir, "data/bilder");
  if (existsSync(sourceBilderDir)) {
    cpSync(sourceBilderDir, publicBilderDir, { recursive: true });
  }
}
