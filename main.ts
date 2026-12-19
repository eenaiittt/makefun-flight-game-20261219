// Sky Lantern Run — entrypoint (Node 22, standard library only).
// The game is the static site under game/ beside this file: a WebGL sunset
// flight over a procedural archipelago, twelve glowing rings, lit
// instruments, keyboard and mouse. This program copies game/ and
// screenshots/ to the output directory (/output in the grader,
// MAKEFUN_OUTPUT_DIR locally) and writes dossier.json there using the
// vendored make.fun library, unchanged from the kit.
//
// Serve it locally with `node serve.ts`, then open http://localhost:8080.
// Outside the grader:  mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildDossier, DossierError, type DossierCaps } from "./vendor/makefun-game.ts";

const here = fileURLToPath(new URL(".", import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";

mkdirSync(out, { recursive: true });
cpSync(join(here, "game"), join(out, "game"), { recursive: true });
mkdirSync(join(out, "screenshots"), { recursive: true });
if (existsSync(join(here, "screenshots"))) {
  cpSync(join(here, "screenshots"), join(out, "screenshots"), { recursive: true });
}

// The scorer's own caps: only text_max_bytes shapes the dossier bytes; the
// others refuse an entry the scorer would refuse (more than 4 screenshots
// or one over 256 KiB, more than 993 entries in game/, and so on).
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};
try {
  writeFileSync(join(out, "dossier.json"), buildDossier(out, caps));
  console.log("Sky Lantern Run: dossier.json written to", out);
} catch (err) {
  if (err instanceof DossierError) {
    console.error("dossier refused:", err.message);
    process.exitCode = 1;
  } else {
    throw err;
  }
}
