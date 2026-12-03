import { readFile } from "node:fs/promises";

import { readAppSettings, writeAppSettings } from "./app-settings";
import { importProjectPackage } from "./project-package";

// On the very first start the program opens a ready-made sample project (an open-access article
// with quotes, paraphrases and a note already taken from it), so a new user sees how it works.
// It is added once only: never again after that, and never on a computer that already has projects.
// The desktop shell points RESEARCH_SAMPLE_PROJECT at the bundled .rwproje file.

let running: Promise<boolean> | null = null;

export function addSampleProjectOnFirstStart(projectCount: number): Promise<boolean> {
  running ??= addOnce(projectCount).finally(() => { running = null; });
  return running;
}

async function addOnce(projectCount: number): Promise<boolean> {
  const settings = await readAppSettings();
  if (settings.sampleProjectOffered === true) return false;
  settings.sampleProjectOffered = true;
  await writeAppSettings(settings);
  const file = process.env.RESEARCH_SAMPLE_PROJECT;
  if (projectCount > 0 || file === undefined) return false;
  try {
    await importProjectPackage(new Uint8Array(await readFile(file)));
    return true;
  } catch {
    // Without the sample the program simply starts empty.
    return false;
  }
}
