import { spawn, spawnSync } from "node:child_process";
import { appendFileSync, closeSync, createWriteStream, openSync, readFileSync, watchFile, writeFileSync } from "node:fs";
import { access, appendFile, cp, mkdir, readdir, readFile, rename } from "node:fs/promises";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import path from "node:path";

import { app, BrowserWindow, dialog, Menu, nativeTheme, screen, session, shell } from "electron";

import { startAutomaticUpdates } from "./updater.mjs";

let mainWindow;
let nextServer;
let applicationOrigin;
let managedDatabaseRoot;
let managedDatabaseControl;
let managedDatabaseStarted = false;
let desktopBootstrapLog;

// The internal name stays "Research Workspace": it names the data folder (%APPDATA%\\Research Workspace)
// that existing installs keep using. The name people see is "Cite & Write".
app.setName("Research Workspace");
if (process.env.RESEARCH_DESKTOP_USER_DATA !== undefined) {
  app.setPath("userData", process.env.RESEARCH_DESKTOP_USER_DATA);
}

const hasSingleInstanceLock = app.requestSingleInstanceLock();

if (!hasSingleInstanceLock) {
  app.quit();
}

// The page's saved state (open project, PDF page, zoom) is kept per address, so the app asks for the
// same port every time and only takes another one when something else is already using it.
const preferredApplicationPort = 41837;

async function getApplicationPort() {
  return getFreePort(preferredApplicationPort).catch(() => getFreePort(0));
}

function getFreePort(port) {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.unref();
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => {
      const address = server.address();
      const port = typeof address === "object" && address !== null ? address.port : undefined;
      server.close(() => {
        if (port === undefined) {
          reject(new Error("Could not allocate a local application port."));
          return;
        }
        resolve(port);
      });
    });
  });
}

async function waitForServer(url, timeoutMs = 45_000) {
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeoutMs) {
    if (nextServer?.exitCode !== null && nextServer?.exitCode !== undefined) {
      throw new Error(`The local application server exited with code ${nextServer.exitCode}.`);
    }
    try {
      const response = await fetch(url, { redirect: "manual" });
      if (response.status >= 200 && response.status < 500) {
        return;
      }
    } catch {
      // The local server is still starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error("The local application server did not start in time.");
}

async function pathExists(targetPath) {
  try {
    await access(targetPath);
    return true;
  } catch {
    return false;
  }
}

function runDatabaseCommand(executable, argumentsList, description, allowFailure = false, ignoreOutput = false) {
  if (desktopBootstrapLog !== undefined) {
    appendFileSync(desktopBootstrapLog, `${new Date().toISOString()} start ${description}\n`, "utf8");
  }
  const result = spawnSync(executable, argumentsList, {
    encoding: "utf8",
    env: process.env,
    maxBuffer: 10 * 1024 * 1024,
    stdio: ignoreOutput ? "ignore" : "pipe",
    windowsHide: true
  });
  if (desktopBootstrapLog !== undefined) {
    const output = (result.stderr || result.stdout || result.error?.message || "").trim();
    appendFileSync(
      desktopBootstrapLog,
      `${new Date().toISOString()} finish ${description} status=${String(result.status)} ${output}\n`,
      "utf8"
    );
  }
  if (!allowFailure && (result.status !== 0 || result.error !== undefined)) {
    const details = (result.stderr || result.stdout || result.error?.message || "Unknown database error.").trim();
    throw new Error(`${description}: ${details}`);
  }
  return result;
}

async function seedPdfAssets(assetRoot) {
  const seedAssetRoot = path.join(process.resourcesPath, "seed", "assets");
  if (!(await pathExists(seedAssetRoot))) return;
  const currentAssets = await readdir(assetRoot);
  if (currentAssets.length === 0) {
    await cp(seedAssetRoot, assetRoot, { recursive: true });
  }
}

async function prepareApplicationDatabase(databasePort, psql, seedDatabase, migrationsRoot) {
  // The packaged web server already ships the PostgreSQL driver; reuse it instead of the psql/createdb tools.
  const webModules = createRequire(path.join(process.resourcesPath, "web", "apps", "web", "package.json"));
  const pg = webModules("pg");
  const adminClient = new pg.Client({ host: "127.0.0.1", port: databasePort, user: "postgres", database: "postgres" });
  await adminClient.connect();
  try {
    const existing = await adminClient.query("SELECT 1 FROM pg_database WHERE datname = 'research_workspace'");
    if (existing.rowCount === 0) {
      await adminClient.query("CREATE DATABASE research_workspace");
    }
  } finally {
    await adminClient.end();
  }

  const client = new pg.Client({ host: "127.0.0.1", port: databasePort, user: "postgres", database: "research_workspace" });
  await client.connect();
  try {
    const migrations = (await readdir(migrationsRoot)).sort();
    await client.query('CREATE TABLE IF NOT EXISTS "_desktop_migrations" ("name" TEXT PRIMARY KEY, "appliedAt" TIMESTAMPTZ NOT NULL DEFAULT now())');
    const applied = new Set((await client.query('SELECT "name" FROM "_desktop_migrations"')).rows.map((row) => row.name));

    if (applied.size === 0) {
      const schema = await client.query(
        "SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'AcademicProject'"
      );
      // A full pg_dump seed needs psql for its COPY blocks; it holds the first migration's schema.
      const restoreSeed = schema.rowCount === 0 && (await pathExists(seedDatabase)) && (await pathExists(psql));
      if (restoreSeed) {
        runDatabaseCommand(
          psql,
          ["-h", "127.0.0.1", "-p", String(databasePort), "-U", "postgres", "-d", "research_workspace", "-v", "ON_ERROR_STOP=1", "-f", seedDatabase],
          "The initial research data could not be restored"
        );
      }
      // Databases from versions before migrations were tracked already have the first migration.
      if ((schema.rowCount === 1 || restoreSeed) && migrations[0] !== undefined) {
        await client.query('INSERT INTO "_desktop_migrations" ("name") VALUES ($1)', [migrations[0]]);
        applied.add(migrations[0]);
      }
    }

    for (const name of migrations.filter((candidate) => !applied.has(candidate))) {
      await client.query("BEGIN");
      try {
        await client.query(await readFile(path.join(migrationsRoot, name, "migration.sql"), "utf8"));
        await client.query('INSERT INTO "_desktop_migrations" ("name") VALUES ($1)', [name]);
        await client.query("COMMIT");
      } catch (error) {
        await client.query("ROLLBACK");
        throw new Error(`The database update ${name} could not be applied: ${error instanceof Error ? error.message : String(error)}`, { cause: error });
      }
    }
  } finally {
    await client.end();
  }
}

async function ensureManagedDatabase(userDataRoot, logRoot) {
  desktopBootstrapLog = path.join(logRoot, "desktop-bootstrap.log");
  const databasePort = 55432;
  const postgresBin = path.join(process.resourcesPath, "postgresql", "bin");
  const initDb = path.join(postgresBin, "initdb.exe");
  const pgCtl = path.join(postgresBin, "pg_ctl.exe");
  const postgresExe = path.join(postgresBin, "postgres.exe");
  const templateRoot = path.join(process.resourcesPath, "pg-template");
  const templateCluster = path.join(templateRoot, "data");
  const psql = path.join(postgresBin, "psql.exe");
  const clusterRoot = path.join(userDataRoot, "postgres-data");
  const databaseLog = path.join(logRoot, "postgres.log");
  const seedDatabase = path.join(process.resourcesPath, "seed", "database.sql");
  const migrationsRoot = path.join(process.resourcesPath, "seed", "migrations");
  const isInitialized = await pathExists(path.join(clusterRoot, "PG_VERSION"));

  if (!isInitialized) {
    // A folder left behind by a failed first start is set aside, never deleted.
    if (await pathExists(clusterRoot) && (await readdir(clusterRoot)).length > 0) {
      await rename(clusterRoot, `${clusterRoot}-unused-${Date.now()}`);
    }
    if (await pathExists(path.join(templateCluster, "PG_VERSION"))) {
      // An empty database made with these same PostgreSQL programs when the app was built.
      // initdb is avoided because it runs its helper programs through CMD.EXE, which fails on PCs
      // where CMD prints extra text at startup (an AutoRun setting) or is turned off.
      await cp(templateCluster, clusterRoot, { recursive: true });
      // The installer drops empty folders; PostgreSQL needs them.
      const folders = JSON.parse(await readFile(path.join(templateRoot, "folders.json"), "utf8"));
      for (const folder of folders) await mkdir(path.join(clusterRoot, folder), { recursive: true });
    } else {
      await mkdir(clusterRoot, { recursive: true });
      runDatabaseCommand(
        initDb,
        ["-D", clusterRoot, "-U", "postgres", "-A", "trust", "--encoding=UTF8", "--locale=C"],
        "The local database could not be initialized"
      );
    }
  }

  const status = runDatabaseCommand(pgCtl, ["status", "-D", clusterRoot], "Database status failed", true);
  if (status.status !== 0) {
    // postgres.exe is started directly: pg_ctl starts it through CMD.EXE, which can be turned off
    // by an administrator. pg_ctl (the way earlier versions started it) remains the fallback, also
    // for an app run as administrator, which PostgreSQL refuses but pg_ctl handles.
    try {
      await startPostgresDirectly(postgresExe, clusterRoot, databasePort, databaseLog);
    } catch (error) {
      const started = runDatabaseCommand(
        pgCtl,
        ["start", "-D", clusterRoot, "-l", databaseLog, "-p", postgresExe, "-o", `-p ${databasePort} -h 127.0.0.1`, "-w", "-t", "30"],
        "The local database could not be started",
        true,
        true
      );
      if (started.status !== 0) throw error;
    }
  }
  managedDatabaseStarted = true;

  await prepareApplicationDatabase(databasePort, psql, seedDatabase, migrationsRoot);

  managedDatabaseRoot = clusterRoot;
  managedDatabaseControl = pgCtl;
  return `postgresql://postgres@127.0.0.1:${databasePort}/research_workspace?schema=public`;
}

// Runs postgres.exe itself and waits until it accepts connections. pg_ctl stop still stops it
// (stopping does not go through CMD.EXE).
async function startPostgresDirectly(postgresExe, clusterRoot, databasePort, databaseLog) {
  const log = openSync(databaseLog, "a");
  // At startup postgres.exe runs `postgres -V` through %COMSPEC% (normally CMD.EXE); run-command.exe
  // runs it directly, so PostgreSQL also starts where CMD.EXE is turned off.
  const runCommand = path.join(path.dirname(postgresExe), "run-command.exe");
  const env = { ...process.env };
  if (await pathExists(runCommand)) {
    for (const name of Object.keys(env)) if (name.toUpperCase() === "COMSPEC") delete env[name];
    env.COMSPEC = runCommand;
  }
  const server = spawn(postgresExe, ["-D", clusterRoot, "-p", String(databasePort), "-h", "127.0.0.1"], {
    stdio: ["ignore", log, log],
    windowsHide: true,
    env
  });
  closeSync(log);
  let exited = false;
  server.once("exit", () => { exited = true; });
  server.once("error", () => { exited = true; });
  const webModules = createRequire(path.join(process.resourcesPath, "web", "apps", "web", "package.json"));
  const pg = webModules("pg");
  for (let attempt = 0; attempt < 120 && !exited; attempt += 1) {
    const client = new pg.Client({ host: "127.0.0.1", port: databasePort, user: "postgres", database: "postgres" });
    try {
      await client.connect();
      await client.end();
      return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  }
  if (!exited) server.kill();
  let details = "";
  try {
    details = readFileSync(databaseLog, "utf8").trim().split("\n").slice(-5).join("\n");
  } catch {
    // No log to show.
  }
  throw new Error(`The local database could not be started${details ? `: ${details}` : "."}`);
}

async function startPackagedServer() {
  const port = await getApplicationPort();
  const serverRoot = path.join(process.resourcesPath, "web");
  const serverScript = path.join(serverRoot, "apps", "web", "server.js");
  const userDataRoot = app.getPath("userData");
  const assetRoot = path.join(userDataRoot, "assets");
  const logRoot = path.join(userDataRoot, "logs");
  await Promise.all([mkdir(assetRoot, { recursive: true }), mkdir(logRoot, { recursive: true })]);
  await seedPdfAssets(assetRoot);

  const serverLog = createWriteStream(path.join(logRoot, "server.log"), { flags: "a" });
  const databaseUrl = process.env.DATABASE_URL ?? await ensureManagedDatabase(userDataRoot, logRoot);

  nextServer = spawn(process.execPath, [serverScript], {
    cwd: serverRoot,
    env: {
      ...process.env,
      DATABASE_URL: databaseUrl,
      ELECTRON_RUN_AS_NODE: "1",
      HOSTNAME: "127.0.0.1",
      LOCAL_ASSET_ROOT: assetRoot,
      NODE_ENV: "production",
      PORT: String(port),
      RESEARCH_DESKTOP: "1",
      RESEARCH_SAMPLE_PROJECT: path.join(process.resourcesPath, "sample", "sample-project.rwproje"),
      RESEARCH_SETTINGS_FILE: path.join(userDataRoot, "settings.json"),
      RESEARCH_UPDATE_STATUS_FILE: path.join(userDataRoot, "update-status.json")
    },
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true
  });

  nextServer.stdout.pipe(serverLog, { end: false });
  nextServer.stderr.pipe(serverLog, { end: false });

  const url = `http://127.0.0.1:${port}`;
  await waitForServer(url);
  return url;
}

function isApplicationUrl(url) {
  try {
    return new URL(url).origin === applicationOrigin;
  } catch {
    return false;
  }
}

function windowStateFile() {
  return path.join(app.getPath("userData"), "window-state.json");
}

// The window opens where and how big it was last time.
function readWindowState() {
  try {
    const state = JSON.parse(readFileSync(windowStateFile(), "utf8"));
    const saved = ["x", "y", "width", "height"].every((key) => Number.isInteger(state[key])) ? { x: state.x, y: state.y, width: Math.max(1000, state.width), height: Math.max(700, state.height) } : undefined;
    // A window last seen on a screen that is no longer connected opens at the default place instead.
    const visible = saved !== undefined && screen.getAllDisplays().some(({ workArea }) => saved.x < workArea.x + workArea.width - 100 && saved.x + saved.width > workArea.x + 100 && saved.y >= workArea.y - 10 && saved.y < workArea.y + workArea.height - 100);
    return { bounds: visible ? saved : {}, maximized: state.maximized === true };
  } catch {
    return { bounds: {}, maximized: false };
  }
}

function rememberWindowState(window) {
  const save = () => {
    try {
      writeFileSync(windowStateFile(), JSON.stringify({ ...window.getNormalBounds(), maximized: window.isMaximized() }));
    } catch {
      // Only the window position is lost.
    }
  };
  window.on("close", save);
}

// Starting with Windows is on unless switched off in Ayarlar (settings.json openAtLogin: false).
function applyOpenAtLogin(settingsFile) {
  if (!app.isPackaged || process.platform !== "win32") return;
  let openAtLogin = true;
  try {
    openAtLogin = JSON.parse(readFileSync(settingsFile, "utf8")).openAtLogin !== false;
  } catch {
    // No settings yet: keep the default.
  }
  app.setLoginItemSettings({ openAtLogin });
}

function secureWindowOptions(bounds = {}) {
  return {
    backgroundColor: "#ffffff",
    height: 900,
    // The ❞ logo (build/icon.ico is the same picture for the .exe, shortcuts and installer).
    icon: path.join(import.meta.dirname, "icon.png"),
    minHeight: 700,
    minWidth: 1000,
    show: true,
    title: "Cite & Write",
    width: 1440,
    ...bounds,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true
    }
  };
}

async function createMainWindow() {
  const startUrl = app.isPackaged
    ? await startPackagedServer()
    : process.env.RESEARCH_DESKTOP_URL ?? "http://127.0.0.1:3210";
  applicationOrigin = new URL(startUrl).origin;

  const windowState = readWindowState();
  mainWindow = new BrowserWindow(secureWindowOptions(windowState.bounds));
  if (windowState.maximized) mainWindow.maximize();
  // A touchpad pinch must reach the page as Ctrl + wheel (the writing area zooms its text), not
  // magnify the whole window.
  mainWindow.webContents.setVisualZoomLevelLimits(1, 1).catch(() => undefined);
  rememberWindowState(mainWindow);
  // F11 (full screen) came from the stock menu bar, which the app no longer shows.
  mainWindow.webContents.on("before-input-event", (event, input) => {
    if (input.type === "keyDown" && input.key === "F11") {
      event.preventDefault();
      mainWindow.setFullScreen(!mainWindow.isFullScreen());
    }
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isApplicationUrl(url)) {
      return { action: "allow", overrideBrowserWindowOptions: secureWindowOptions() };
    }
    if (url.startsWith("https://") || url.startsWith("http://")) {
      void shell.openExternal(url);
    }
    return { action: "deny" };
  });

  mainWindow.webContents.on("will-navigate", (event, url) => {
    if (!isApplicationUrl(url)) {
      event.preventDefault();
    }
  });

  await mainWindow.loadURL(startUrl);
  mainWindow.show();
  mainWindow.focus();
}

app.on("second-instance", () => {
  if (mainWindow !== undefined) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  }
});

app.whenReady().then(async () => {
  // The interface is designed light only; a dark Windows theme would otherwise recolour form fields.
  nativeTheme.themeSource = "light";
  // Electron's stock File/Edit/View bar offers nothing the app needs (saving and opening live in the
  // app's own Dosya menu). On Windows copy, paste and undo keep working without it.
  Menu.setApplicationMenu(null);
  app.setAppUserModelId("com.researchworkspace.desktop");
  session.defaultSession.setPermissionRequestHandler((_webContents, _permission, callback) => callback(false));
  const settingsFile = path.join(app.getPath("userData"), "settings.json");
  applyOpenAtLogin(settingsFile);
  watchFile(settingsFile, { interval: 5000 }, () => applyOpenAtLogin(settingsFile));
  try {
    await createMainWindow();
    startAutomaticUpdates(
      () => mainWindow,
      path.join(app.getPath("userData"), "settings.json"),
      path.join(app.getPath("userData"), "update-status.json"),
      stopServicesForUpdate
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const logRoot = path.join(app.getPath("userData"), "logs");
    await mkdir(logRoot, { recursive: true });
    await appendFile(path.join(logRoot, "desktop-error.log"), `${new Date().toISOString()} ${message}\n`, "utf8");
    dialog.showErrorBox("Cite & Write could not start", message);
    app.quit();
  }
});

app.on("window-all-closed", () => {
  app.quit();
});

function stopManagedDatabase() {
  if (managedDatabaseStarted && managedDatabaseControl !== undefined && managedDatabaseRoot !== undefined) {
    runDatabaseCommand(
      managedDatabaseControl,
      ["stop", "-D", managedDatabaseRoot, "-m", "fast", "-w"],
      "The local database could not be stopped",
      true
    );
    managedDatabaseStarted = false;
  }
}

// The update installer starts before the app quits and replaces files that the local server and
// PostgreSQL keep open, so both have to be fully stopped before it runs.
async function stopServicesForUpdate() {
  mainWindow?.hide();
  if (nextServer !== undefined && nextServer.exitCode === null) {
    const exited = new Promise((resolve) => nextServer.once("exit", resolve));
    nextServer.kill();
    await Promise.race([exited, new Promise((resolve) => setTimeout(resolve, 5000))]);
  }
  stopManagedDatabase();
}

app.on("before-quit", () => {
  if (nextServer !== undefined && nextServer.exitCode === null) {
    nextServer.kill();
  }
  stopManagedDatabase();
});
