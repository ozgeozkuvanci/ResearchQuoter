import { access, cp, lstat, mkdir, readdir, realpath, rm, writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

const workspaceRoot = resolve(import.meta.dirname, "..");
const webRoot = resolve(workspaceRoot, "apps", "web");
const standaloneRoot = resolve(webRoot, ".next", "standalone");
const targetStaticRoot = resolve(standaloneRoot, "apps", "web", ".next", "static");
const tracedNodeModules = resolve(standaloneRoot, "node_modules");
const packagedNodeModules = resolve(standaloneRoot, "apps", "web", "node_modules");
const desktopVendorRoot = resolve(workspaceRoot, "apps", "desktop", "vendor");
const postgresDownloadRoot = resolve(workspaceRoot, ".desktop-cache", "postgresql");
const postgresPackage = "@embedded-postgres/windows-x64@17.10.0-beta.17";
const postgresTargetRoot = resolve(desktopVendorRoot, "postgresql");
const seedTargetRoot = resolve(desktopVendorRoot, "seed");
const migrationsRoot = resolve(workspaceRoot, "packages", "db", "prisma", "migrations");
// Optional private seed data (a pg_dump file and PDF assets) copied into the installer when present.
const databaseBackup = process.env.RESEARCH_SEED_SQL;
const localAssets = resolve(workspaceRoot, ".local-assets");

async function exists(target) {
  try {
    await access(target);
    return true;
  } catch {
    return false;
  }
}

await rm(targetStaticRoot, { force: true, recursive: true });
await mkdir(targetStaticRoot, { recursive: true });
await cp(resolve(webRoot, ".next", "static"), targetStaticRoot, { recursive: true });
await cp(resolve(webRoot, "public"), resolve(standaloneRoot, "apps", "web", "public"), { recursive: true });

// Next.js links hashed external packages into .next/node_modules; replace those links with real
// copies before the pnpm store they point into is removed, so the installer has no dangling links.
async function materializeLinks(directory) {
  if (!(await exists(directory))) return;
  for (const entry of await readdir(directory)) {
    const entryPath = resolve(directory, entry);
    const stats = await lstat(entryPath);
    if (stats.isSymbolicLink()) {
      const target = await realpath(entryPath);
      await rm(entryPath, { force: true, recursive: true });
      await cp(target, entryPath, { dereference: true, recursive: true });
    } else if (stats.isDirectory() && entry.startsWith("@")) {
      await materializeLinks(entryPath);
    }
  }
}
await materializeLinks(resolve(standaloneRoot, "apps", "web", ".next", "node_modules"));

await rm(packagedNodeModules, { force: true, recursive: true });
await cp(tracedNodeModules, packagedNodeModules, { dereference: true, recursive: true });
await rm(resolve(standaloneRoot, "node_modules"), { force: true, recursive: true });

// POSTGRES_HOME may point at an installed PostgreSQL 17; otherwise download portable Windows binaries once.
async function resolvePostgresSource() {
  if (process.env.POSTGRES_HOME !== undefined) return process.env.POSTGRES_HOME;
  const nativeRoot = resolve(postgresDownloadRoot, "package", "native");
  if (!(await exists(resolve(nativeRoot, "bin", "postgres.exe")))) {
    await rm(postgresDownloadRoot, { force: true, recursive: true });
    await mkdir(postgresDownloadRoot, { recursive: true });
    const npm = process.platform === "win32" ? "npm.cmd" : "npm";
    const tarball = execFileSync(npm, ["pack", postgresPackage, "--silent"], {
      cwd: postgresDownloadRoot,
      encoding: "utf8",
      shell: process.platform === "win32"
    }).trim();
    execFileSync("tar", ["-xzf", tarball], { cwd: postgresDownloadRoot });
  }
  return nativeRoot;
}

const postgresSourceRoot = await resolvePostgresSource();

await Promise.all([
  access(resolve(postgresSourceRoot, "bin", "postgres.exe")),
  access(resolve(postgresSourceRoot, "lib")),
  access(resolve(postgresSourceRoot, "share"))
]);

await rm(desktopVendorRoot, { force: true, recursive: true });
await Promise.all([mkdir(postgresTargetRoot, { recursive: true }), mkdir(seedTargetRoot, { recursive: true })]);
await Promise.all(
  ["bin", "lib", "share"].map((folder) =>
    cp(resolve(postgresSourceRoot, folder), resolve(postgresTargetRoot, folder), { recursive: true })
  )
);
// An empty database made on Windows with these PostgreSQL programs (see
// .github/workflows/pg-template.yml), copied on first start instead of running initdb.
// The installer leaves out empty folders, which PostgreSQL needs, so their names go in folders.json
// and the app recreates them after copying.
const templateRoot = resolve(desktopVendorRoot, "pg-template");
const templateTarball = resolve(workspaceRoot, "apps", "desktop", "redist", "pg-template", "pg-template.tar.gz");
await rm(templateRoot, { recursive: true, force: true });
await mkdir(resolve(templateRoot, "data"), { recursive: true });
execFileSync("tar", ["-xzf", templateTarball, "-C", resolve(templateRoot, "data")]);
const templateFolders = execFileSync("tar", ["-tzf", templateTarball], { encoding: "utf8" })
  .split("\n")
  .filter((entry) => entry.endsWith("/") && entry !== "./")
  .map((entry) => entry.replace(/^\.\//, "").replace(/\/$/, ""));
await writeFile(resolve(templateRoot, "folders.json"), JSON.stringify(templateFolders));
// Stand-in for CMD.EXE that the app gives postgres.exe (see apps/desktop/redist/run-command).
await cp(resolve(workspaceRoot, "apps", "desktop", "redist", "run-command", "run-command.exe"), resolve(postgresTargetRoot, "bin", "run-command.exe"));
// PostgreSQL needs the Visual C++ runtime, which not every Windows PC has installed.
const vcRuntimeRoot = resolve(workspaceRoot, "apps", "desktop", "redist", "vc-runtime");
for (const dll of ["vcruntime140.dll", "vcruntime140_1.dll", "msvcp140.dll"]) {
  await cp(resolve(vcRuntimeRoot, dll), resolve(postgresTargetRoot, "bin", dll));
}
for (const license of ["server_license.txt", "commandlinetools_3rd_party_licenses.txt"]) {
  if (await exists(resolve(postgresSourceRoot, license))) {
    await cp(resolve(postgresSourceRoot, license), resolve(postgresTargetRoot, license));
  }
}
// Every migration ships so an updated app can bring an existing database up to date on start.
for (const entry of await readdir(migrationsRoot, { withFileTypes: true })) {
  if (entry.isDirectory()) {
    await cp(resolve(migrationsRoot, entry.name, "migration.sql"), resolve(seedTargetRoot, "migrations", entry.name, "migration.sql"));
  }
}
if (databaseBackup !== undefined) {
  await cp(databaseBackup, resolve(seedTargetRoot, "database.sql"));
}
if (await exists(localAssets)) {
  await cp(localAssets, resolve(seedTargetRoot, "assets"), { recursive: true });
}
