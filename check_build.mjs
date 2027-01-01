import { readFile, writeFile } from "node:fs/promises";

const APP_ID = "2171440";
const API_URL = `https://api.steamcmd.net/v1/info/${APP_ID}`;
const STATUS_PATH = new URL("./status.json", import.meta.url);
const now = new Date();
const nowIso = now.toISOString();

try {
  const response = await fetch(API_URL, {
    headers: { "accept": "application/json", "user-agent": "TerminaPublicBuildTracker/1.0" },
    signal: AbortSignal.timeout(20_000)
  });

  if (!response.ok) {
    throw new Error(`SteamCMD API zwróciło HTTP ${response.status}`);
  }

  const payload = await response.json();
  const app = payload?.data?.[APP_ID];
  const publicBranch = app?.depots?.branches?.public;

  if (!publicBranch || publicBranch.buildid === undefined || publicBranch.buildid === null) {
    throw new Error("Brak danych gałęzi public lub pola buildid w odpowiedzi API.");
  }

  const buildid = String(publicBranch.buildid);
  const rawTimeupdated = publicBranch.timeupdated;
  const timeupdated = rawTimeupdated === undefined || rawTimeupdated === null
    ? null
    : Number(rawTimeupdated);

  if (timeupdated !== null && !Number.isFinite(timeupdated)) {
    throw new Error("Nieprawidłowa wartość timeupdated dla gałęzi public.");
  }

  const original = JSON.parse(await readFile(STATUS_PATH, "utf8"));
  const status = {
    buildid: original.buildid ?? null,
    timeupdated: original.timeupdated ?? null,
    previous_buildid: original.previous_buildid ?? null,
    detected_at: original.detected_at ?? null,
    last_checked: original.last_checked ?? null,
    is_new: original.is_new === true,
    history: Array.isArray(original.history) ? original.history : []
  };

  status.last_checked = nowIso;

  if (status.buildid === null) {
    // First successful read establishes a baseline, not a newly released patch.
    status.buildid = buildid;
    status.timeupdated = timeupdated;
    status.detected_at = nowIso;
    status.is_new = false;
    status.history = [{ buildid, timeupdated, detected_at: nowIso }, ...status.history]
      .slice(0, 10);
  } else if (String(status.buildid) !== buildid) {
    status.previous_buildid = status.buildid;
    status.buildid = buildid;
    status.timeupdated = timeupdated;
    status.detected_at = nowIso;
    status.is_new = true;

    const entry = { buildid, timeupdated, detected_at: nowIso };
    status.history = [
      entry,
      ...status.history.filter(item => String(item?.buildid) !== buildid)
    ].slice(0, 10);
  } else {
    status.timeupdated = timeupdated;
    if (status.detected_at) {
    const detectedMs = Date.parse(status.detected_at);
      if (Number.isFinite(detectedMs) && now.getTime() - detectedMs > 24 * 60 * 60 * 1000) {
        status.is_new = false;
      }
    }
  }

  await writeFile(STATUS_PATH, `${JSON.stringify(status, null, 2)}\n`, "utf8");
  console.log(`Gałąź public: build ${buildid}; sprawdzono ${nowIso}; nowy build: ${status.is_new}`);
} catch (error) {
  console.error(`[Termina Build Tracker] ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
