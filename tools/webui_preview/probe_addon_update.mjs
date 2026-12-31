/* Probe (2026-12-30, add-on update checker, phase 4): add-on updates on the Add-ons page
   (web/addons.js and the on-demand chunk web/addons_update.js), the add-on row of the Updates
   card (web/fwupdate.js) and the settings texts of addons_update (index.html). The device's
   answers are made here: a wrapper around the preview's fetch serves /api/addon_update* and
   /api/addons (the preview's mock knows neither), scene by scene:
   a firmware without the component (404: nothing shows), a list with no add-ons (no_list),
   an update available (the header, the Update button, Release notes, the reasons: needs
   firmware, withdrawn, a build the list does not know), the permission dialog (what is
   added, one sentence each, Install and allow sends confirm_permissions; a 409
   needs_confirm_permissions opens it again with the new list; an update with no added
   permission is a plain confirm), a job in progress (state, percent, Cancel posts abort),
   installed (Restart now / Later, "starts after a restart"), a failed check and a failed
   job, the Updates card row, and the settings labels, help and name.
   Needs preview.html (make_preview.py) and MEATPI_COMPONENTS_PATH (the chunks are read from
   its web_ui_v2/web and added to the page, as the device serves them on demand).
   Prints `ADDON UPDATE PROBE PASS`. */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { JSDOM, VirtualConsole } from "jsdom";

const here = dirname(fileURLToPath(import.meta.url));
const comps = process.env.MEATPI_COMPONENTS_PATH;
if (!comps) { console.log("set MEATPI_COMPONENTS_PATH to the components folder"); process.exit(2); }
const webDir = join(comps, "web_ui_v2", "web");
const chunks = ["fwupdate.js", "addons.js", "addons_settings.js", "addons_fields.js", "addons_update.js"]
  .map((n) => "<script>" + readFileSync(join(webDir, n), "utf-8").replace(/<\/script>/g, "<\\/script>") + "</script>\n").join("");
const html = readFileSync(join(here, "preview.html"), "utf-8").replace("</body>", chunks + "</body>");
let fails = 0;
const check = (n, ok, extra) => { console.log((ok ? "PASS " : "FAIL ") + n + (extra !== undefined ? "  [" + JSON.stringify(extra) + "]" : "")); if (!ok) { fails++; process.exitCode = 1; } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---- the device's answers ---- */
const NOTES = "https://raw.githubusercontent.com/meatpiHQ/meatpi-devices/main/wican_pro/addons/notes/meshtastic/0.1.5.md";
const LATEST = { version: "0.1.5", date: "2026-12-30", summary: "A command in both lists asks for a code.", size: 71680, notes_url: NOTES,
  min_fw: "6.0.0-beta.1928", permissions: ["serial", "publish", "store", "values.read"], resources: { psram_kb: 192, sd_kb: 1024, cpu: "normal" } };
const item = (id, name, installed, extra) => Object.assign({ id, name, state: "running", installed, pending: "", known: true, installed_yanked: false,
  yank_reason: "", latest: null, available: false, installable: false, reason: "up_to_date", needs_fw: "", added_permissions: [], last_result: null }, extra);
const MESH = (sc) => item("meshtastic", "Meshtastic", "0.1.4", sc.pending ? { pending: "0.1.5" } : sc.mesh === "none" ? { latest: LATEST, available: true, installable: true,
  reason: "", added_permissions: [] } : { latest: LATEST, available: true, installable: true, reason: "", added_permissions: ["values.read"],
  last_result: sc.lastFail ? { from: "0.1.4", to: "0.1.5", state: "failed", error: "sha256_mismatch", detail: "", time: 1 } : null });

function device() {
  const sc = { mode: "update", calls: [], job: null, pending: false, mesh: "perm", install409: null, restarts: 0 };
  const J = (o, status = 200) => ({ ok: status < 300, status, headers: { get: (k) => (k.toLowerCase() === "content-type" ? "application/json" : null) },
    json: async () => o, text: async () => JSON.stringify(o) });
  const snap = () => {
    const m = sc.mode;
    const installed = [MESH(sc),
      item("ridgid", "Ridgid battery", "0.1.1"),
      item("memwatch", "Memory watch", "1.0.0", { reason: "needs_firmware", needs_fw: "6.0.0-beta.1935", latest: Object.assign({}, LATEST, { version: "1.1.0", min_fw: "6.0.0-beta.1935", summary: "x" }) }),
      item("switchbot", "SwitchBot", "0.3.0", { installed_yanked: true, yank_reason: "it drained the car battery", reason: "up_to_date" }),
      item("mine", "mine", "9.9.9", { known: false, reason: "unknown_version" })];
    const up = installed.filter((i) => i.available && i.installable).length;
    return { enabled: true, channel: "alfa", channel_from: "firmware",
      list: { url: "https://raw.githubusercontent.com/meatpiHQ/meatpi-devices/main/wican_pro/addons/manifest.json", state: m === "no_list" ? "no_list" : m === "uptodate" || m === "update" ? "ok" : "ok", dropped: 0, addons: m === "no_list" ? 0 : 5 },
      cellular: { policy: "wifi_only", uplink: "wifi", is_cellular: false }, busy_firmware: false,
      last_check: m === "failed" ? { time: 1, ok: false, error: "cert_expired", etag_hit: false, age_s: 60, next_in_s: 1800, count: 3 }
        : { time: 1, ok: true, error: "", etag_hit: false, age_s: 7200, next_in_s: 79200, count: 2 },
      updates_available: m === "uptodate" ? 0 : up, installed: m === "uptodate" ? installed.map((i) => Object.assign({}, i, { available: false, installable: false, reason: "up_to_date", latest: null, added_permissions: [] })) : installed,
      job: sc.job };
  };
  sc.handle = (path, opts) => {
    const method = (opts && opts.method) || "GET";
    let body = {};
    try { body = opts && opts.body ? JSON.parse(opts.body) : {}; } catch (e) { /* not json */ }
    if (path === "/api/addons" && method === "GET")
      return J({ addons: ["meshtastic", "ridgid", "memwatch", "switchbot", "mine"].map((id) => ({ id, version: "1", state: "running", reason: "", detail: "", crashes: 0 })), leftover_settings: [] });
    if (path === "/api/restart") { sc.restarts++; return J({ restarting: true }); }
    if (!path.startsWith("/api/addon_update")) return null;
    sc.calls.push({ method, path, body });
    if (sc.mode === "absent") return J({ error: "not found" }, 404);
    if (path === "/api/addon_update" && method === "GET") return J(snap());
    if (path === "/api/addon_update/check") { sc.checked = (sc.checked || 0) + 1; return J({ job_id: 5, state: "checking" }, 202); }
    if (path === "/api/addon_update/abort") { sc.job = Object.assign({}, sc.job, { active: false, state: "aborted", error: "aborted" }); return J({ aborted: true, job_id: 3 }); }
    if (path === "/api/addon_update/install") {
      if (sc.install409) { const r = sc.install409; sc.install409 = null; return J({ error: "confirm the new permissions", code: "needs_confirm_permissions", added: r }, 409); }
      sc.job = { id: 3, active: true, addon: body.id, version: body.version, from: "0.1.4", state: "downloading", received: 28672, total: 71680, pct: 40, attempt: 1, error: "", detail: "", restart: false, restart_needed: false };
      return J({ job_id: 3, state: "checking", addon: body.id, version: body.version, from: "0.1.4" }, 202);
    }
    return J({ error: "mock: not implemented" }, 404);
  };
  return sc;
}

function boot(hash, mode) {
  const errs = [];
  const vc = new VirtualConsole();
  vc.on("jsdomError", (e) => errs.push(e.message + " " + (e.detail && e.detail.stack || "").slice(0, 300)));
  const dom = new JSDOM(html, {
    runScripts: "dangerously", url: "http://wican.local/#/status", pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(w) {
      w.matchMedia = () => ({ matches: false, addListener() {}, addEventListener() {} });
      w.scrollTo = () => {}; w.HTMLCanvasElement.prototype.getContext = () => null;
      w.open = (u) => { w.__opened = u; return null; };
      if (!w.TextEncoder) { w.TextEncoder = TextEncoder; w.TextDecoder = TextDecoder; }
    },
  });
  const w = dom.window, d = () => w.document;
  const dev = device();
  dev.mode = mode;
  const real = w.fetch.bind(w);
  w.fetch = (url, opts) => {
    const path = String(url).replace(/^https?:\/\/[^/]+/, "").split("?")[0];
    const r = String(url).startsWith("http") && !String(url).startsWith("http://wican.local") ? null : dev.handle(path, opts);
    return r ? Promise.resolve(r) : real(url, opts);
  };
  const $ = (sel, root) => (root || d()).querySelector(sel), $$ = (sel, root) => [...(root || d()).querySelectorAll(sel)];
  const click = (el) => el && el.dispatchEvent(new w.MouseEvent("click", { bubbles: true, cancelable: true }));
  const modal = () => $("#modal-root .modal");
  const modalBtn = (text) => $$("#modal-root .modal .acts button").find((b) => b.textContent.trim() === text);
  const btn = (root, text) => $$("button", root).find((b) => b.textContent.trim() === text);
  const link = (root, text) => $$("a", root).find((b) => b.textContent.trim() === text);
  const row = (id) => $$("#view table tbody tr").find((tr) => tr.querySelector("td") && tr.querySelector("td").textContent === id);
  w.location.hash = hash;
  return { w, d, $, $$, click, modal, modalBtn, btn, link, row, dev, errs, close: () => w.close() };
}

(async () => {
  /* ---- a firmware without the component ---- */
  {
    const p = boot("#/addons", "absent");
    await sleep(1500);
    check("absent: the Add-ons page lists the add-ons", !!p.row("meshtastic"));
    check("absent: no header line, no Update button", !/Add-on updates|release list/.test(p.$("#view").textContent) && !p.btn(p.$("#view"), "Update to 0.1.5"));
    p.close();
    const q = boot("#/system/firmware", "absent");
    await sleep(1800);
    check("absent: the Updates card has no add-ons row", !!q.$("#fwu-card") && !q.$(".fwu-addons .fwu-row"));
    check("absent: no jsdom errors", p.errs.length === 0 && q.errs.length === 0, p.errs.concat(q.errs).slice(0, 2));
    q.close();
  }

  /* ---- a list with no add-ons ---- */
  {
    const p = boot("#/addons", "no_list");
    await sleep(1500);
    check("no_list: the header says the list has no add-ons", /The release list has no add-ons/.test(p.$("#view").textContent));
    p.close();
    const q = boot("#/system/firmware", "no_list");
    await sleep(1800);
    check("no_list: the Updates card row is hidden", !q.$(".fwu-addons .fwu-row"));
    q.close();
  }

  /* ---- a failed check ---- */
  {
    const p = boot("#/addons", "failed");
    await sleep(1500);
    check("failed: a plain sentence names the cause", /the last check failed \(the server's certificate has expired/.test(p.$("#view").textContent), p.$("#view p.help") && p.$("#view p.help").textContent);
    p.close();
  }

  /* ---- an update available ---- */
  {
    const p = boot("#/addons", "update");
    await sleep(1500);
    const v = p.$("#view");
    check("update: the header says when the list was read and what it found", /Add-on updates: checked 2 h ago, 1 update available/.test(v.textContent) && !!p.link(v, "Check now"), v.textContent.slice(0, 200));
    const mesh = p.row("meshtastic");
    check("update: Update to 0.1.5 on the row", !!p.btn(mesh, "Update to 0.1.5") && !p.btn(mesh, "Update to 0.1.5").disabled);
    check("update: the new version's summary shows", /0\.1\.5: A command in both lists asks for a code\./.test(mesh.textContent));
    check("update: an up to date add-on has no button", !p.btn(p.row("ridgid"), "Update to") && !/Update to/.test(p.row("ridgid").textContent));
    check("update: needs firmware says which", /Version 1\.1\.0 needs firmware 6\.0\.0-beta\.1935 or later/.test(p.row("memwatch").textContent) && !/Update to/.test(p.row("memwatch").textContent));
    check("update: a withdrawn version says why", /This version was withdrawn: it drained the car battery/.test(p.row("switchbot").textContent));
    check("update: a build the list does not know", /This version is not in the release list/.test(p.row("mine").textContent));
    check("update: the Updates card row is not on this page", !p.$(".fwu-addons .fwu-row"));
    /* the notes */
    p.click(p.link(mesh, "Release notes"));
    await sleep(900);
    check("update: Release notes opens a modal with the fetched notes", !!p.modal() && /Release notes 0\.1\.5/.test(p.modal().textContent) && p.modal().querySelectorAll("li").length > 0);
    p.click(p.modalBtn("Close"));
    await sleep(100);
    /* the dialog: one added permission */
    p.click(p.btn(mesh, "Update to 0.1.5"));
    await sleep(200);
    const m = p.modal();
    check("dialog: it names the update and the version change", !!m && /Update Meshtastic from 0\.1\.4 to 0\.1\.5/.test(m.textContent));
    check("dialog: the added permission has a plain sentence", /asks for a new permission/.test(m.textContent) && /Read every value the WiCAN has, including the car's position\./.test(m.textContent) && m.querySelectorAll("li").length === 1, m.textContent);
    check("dialog: permissions the old version had are not listed", !/Use any USB serial device/.test(m.textContent));
    check("dialog: the resources are shown", /memory up to 192 KB, SD card up to 1024 KB, processor use normal/.test(m.textContent));
    check("dialog: the buttons are Cancel and Install and allow", !!p.modalBtn("Cancel") && !!p.modalBtn("Install and allow") && !p.modalBtn("Update"));
    p.click(p.modalBtn("Cancel"));
    await sleep(100);
    check("dialog: Cancel posts nothing", !p.dev.calls.some((c) => c.path.endsWith("/install")));
    /* a 409: the device wants another list */
    p.dev.install409 = ["values.read", "publish"];
    p.click(p.btn(mesh, "Update to 0.1.5"));
    await sleep(200);
    p.click(p.modalBtn("Install and allow"));
    await sleep(400);
    const m2 = p.modal();
    check("409: the dialog opens again with the list the device wants", !!m2 && /asks for 2 new permissions/.test(m2.textContent) && /Put its own numbers among the car's values/.test(m2.textContent) && m2.querySelectorAll("li").length === 2, m2 && m2.textContent);
    p.click(p.modalBtn("Install and allow"));
    await sleep(500);
    const inst = p.dev.calls.filter((c) => c.path.endsWith("/install"));
    check("install: the first post sent the list the page showed", inst.length === 2 && JSON.stringify(inst[0].body.confirm_permissions) === '["values.read"]' && inst[0].body.id === "meshtastic" && inst[0].body.version === "0.1.5", inst[0] && inst[0].body);
    check("install: the second sent the device's list, as confirm_permissions", JSON.stringify(inst[1].body.confirm_permissions) === '["values.read","publish"]', inst[1].body);
    /* a job runs */
    const row = p.row("meshtastic");
    check("job: the row says downloading with the percent", /Downloading 0\.1\.5 40 %/.test(row.textContent) && !!row.querySelector("i"), row.textContent);
    check("job: Cancel is offered, Update is gone", !!p.btn(row, "Cancel") && !p.btn(row, "Update to 0.1.5"));
    check("job: the header and other rows go on", !!p.row("ridgid"));
    p.click(p.btn(row, "Cancel"));
    await sleep(400);
    check("job: Cancel posts abort", p.dev.calls.some((c) => c.path.endsWith("/abort")));
    check("job: after Cancel the Update button is back", !!p.btn(p.row("meshtastic"), "Update to 0.1.5") && !p.btn(p.row("meshtastic"), "Cancel"), p.row("meshtastic").textContent);
    /* a new job, installed */
    p.dev.job = { id: 4, active: true, addon: "meshtastic", version: "0.1.5", from: "0.1.4", state: "installing", received: 71680, total: 71680, pct: 100, attempt: 1, error: "", detail: "", restart: false, restart_needed: false };
    p.click(p.link(p.$("#view"), "Check now"));      /* the page asks again: a job runs */
    await sleep(500);
    check("job: installing has no Cancel", /Installing 0\.1\.5/.test(p.row("meshtastic").textContent) && !p.btn(p.row("meshtastic"), "Cancel"), p.row("meshtastic").textContent);
    p.dev.job = Object.assign({}, p.dev.job, { active: false, state: "installed", restart_needed: true });
    p.dev.pending = true;
    await sleep(2400);                               /* the page's own 2 s poll */
    const v2 = p.$("#view");
    check("installed: the restart banner offers Restart now and Later", /meshtastic 0\.1\.5 is installed\. It starts after a restart\./.test(v2.textContent) && !!p.btn(v2, "Restart now") && !!p.btn(v2, "Later"), v2.textContent.slice(0, 300));
    check("installed: the row says it starts after a restart", /Installed 0\.1\.5, starts after a restart/.test(p.row("meshtastic").textContent) && !p.btn(p.row("meshtastic"), "Update to 0.1.5"));
    p.click(p.btn(v2, "Later"));
    await sleep(300);
    check("installed: Later hides the banner, the row keeps the note", !/is installed/.test(p.$("#view").textContent) && /starts after a restart/.test(p.row("meshtastic").textContent));
    p.dev.job = Object.assign({}, p.dev.job, { id: 6 });
    p.click(p.link(p.$("#view"), "Check now"));
    await sleep(500);
    p.click(p.btn(p.$("#view"), "Restart now"));
    await sleep(400);
    check("installed: Restart now uses the device's restart route", p.dev.restarts === 1, p.dev.restarts);
    check("update: no jsdom errors", p.errs.length === 0, p.errs.slice(0, 2));
    p.close();
  }

  /* ---- no added permission: a plain confirm; a failed job; the card row ---- */
  {
    const p = boot("#/addons", "update");
    p.dev.mesh = "none";
    await sleep(1500);
    p.click(p.btn(p.row("meshtastic"), "Update to 0.1.5"));
    await sleep(200);
    const m = p.modal();
    check("plain: the title and buttons are a simple confirm", !!m && /Update Meshtastic\?/.test(m.textContent) && !!p.modalBtn("Update") && !p.modalBtn("Install and allow") && !/new permission/.test(m.textContent), m && m.textContent);
    p.click(p.modalBtn("Update"));
    await sleep(400);
    const inst = p.dev.calls.filter((c) => c.path.endsWith("/install"));
    check("plain: confirm_permissions is an empty list", inst.length === 1 && JSON.stringify(inst[0].body.confirm_permissions) === "[]", inst[0] && inst[0].body);
    p.close();

    const f = boot("#/addons", "update");
    f.dev.lastFail = true;
    await sleep(1500);
    check("failed job: the row says what went wrong", /The update to 0\.1\.5 failed: the download did not match its checksum/.test(f.row("meshtastic").textContent), f.row("meshtastic").textContent);
    f.close();

    const c = boot("#/system/firmware", "update");
    await sleep(1800);
    const r = c.$(".fwu-addons .fwu-row");
    check("card: Add-ons: 1 update available, with Open Add-ons", !!r && /Add-ons/.test(r.textContent) && /1 update available/.test(r.textContent) && !!c.link(r, "Open Add-ons") && c.link(r, "Open Add-ons").getAttribute("href") === "#/addons", r && r.textContent);
    check("card: no install buttons in the row", !!r && r.querySelectorAll("button").length === 0);
    check("card: no jsdom errors", c.errs.length === 0, c.errs.slice(0, 2));
    c.close();
    const u = boot("#/system/firmware", "uptodate");
    await sleep(1800);
    check("card: up to date says so", /up to date/.test((u.$(".fwu-addons .fwu-row") || {}).textContent || ""));
    u.close();
  }

  /* ---- the settings texts ---- */
  {
    const p = boot("#/status", "update");
    await sleep(1200);
    const ev = (s) => p.w.eval(s);
    check("settings: the group is named Add-on updates", ev('niceName("addons_update")') === "Add-on updates", ev('niceName("addons_update")'));
    const keys = ["enabled", "channel", "check_interval_h", "base_url", "cert_set"];
    const labels = keys.map((k) => ev('fieldLabel("' + k + '","addons_update")'));
    check("settings: a label for each key", JSON.stringify(labels) === JSON.stringify(["Check for add-on updates automatically", "Release channel for add-ons", "Check every (hours)", "Add-on list address", "Certificate set for the add-on list"]), labels);
    const help = keys.map((k) => ev('fieldHelp("' + k + '","addons_update")') || "");
    check("settings: help for each key", help.every((t) => t.length > 40), help.map((t) => t.length));
    check("settings: empty channel and address mean the firmware updater's", /same channel as the firmware updates/.test(help[1]) && /same address as the firmware updates/.test(help[3]));
    check("settings: the empty fields say so", ev('fieldPlaceholder("channel","addons_update")') === "same as firmware updates" && ev('fieldPlaceholder("base_url","addons_update")') === "same as firmware updates");
    check("settings: no jsdom errors", p.errs.length === 0, p.errs.slice(0, 2));
    p.close();
  }

  console.log(fails ? "ADDON UPDATE PROBE FAIL (" + fails + ")" : "ADDON UPDATE PROBE PASS");
  process.exit(fails ? 1 : 0);
})();
