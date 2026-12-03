import { appendFileSync, mkdirSync, readFileSync, watchFile, writeFileSync } from "node:fs";
import path from "node:path";

import { app, dialog } from "electron";
import updater from "electron-updater";

const { autoUpdater } = updater;
const checkEveryMs = 6 * 60 * 60 * 1000;
// Same repository as "publish" in package.json.
const releases = { provider: "github", owner: "ozgeozkuvanci", repo: "researchquoter-releases" };

// The releases repository can be private: then the read-only GitHub token saved in Ayarlar
// (settings.json, written by the web app) is needed to see and download releases.
function readUpdateToken(settingsFile) {
  try {
    const token = JSON.parse(readFileSync(settingsFile, "utf8")).githubUpdateToken;
    return typeof token === "string" && token.length > 0 ? token : undefined;
  } catch {
    return undefined;
  }
}

// The program's language as chosen in Settings (settings.json "language"); English when unset.
function isTurkish(settingsFile) {
  try {
    return JSON.parse(readFileSync(settingsFile, "utf8")).language === "tr";
  } catch {
    return false;
  }
}

// New versions are published as GitHub releases. They download in the background; once one is
// ready the person can restart now, or it installs when they next quit.
// The latest outcome is written to updateStatusFile, which Ayarlar shows.
// beforeInstall stops whatever holds the installed files open.
export function startAutomaticUpdates(getWindow, settingsFile, updateStatusFile, beforeInstall) {
  if (!app.isPackaged) return;
  const logRoot = path.join(app.getPath("userData"), "logs");
  const log = (message) => {
    try {
      mkdirSync(logRoot, { recursive: true });
      appendFileSync(path.join(logRoot, "updates.log"), `${new Date().toISOString()} ${message}\n`, "utf8");
    } catch {
      // Logging must never stop the app.
    }
  };

  const report = (message) => {
    try {
      writeFileSync(updateStatusFile, JSON.stringify({ message, at: new Date().toISOString() }), "utf8");
    } catch {
      // The status is informational only.
    }
  };

  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.logger = { info: log, warn: log, error: log, debug: () => undefined };

  const tr = () => isTurkish(settingsFile);
  autoUpdater.on("update-not-available", () => report(tr() ? `Program güncel (sürüm ${app.getVersion()}).` : `The program is up to date (version ${app.getVersion()}).`));
  autoUpdater.on("update-available", (info) => report(tr() ? `Yeni sürüm ${info.version} indiriliyor.` : `Downloading new version ${info.version}.`));
  autoUpdater.on("error", () => report(readUpdateToken(settingsFile) === undefined
    ? (tr() ? "Güncellemeler kontrol edilemedi. Güncelleme deposu gizliyse erişim anahtarını girin." : "Updates could not be checked. If the update repository is private, enter the access token.")
    : (tr() ? "Güncellemeler kontrol edilemedi. İnternet bağlantısını ve erişim anahtarını kontrol edin." : "Updates could not be checked. Check the internet connection and the access token.")));

  let asked = false;
  autoUpdater.on("update-downloaded", async (info) => {
    report(tr() ? `Sürüm ${info.version} indirildi; program yeniden başlayınca kurulacak.` : `Version ${info.version} has been downloaded; it installs when the program restarts.`);
    if (asked) return;
    asked = true;
    const window = getWindow();
    const options = {
      type: "info",
      buttons: tr() ? ["Şimdi yeniden başlat", "Sonra"] : ["Restart now", "Later"],
      defaultId: 0,
      cancelId: 1,
      title: tr() ? "Güncelleme hazır" : "Update ready",
      message: tr() ? `Research Workspace ${info.version} indirildi.` : `Research Workspace ${info.version} has been downloaded.`,
      detail: tr()
        ? "Yeniden başlattığınızda yeni sürüm kurulur. \"Sonra\" derseniz program kapanırken kurulur. Projeleriniz ve PDF'leriniz olduğu gibi kalır."
        : "The new version installs when you restart. If you choose \"Later\", it installs when the program closes. Your projects and PDFs stay as they are."
    };
    const { response } = window === undefined ? await dialog.showMessageBox(options) : await dialog.showMessageBox(window, options);
    if (response !== 0) return;
    log("Stopping services before installing the update");
    await beforeInstall();
    autoUpdater.quitAndInstall(true, true);
  });

  const check = () => {
    const token = readUpdateToken(settingsFile);
    autoUpdater.setFeedURL(token === undefined ? releases : { ...releases, private: true, token });
    autoUpdater.checkForUpdates().catch((error) => log(`Update check failed: ${error instanceof Error ? error.message : String(error)}`));
  };
  check();
  setInterval(check, checkEveryMs).unref();
  // Check again right after a token is saved, instead of waiting for the next round.
  let lastToken = readUpdateToken(settingsFile);
  watchFile(settingsFile, { interval: 5000 }, () => {
    const token = readUpdateToken(settingsFile);
    if (token !== lastToken && token !== undefined) check();
    lastToken = token;
  });
}
