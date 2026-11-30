// The single definition of what ships in the deploy artifact.
//
// scripts/build-web.mjs copies exactly these entries into the artifact directory,
// and test/artifact.test.js asserts package.json "files" agrees with them.
// The lists used to live in both files as two literals that had already
// drifted once (deploy/ packaged by the build but missing from "files", so
// `npm publish` and `npm run build` produced different artifacts). One module,
// two importers — a third copy is one too many.
export const ARTIFACT_DIRECTORIES = ['src', 'public', 'scripts', 'supabase', 'cloudflare', 'deploy'];
export const ARTIFACT_FILES = ['package.json', 'package-lock.json', '.env.example', 'README.md', 'render.yaml', 'Dockerfile', 'metrics-slo.json', 'metrics-postmortem.json'];

// Where the artifact is written, in one place.
//
// The path was spelled out in the build, in scripts/check-publish-output.mjs and in
// the build report. Three literals for one directory means a rename has to be
// remembered in three files, and the one that is missed reads an empty directory
// and reports it clean. deploy/deploy.sh still spells it out because shell cannot
// import this module; test/deploy-gate.test.js is what keeps the two in step.
export const ARTIFACT_ROOT = 'publish-output';
export const ARTIFACT_SUBDIR = 'node';
export const ARTIFACT_PATH = `${ARTIFACT_ROOT}/${ARTIFACT_SUBDIR}`;

// Entries that must never ship even when they sit inside an artifact directory.
// `cp -r cloudflare/` copies `.wrangler/tmp` (tool scratch + sourcemap of the
// Worker) and any `.gbuildcache`/`.log` a run left behind. The build prunes
// these after copy and deploy.sh refuses them as defense in depth.
export const ARTIFACT_EXCLUDE_DIRS = ['.wrangler', '.gbuildcache', '.tmp-audit-dead-label', 'node_modules'];
export const ARTIFACT_EXCLUDE_SUFFIXES = ['.log', '.pid', '.tmp'];

import { readdir, stat } from 'node:fs/promises';
import path from 'node:path';

const KB = 1024;

async function sumFiles(dir, match = () => true) {
  let bytes = 0;
  let count = 0;
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return { bytes: 0, count: 0 };
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      const nested = await sumFiles(full, match);
      bytes += nested.bytes;
      count += nested.count;
    } else if (entry.isFile() && match(full, entry.name)) {
      try {
        bytes += (await stat(full)).size;
        count += 1;
      } catch {
        // A file that disappeared between readdir and stat is not a budget.
      }
    }
  }
  return { bytes, count };
}

/**
 * Measure committed/left-behind artifacts in KiB. Nothing here assumes a value:
 * a missing directory is zero, a present one is read from disk.
 *
 * @param {string} root project root
 */
export async function measureArtifactBytes(root) {
  const release = await sumFiles(path.join(root, 'release'));
  const lighthouse = await sumFiles(
    path.join(root, 'build-reports'),
    (_full, name) => /^lh-.*\.json$/.test(name),
  );
  const publicDir = await sumFiles(path.join(root, 'public'));
  const srcDir = await sumFiles(path.join(root, 'src'));
  const assetsDir = await sumFiles(path.join(root, 'assets'));
  return {
    releaseTrackedKB: Number((release.bytes / KB).toFixed(1)),
    releaseFiles: release.count,
    lighthouseJsonTrackedKB: Number((lighthouse.bytes / KB).toFixed(1)),
    lighthouseFiles: lighthouse.count,
    shippedAssetsKB: Number(((publicDir.bytes + srcDir.bytes + assetsDir.bytes) / KB).toFixed(1)),
  };
}

/**
 * Compare measured bytes with the declared budget. Returns violations instead
 * of throwing so a caller can log every over-budget group in one run.
 */
export function checkArtifactBudget(measured, budget) {
  const violations = [];
  for (const [key, limit] of Object.entries(budget || {})) {
    const actual = measured?.[key];
    if (typeof actual !== 'number' || !Number.isFinite(Number(limit))) continue;
    if (actual > Number(limit)) {
      violations.push({ key, actualKB: actual, limitKB: Number(limit) });
    }
  }
  return { ok: violations.length === 0, violations };
}
