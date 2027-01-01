import { readFile, writeFile, appendFile, mkdir } from "node:fs/promises";

const APP_ID = "2171440";
const API_URL = `https://api.steamcmd.net/v1/info/${APP_ID}`;
const STATUS_PATH = new URL("./status.json", import.meta.url);
const REPORT_DIR = new URL("./reports/", import.meta.url);
const REPORT_PATH = new URL("./reports/checks.jsonl", import.meta.url);
const HUMAN_REPORT_PATH = new URL("./reports/README.md", import.meta.url);
const now = new Date();
const nowIso = now.toISOString();

function reportBase(result) {
  return {
    checked_at: nowIso,
    checked_at_warsaw: new Intl.DateTimeFormat("sv-SE", {
      timeZone: "Europe/Warsaw",
      dateStyle: "short",
      timeStyle: "medium"
    }).format(now),
    result,
    app_id: APP_ID,
    steam_branch: "public",
    workflow_run_id: process.env.GITHUB_RUN_ID ?? null,
    workflow_run_number: process.env.GITHUB_RUN_NUMBER ?? null,
    commit_sha: process.env.GITHUB_SHA ?? null,
    workflow_ref: process.env.GITHUB_REF ?? null
  };
}

async function appendReport(report) {
  await mkdir(REPORT_DIR, { recursive: true });
  await appendFile(REPORT_PATH, JSON.stringify(report) + "\n", "utf8");
  await writeHumanReport();
}

async function writeHumanReport() {
  const raw = await readFile(REPORT_PATH, "utf8");
  const reports = raw.split("\\n").filter(Boolean).map(line => JSON.parse(line)).reverse();
  const recent = reports.slice(0, 100);
  const latest = recent[0];

  const displayDate = value => {
    if (!value) return "Brak danych";
    const date = new Date(value);
    return Number.isNaN(date.getTime())
      ? String(value)
      : new Intl.DateTimeFormat("pl-PL", {
          timeZone: "Europe/Warsaw",
          dateStyle: "medium",
          timeStyle: "medium"
        }).format(date);
  };
  const cell = value => String(value ?? "Brak danych").replaceAll("|", "\\|").replaceAll("\\n", " ");

  const lines = [
    "# Raport sprawdzania Fear & Hunger 2: Termina",
    "",
    "Czytelny dziennik automatycznych kontroli publicznej wersji gry na Steam. Kontrola uruchamia się co 15 minut.",
    "",
    latest ? "## Ostatnie sprawdzenie" : "## Brak sprawdzeń",
    ""
  ];

  if (latest) {
    lines.push(
      latest.result === "success" ? " **Wynik: OK**" : " **Wynik: BŁĄD**",
      "",
      `**Kiedy:** ${displayDate(latest.checked_at)} (czas polski)`,
      `**Aktualny build:** ${cell(latest.build_id)}`,
      `**Wykryto nową wersję:** ${latest.build_changed === true ? "TAK" : latest.build_changed === false ? "Nie" : "Nie wiadomo"}`,
      `**Data wydania buildu:** ${displayDate(latest.build_release_time_utc)}`
    );
    if (latest.error) lines.push(`**Błąd:** ${cell(latest.error)}`);
    if (latest.workflow_run_id) lines.push(`**Log tej kontroli:** [otwórz przebieg GitHub Actions](https://github.com/${process.env.GITHUB_REPOSITORY}/actions/runs/${latest.workflow_run_id})`);
    lines.push("", "## Historia kontroli", "", "| Data i godzina (PL) | Wynik | Build | Nowy build? | Wydanie buildu |", "|---|---|---:|---|---|");
    for (const item of recent) {
      const result = item.result === "success" ? "OK" : "BŁĄD";
      const changed = item.build_changed === true ? "TAK" : item.build_changed === false ? "Nie" : "—";
      const release = item.build_release_time_utc ? displayDate(item.build_release_time_utc) : "—";
      lines.push(`|${cell(displayDate(item.checked_at))}|${result}|${cell(item.build_id)}|${changed}|${cell(release)}|`);
      if (item.error) lines.push("", `**Błąd z ${cell(displayDate(item.checked_at))}:** ${cell(item.error)}`, "");
    }
    lines.push("", `Pokazano ${recent.length} ostatnich kontroli. Pełne surowe archiwum: [checks.jsonl](./checks.jsonl).`);
  }

  await writeFile(HUMAN_REPORT_PATH, lines.join("\\n") + "\\n", "utf8");
}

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

  const previousBuildId = status.buildid === null ? null : String(status.buildid);
  const buildChanged = previousBuildId !== null && previousBuildId !== buildid;
  status.last_checked = nowIso;

  if (status.buildid === null) {
    status.buildid = buildid;
    status.timeupdated = timeupdated;
    status.detected_at = nowIso;
    status.is_new = false;
    status.history = [{ buildid, timeupdated, detected_at: nowIso }, ...status.history]
      .slice(0, 10);
  } else if (buildChanged) {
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

  await appendReport({
    ...reportBase("success"),
    build_id: buildid,
    previous_build_id: previousBuildId,
    build_changed: buildChanged,
    build_release_time_unix: timeupdated,
    build_release_time_utc: timeupdated === null ? null : new Date(timeupdated * 1000).toISOString(),
    new_build_alert_active: status.is_new
  });

  console.log(`Gałąź public: build ${buildid}; sprawdzono ${nowIso}; nowy build: ${status.is_new}`);
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  try {
    let lastKnownBuildId = null;
    try {
      const currentStatus = JSON.parse(await readFile(STATUS_PATH, "utf8"));
      lastKnownBuildId = currentStatus.buildid ?? null;
    } catch {}

    await appendReport({
      ...reportBase("failure"),
      build_id: lastKnownBuildId,
      build_changed: null,
      error: message
    });
  } catch (reportError) {
    console.error("[Termina Build Tracker] Nie udało się zapisać raportu:", reportError);
  }

  console.error(`[Termina Build Tracker] ${message}`);
  process.exitCode = 1;
}
