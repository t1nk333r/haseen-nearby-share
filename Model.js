function parseLine(line) {
  try { return JSON.parse(String(line || "")) } catch (e) { return null }
}

// The Rust peer registry keeps at most this many peers, and the QML device
// array is that registry's frontend mirror. The same bound applies here so
// LAN identity churn cannot grow the frontend list without limit while the
// discovery view is closed. One limit, one place.
var MAX_DEVICES = 256
// Keep aligned with Omarchy's bar section list.
var BAR_LAYOUT_SECTIONS = ["left", "centerBegin", "center", "centerEnd", "right", "tray"]

function upsertDevice(devices, device) {
  if (!device || !device.fingerprint || !device.alias) return devices || []
  var next = (devices || []).slice()
  var found = -1
  for (var i = 0; i < next.length; i++) if (next[i].fingerprint === device.fingerprint) { found = i; break }
  var row = {
    alias: displayName(device.alias), version: String(device.version || "2.1"), deviceModel: String(device.deviceModel || ""),
    deviceType: String(device.deviceType || "desktop"), fingerprint: String(device.fingerprint),
    port: Number(device.port || 53317), protocol: String(device.protocol || "https"),
    download: device.download === true, ip: String(device.ip || "")
  }
  if (found < 0) next.push(row); else next[found] = row
  next.sort(function(a, b) { return a.alias.localeCompare(b.alias) })
  if (next.length > MAX_DEVICES) next.length = MAX_DEVICES
  return next
}

function snapshotDevices(snapshot) {
  var next = []
  for (var i = 0; i < (snapshot || []).length; i++) next = upsertDevice(next, snapshot[i])
  return next
}

function iconFor(type) {
  if (type === "mobile") return "󰄜"
  if (type === "web") return "󰖟"
  if (type === "server" || type === "headless") return "󰒋"
  return "󰍹"
}

function formatBytes(bytes, strings) {
  var value = Number(bytes || 0)
  var number = function(v, d) { return strings ? strings.number(v, d) : (d === undefined ? String(v) : v.toFixed(d)) }
  if (value < 1024) return number(value) + " B"
  var units = ["KB", "MB", "GB", "TB"], i = -1
  do { value /= 1024; i++ } while (value >= 1024 && i < units.length - 1)
  return number(value, value >= 10 ? 0 : 1) + " " + units[i]
}

// Speed and time left come from the progress events of the last few seconds,
// which are frequent enough to smooth over. Bytes that go backwards, as when the
// receiver rolls back a failed upload, start the window again.
var PROGRESS_WINDOW_MS = 5000
var PROGRESS_MIN_SPAN_MS = 1500

function progressSamples(samples, now, bytes) {
  var value = Number(bytes || 0)
  var previous = samples && samples.length ? samples[samples.length - 1] : null
  if (previous && value < previous.bytes) return [{time: now, bytes: value}]
  return (samples || []).filter(function(sample) {
    return now - sample.time <= PROGRESS_WINDOW_MS
  }).concat([{time: now, bytes: value}])
}

function progressRate(samples) {
  if (!samples || samples.length < 2) return 0
  var first = samples[0], last = samples[samples.length - 1]
  var span = last.time - first.time
  if (span < PROGRESS_MIN_SPAN_MS) return 0
  return Math.max(0, (last.bytes - first.bytes) * 1000 / span)
}

// Rounded so the line does not change on every event: seconds in steps of
// five, whole minutes, then hours and minutes.
function formatDuration(seconds, strings) {
  var value = Math.max(0, Number(seconds) || 0)
  if (value < 10) return strings.t("transfer.fewSeconds")
  var rounded = Math.ceil(value / 5) * 5
  if (rounded < 60) return strings.t("transfer.seconds", [strings.number(rounded)])
  if (value < 3600) return strings.t("transfer.minutes", [strings.number(Math.ceil(value / 60))])
  var hours = Math.floor(value / 3600), minutes = Math.round((value % 3600) / 60)
  if (minutes === 60) { hours++; minutes = 0 }
  return strings.t("transfer.hoursMinutes", [strings.number(hours), strings.number(minutes)])
}

function progressDetail(samples, total, strings) {
  var rate = progressRate(samples)
  if (rate <= 0) return ""
  var left = Math.max(0, Number(total || 0) - samples[samples.length - 1].bytes)
  return strings.t("transfer.speed", [formatBytes(rate, strings), formatDuration(left / rate, strings)])
}

// The helper names each failure with a stable code. A code this table does not
// know, or a helper that sends none, keeps the helper's English message.
var FAILURE_KEYS = {
  rate_limited: "failure.rateLimited",
  offer_too_large: "failure.offerTooLarge",
  too_many_files: "failure.tooManyFiles",
  too_deep: "failure.tooDeep",
  unsafe_path: "failure.unsafePath",
  invalid_utf8: "failure.invalidEncoding",
  no_files: "failure.noFiles",
  unsupported_entry: "failure.unsupportedEntry",
  permission_denied: "failure.permissionDenied",
  unreadable: "failure.unreadable",
  port_in_use: "failure.portInUse",
  device_unavailable: "failure.deviceUnavailable",
  timed_out: "failure.timedOut",
  declined: "failure.declined",
  pin_required: "failure.pinRequired",
  network_unavailable: "failure.networkUnavailable",
  transfer_failed: "status.transferFailed",
  busy: "failure.busy",
  invalid_pin: "failure.invalidPin",
  text_too_large: "failure.textTooLarge",
  pin_update_failed: "pin.updateFailed",
  command_too_long: "failure.internal",
  invalid_command: "failure.internal",
  disk_full: "failure.diskFull",
  integrity_failed: "failure.integrityFailed"
}

function failureText(code, message, strings, fallbackKey) {
  var key = Object.prototype.hasOwnProperty.call(FAILURE_KEYS, String(code)) ? FAILURE_KEYS[String(code)] : ""
  if (key !== "") return strings.t(key)
  if (message) return String(message)
  return strings.t(fallbackKey || "status.transferFailed")
}

// A text message is one offered item under 1 MiB whose preview is the whole
// message: the rule the receiver itself applies. Its item name is a random one
// the sender chose, so summaries call it a message instead.
function incomingMessage(files) {
  if (!files || files.length !== 1) return ""
  var file = files[0] || {}
  var preview = typeof file.preview === "string" ? file.preview : ""
  return preview !== "" && Number(file.size || 0) < 1024 * 1024 ? preview : ""
}

function incomingSummary(files, strings) {
  var untitled = strings ? strings.t("transfer.untitled") : "Transfer"
  if (!files || files.length === 0) return untitled
  if (incomingMessage(files) !== "") return strings ? strings.t("transfer.message") : "Message"
  var first = String(files[0].name || untitled)
  if (files.length === 1) return first
  var more = files.length - 1
  if (!strings) return first + " + " + more + " more"
  return strings.tn("transfer.andMore", more, [first, strings.number(more)])
}

// Desktop notification bodies are rendered as markup, so remote text must be
// escaped before it is placed in one.
function notificationText(value) {
  return String(value || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
}

// A name read from a path on disk, cleaned as the helper cleans remote names:
// on one line and without direction marks that change how it reads.
function plainName(value) {
  return String(value || "").replace(/[\u0000-\u001f\u007f-\u009f\u061c\u200e\u200f\u2028-\u202e\u2066-\u2069]/g, "")
}

// Peers can open and withdraw requests as fast as they like, and each
// notification stays in the history, so they are spaced out. The requests
// themselves still reach the panel.
var NOTIFICATION_INTERVAL_MS = 5000

function notificationDue(last, now) {
  return last === null || now - last >= NOTIFICATION_INTERVAL_MS
}

// The preview decodes a received picture inside the shell, so it is limited to
// the common raster types, as identified from the file's bytes by `file`.
// Only these pictures are decoded inside the shell. The rest are converted to
// a PNG by bin/nearby-preview-image in a separate process: phone formats a
// stock shell cannot decode, and TIFF and BMP, whose decoders must not run on a
// peer's file in the process that draws the whole desktop shell.
var DIRECT_PREVIEW_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"]
var CONVERTED_PREVIEW_TYPES = ["image/heic", "image/heif", "image/avif", "image/jxl", "image/tiff", "image/bmp", "image/x-ms-bmp"]

function imagePreviewMode(mimeType) {
  var type = String(mimeType || "")
  if (DIRECT_PREVIEW_TYPES.indexOf(type) >= 0) return "direct"
  if (CONVERTED_PREVIEW_TYPES.indexOf(type) >= 0) return "convert"
  return ""
}

function previewableImage(mimeType) {
  return imagePreviewMode(mimeType) !== ""
}

// A local path as a file URL. Every segment is escaped so a name containing
// `#`, `?` or `%` is not read as URL syntax.
function fileUrl(path) {
  return "file://" + String(path || "").split("/").map(encodeURIComponent).join("/")
}

function enqueueIncoming(queue, request) {
  var next = (queue || []).slice()
  if (!request || !request.requestId) return next
  for (var i = 0; i < next.length; i++) {
    if (next[i] && next[i].requestId === request.requestId) {
      next[i] = request
      return next
    }
  }
  next.push(request)
  return next
}

// Received texts set aside because a newer one took their place, most recent
// first: each returns to the screen as the one before it is copied or
// dismissed. Bounded so the list cannot grow without limit; past the bound
// the oldest text is dropped.
var MAX_HELD_TEXTS = 16
function holdText(held, text, sender) {
  var next = (held || []).slice(0, MAX_HELD_TEXTS - 1)
  next.unshift({text: String(text || ""), sender: String(sender || "")})
  return next
}

function removeIncoming(queue, requestId) {
  return (queue || []).filter(function(request) {
    return request && request.requestId !== requestId
  })
}

function currentIncoming(queue) {
  return queue && queue.length ? queue[0] : null
}

function hasIncoming(queue, requestId) {
  if (!requestId) return false
  return (queue || []).some(function(request) {
    return request && request.requestId === requestId
  })
}

// Clicking a notification asks the service to show what it announced: an
// incoming request (showRequest) or a finished receive (showResult). The
// service does so only while that request is pending or that result is still
// on screen. A notification helper older than --exec refuses the option before
// showing anything, so the plain notification is sent instead. Every value is
// a separate argument; bash never re-parses one as code, and the method comes
// from this fixed list. The IPC target is this fork's plugin id, the one
// Service.qml's IpcHandler answers to, not upstream's oma.nearby.
var PANEL_NOTIFICATION_METHODS = ["showRequest", "showResult"]

function panelNotificationCommand(method, id, notifyArgs) {
  if (!id || PANEL_NOTIFICATION_METHODS.indexOf(method) < 0) return ["omarchy-notification-send"].concat(notifyArgs)
  var script = 'id=$1; shift; omarchy-notification-send "$@" --exec omarchy-shell -q haseen.nearby-share ' + method + ' "$id" 2>/dev/null || exec omarchy-notification-send "$@"'
  return ["bash", "-c", script, "nearby-notify", String(id)].concat(notifyArgs)
}

function incomingNotificationCommand(requestId, notifyArgs) {
  return panelNotificationCommand("showRequest", requestId, notifyArgs)
}

// A received message that is exactly one web link, as any LocalSend sender
// shares a page, can be opened in the browser. Only http and https, with an ASCII host and no
// user name or password, and only printable ASCII after it: the host shown is
// then the host the browser opens, and "https://bank.example@evil.example" or
// a look-alike Unicode host is never offered. Anything else stays text to copy.
var MAX_LINK_LENGTH = 2048
var LINK_PATTERN = /^https?:\/\/([A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)*)(?::[0-9]{1,5})?(?:[\/?#][\x21-\x7e]*)?$/

function receivedLink(text) {
  var value = String(text || "").trim()
  if (value === "" || value.length > MAX_LINK_LENGTH) return null
  var match = LINK_PATTERN.exec(value)
  return match ? {url: value, host: match[1].toLowerCase()} : null
}

// What "show in folder" points at once a receive is on screen. One file is
// selected. Several files under one top-level folder select that folder, the
// one the sender chose. Anything else, such as several loose files, opens the
// save folder itself. A path outside the save folder is never offered.
function receivedTopEntry(saveDirectory, path) {
  var base = String(saveDirectory || "").replace(/\/+$/, "")
  var file = String(path || "")
  if (base === "" || file.indexOf(base + "/") !== 0) return ""
  var first = file.slice(base.length + 1).split("/")[0]
  return first === "" ? "" : base + "/" + first
}

function receivedShowTarget(saveDirectory, fileCount, lastPath, top, mixed) {
  var base = String(saveDirectory || "").replace(/\/+$/, "")
  if (base === "" || fileCount < 1) return null
  if (fileCount === 1 && receivedTopEntry(base, lastPath) !== "") return {mode: "item", path: String(lastPath)}
  if (!mixed && top !== "") return {mode: "item", path: top}
  return {mode: "folder", path: base}
}

function outgoingCommand(pending, transferId, pin) {
  if (!pending || !pending.device || (pending.kind !== "files" && pending.kind !== "text")) return null
  var command = {command:pending.kind === "files" ? "send_files" : "send_text", transfer_id:transferId, device:pending.device}
  if (pending.kind === "files") command.paths = (pending.paths || []).slice()
  else command.text = String(pending.text || "")
  if (typeof pin === "string" && pin !== "") command.pin = pin
  return command
}

function viewAfterOutgoing(hasPendingIncoming, terminalState) {
  return hasPendingIncoming ? "incoming" : terminalState
}

// ------------------------------------------------------------- shell.json
//
// Settings live in ~/.config/omarchy/shell.json and nowhere else.
//
// The service reads them from the config rather than waiting for a bar widget
// to hand them over. Widgets are built once per monitor and get their
// `settings` injected a tick after they are created, so a widget cannot report
// the persisted state at the moment it starts up, and several widgets
// reporting the same state is redundant rather than authoritative.
//
// These functions take the whole document, because the answer is spread across
// two places the host treats as one: an entry in bar.layout, and a marker in
// the top-level plugins[]. See barEntry.

// Every section Quattro lays widgets out in: upstream's list.
var SECTIONS = BAR_LAYOUT_SECTIONS

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value)
}

// A `var` property handed over by the host arrives as a QVariant, so a JSON
// array in it fails Array.isArray. Index by length instead.
function isArrayLike(value) {
  return !!value && typeof value === "object" && value.length !== undefined
}

// Util.canonicalWidgetId in the host is the identity function, so an id is its
// own canonical form. Not String(id) straight away: String(undefined) is
// "undefined", which would give every id-less entry the same phantom id.
function entryIdOf(entry) {
  var id = isPlainObject(entry) ? entry.id : entry
  return id === undefined || id === null ? "" : String(id)
}

// Everything an entry carries except its id -- the shape the host injects as a
// widget's `settings` and the shape it writes back. `items` is deliberately
// included: a write replaces the whole entry, so dropping it here would delete
// a drawer's contents on the first settings change.
function entrySettings(entry) {
  var out = {}
  if (!isPlainObject(entry)) return out
  for (var key in entry) if (key !== "id") out[key] = entry[key]
  return out
}

// Accepts either a whole shell.json document (`config.bar.layout`) or the bar
// config the host hands a plugin as shell.barConfig (`config.layout`), which is
// a copy of shellConfig.bar and has no `bar` of its own.
function layoutSectionsIn(config) {
  if (!isPlainObject(config)) return null
  var bar = isPlainObject(config.bar) ? config.bar : config
  return isPlainObject(bar.layout) ? bar.layout : null
}

// Every placement of one id in the layout, at any depth. Depth 0 is a section
// entry; deeper is a widget hosted inside another widget's `items[]`, which is
// how a drawer (t1nk33r.nook) carries the widgets it absorbed.
function collectLayoutMatches(list, id, depth, out) {
  if (!isArrayLike(list)) return out
  for (var i = 0; i < list.length; i++) {
    var entry = list[i]
    if (entryIdOf(entry) === id)
      out.push({ depth: depth, object: isPlainObject(entry), settings: entrySettings(entry) })
    if (isPlainObject(entry) && isArrayLike(entry.items))
      collectLayoutMatches(entry.items, id, depth + 1, out)
  }
  return out
}

function layoutMatchesIn(config, id) {
  var out = []
  var layout = layoutSectionsIn(config)
  if (!layout || id === "") return out
  for (var s = 0; s < SECTIONS.length; s++) collectLayoutMatches(layout[SECTIONS[s]], id, 0, out)
  return out
}

// The first plugins[] marker for this id, or null. Only an object marker can
// carry settings; the host writes `{id: ...}` over whatever was there.
function markerSettingsIn(config, id) {
  var plugins = isPlainObject(config) && isArrayLike(config.plugins) ? config.plugins : null
  if (!plugins || id === "") return null
  for (var i = 0; i < plugins.length; i++) {
    if (entryIdOf(plugins[i]) !== id) continue
    if (!isPlainObject(plugins[i])) continue
    return entrySettings(plugins[i])
  }
  return null
}

// The plugin's own settings, and where a write to them lands.
//
// Null means "shell.json has not been read yet", not "no settings": the shell
// only keeps this plugin loaded while an entry exists, so nothing found is a
// config that has not arrived rather than one that says nothing. Callers pair
// this with receiverEnabledIn, which reports off for null -- the two together
// distinguish "not configured" from "configured off".
//
// `source` is the entry shell.qml:1078 updateEntryInline() would write, and the
// merge precedence is that same order, so what the plugin reads back is what it
// wrote:
//
//   layout  a top-level object entry in bar.layout. Every top-level match is
//           overwritten with the same value, so the first one is the truth.
//   plugins the plugins[] marker, used when no top-level object entry matches.
//           A bare string in bar.layout is not a write target: the host matches
//           entries through entry.id, which a string does not have.
//   items   hosted inside a drawer and with no marker. The host writes nothing,
//           so a settings change cannot persist; entryWritable reports false.
//
// A drawer's items[] entry is the lowest precedence because the host never
// writes it, which is also how t1nk33r.nook reads a widget it hosts
// (LayoutModel.js hostedSettings).
//
// Kept over the upstream barEntry()/parseShellConfig()/hasStringBarEntry()/
// promoteStringBarEntry() set, which this local rewrite replaces: the two
// cannot coexist, so the local change wins here.
function barEntry(config, pluginId) {
  var id = String(pluginId || "")
  if (id === "") return null
  var matches = layoutMatchesIn(config, id)
  var marker = markerSettingsIn(config, id)
  if (!matches.length && marker === null) return null

  var top = null
  var nested = []
  for (var m = 0; m < matches.length; m++) {
    if (matches[m].depth === 0) {
      if (top === null && matches[m].object) top = matches[m].settings
      continue
    }
    nested.push(matches[m])
  }
  // Deepest first, so a shallower host's entry wins over the one it nests.
  nested.sort(function(left, right) { return right.depth - left.depth })

  var settings = {}
  var layers = nested.map(function(match) { return match.settings })
  if (marker !== null) layers.push(marker)
  if (top !== null) layers.push(top)
  for (var l = 0; l < layers.length; l++)
    for (var key in layers[l]) settings[key] = layers[l][key]

  return {
    id: id,
    settings: settings,
    source: top !== null ? "layout" : (marker !== null ? "plugins" : "items"),
    // The write target's own keys. A write replaces the whole entry, so it has
    // to resend them -- and only them, or the merged view's foreign keys would
    // be copied onto a target that never held them.
    targetSettings: top !== null ? top : (marker !== null ? marker : {})
  }
}

// Whether a settings write can land anywhere. False for a widget a drawer hosts
// with no plugins[] marker beside it: updateEntryInline() searches bar.layout's
// top level and plugins[], never a drawer's items, so there is nothing to write.
function entryWritable(entry) {
  return !!entry && (entry.source === "layout" || entry.source === "plugins")
}

// The plugins[] markers are not on any 4.0.3 plugin API surface --
// services/PluginShellApi.qml carries barConfig (a copy of shellConfig.bar) and
// no shellConfig, and services/PluginRegistryApi.qml carries this plugin's
// manifest and nothing else -- so the service reads the document the host
// writes. Parsing is here, where it can be tested, rather than in the QML.
//
// Null is "unreadable", which the service holds as not-yet-known rather than as
// an empty config: an unreadable shell.json must not start a receiver the user
// turned off.
function shellConfigIn(text) {
  var raw = String(text || "")
  if (raw.trim() === "") return null
  var parsed = null
  try { parsed = JSON.parse(raw) } catch (e) { return null }
  return isPlainObject(parsed) ? parsed : null
}

// Receiving is on unless the entry says otherwise, and off until the entry
// exists at all, so a persisted "off" cannot be missed while the config is
// still loading. Off with no entry and off with a persisted false read the
// same here on purpose -- the pair (barEntry() !== null, this) is what tells
// them apart, and both mean "do not start the helper".
function receiverEnabledIn(entry) {
  return !!entry && !!entry.settings && entry.settings.receiverEnabled !== false
}

// Remote device names arrive from unauthenticated LAN advertisements, and the
// shared Omarchy UI kit renders Button.text and PanelHero.title/meta with Qt's
// default AutoText, which turns anything that looks like markup into markup.
// The plugin cannot set textFormat on those elements, so names are neutralised
// here instead -- once, at the boundary, covering every downstream sink.
// ROBUSTNESS.md item 10 requires such names render literally.
function displayName(value, limit) {
  var text = String(value === undefined || value === null ? "" : value)
  var max = Number(limit || 64)
  text = text.replace(/[<>]/g, "").replace(/[\x00-\x1F\x7F]/g, " ")
  text = text.replace(/\s+/g, " ").trim()
  // Keep a name that reaches another program from being parsed as an option.
  // Interior hyphens are ordinary text and must survive.
  text = text.replace(/^[-+]+/, "").trim()
  if (text.length > max) text = text.slice(0, max - 1) + "\u2026"
  return text
}

// Where the advertised name comes from. Only the mode and the custom string are
// persisted; hostname and generated are derived, so they cannot go stale.
function deviceNameModeIn(entry) {
  var mode = entry && entry.settings ? String(entry.settings.deviceNameMode || "") : ""
  return (mode === "hostname" || mode === "generated" || mode === "custom") ? mode : "hostname"
}

function customDeviceNameIn(entry) {
  return entry && entry.settings ? String(entry.settings.deviceName || "") : ""
}

// Deterministic from the seed. A name that changed on every launch would appear
// on the phone as a brand-new device each time, so this is seeded rather than
// random and needs no persistence of its own.
function generatedDeviceName(seed) {
  var adjectives = ["Amber", "Brisk", "Calm", "Copper", "Dusty", "Eager", "Fleet", "Glass",
                    "Hazel", "Ivory", "Jolly", "Keen", "Lucky", "Mellow", "Noble", "Olive",
                    "Plucky", "Quiet", "Rapid", "Silver", "Tidy", "Umber", "Vivid", "Warm"]
  var nouns = ["Otter", "Badger", "Falcon", "Heron", "Lynx", "Marten", "Osprey", "Puffin",
               "Raven", "Shrew", "Stoat", "Tern", "Vole", "Weasel", "Wren", "Ibis",
               "Kestrel", "Magpie", "Nuthatch", "Pika", "Quail", "Redwing", "Sable", "Teal"]
  var text = String(seed || "")
  var hash = 0
  for (var i = 0; i < text.length; i++) hash = ((hash * 31) + text.charCodeAt(i)) >>> 0
  return adjectives[hash % adjectives.length] + " " + nouns[(hash >>> 8) % nouns.length]
}

// Never returns empty: an empty alias makes the helper advertise nothing useful,
// so every branch falls through to a generated name rather than to "".
function resolveDeviceName(entry, hostname, seed) {
  var mode = deviceNameModeIn(entry)
  var custom = displayName(customDeviceNameIn(entry), 32)
  var host = displayName(hostname, 32)
  if (mode === "custom" && custom !== "") return custom
  if (mode === "generated") return generatedDeviceName(seed || host || "nearby")
  if (host !== "") return host
  return generatedDeviceName(seed || "nearby")
}

// The folder for received files, when the entry names one. The helper ignores
// a relative location, so one is treated here as no choice at all rather than
// shown as a folder that would not be used.
function downloadDirIn(settings) {
  var value = settings ? settings.downloadDir : ""
  return typeof value === "string" && value.charAt(0) === "/" ? value : ""
}

// Whether a folder is the home directory or one that contains it. Received
// files and folders keep the names their sender gave them, and only a name that
// is already taken is changed, so saving straight into such a folder would let
// an accepted transfer add files and folders among the user's own. The paths
// are compared as written, without following links.
function containsHome(path, home) {
  function segments(value) {
    var kept = []
    String(value || "").split("/").forEach(function(segment) {
      if (segment === "..") kept.pop()
      else if (segment !== "" && segment !== ".") kept.push(segment)
    })
    return kept
  }
  var folder = segments(path), target = segments(home)
  return folder.length <= target.length && folder.every(function(segment, index) { return segment === target[index] })
}

// A folder's own name, short enough for a button: the kit's buttons do not
// elide, and the full path is shown in the tooltip.
function folderName(path) {
  var name = String(path || "").replace(/\/+$/, "").split("/").pop() || "/"
  return name.length > 24 ? name.slice(0, 23) + "…" : name
}

function helperVersionMatches(pluginVersion, helperVersion) {
  return String(pluginVersion || "") !== "" && String(pluginVersion) === String(helperVersion || "")
}

// Nearby's release process only ever produces MAJOR.MINOR.PATCH with an
// optional prerelease suffix, so that is all this reads. Anything else is
// null, which callers treat as unknown rather than as equal: a version that
// cannot be read is not one the plugin can vouch for.
function parseVersion(value) {
  const match = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/.exec(String(value || "").trim())
  if (!match) return null
  return {
    release: [Number(match[1]), Number(match[2]), Number(match[3])],
    prerelease: match[4] ? match[4].split(".") : []
  }
}

// SemVer precedence: numeric fields compare as numbers, a prerelease sorts
// before the release it leads up to, and prerelease identifiers compare as
// numbers when both are numeric and as text otherwise.
function compareVersions(left, right) {
  const a = parseVersion(left)
  const b = parseVersion(right)
  if (!a || !b) return null
  for (var i = 0; i < 3; i++) {
    if (a.release[i] !== b.release[i]) return a.release[i] < b.release[i] ? -1 : 1
  }
  if (a.prerelease.length === 0 || b.prerelease.length === 0) {
    if (a.prerelease.length === b.prerelease.length) return 0
    return a.prerelease.length === 0 ? 1 : -1
  }
  const longest = Math.max(a.prerelease.length, b.prerelease.length)
  for (var j = 0; j < longest; j++) {
    if (j >= a.prerelease.length) return -1
    if (j >= b.prerelease.length) return 1
    const x = a.prerelease[j]
    const y = b.prerelease[j]
    const xNumeric = /^\d+$/.test(x)
    const yNumeric = /^\d+$/.test(y)
    if (xNumeric && yNumeric) {
      if (Number(x) !== Number(y)) return Number(x) < Number(y) ? -1 : 1
      continue
    }
    if (xNumeric !== yNumeric) return xNumeric ? -1 : 1
    if (x !== y) return x < y ? -1 : 1
  }
  return 0
}

// A helper is good enough when it is at least the oldest one this plugin knows
// how to drive. This keeps plugin-only releases compatible with the independently
// versioned helper. An unreadable version on either side is still a refusal.
function helperSatisfies(requiredVersion, helperVersion) {
  const order = compareVersions(helperVersion, requiredVersion)
  return order !== null && order >= 0
}

function manifestVersion(text, pluginId) {
  try {
    const manifest = JSON.parse(String(text || ""))
    if (String(manifest.id || "") !== String(pluginId || "")) return ""
    return String(manifest.version || "")
  } catch (_) {
    return ""
  }
}

// The oldest helper this plugin can drive, declared beside the version it
// ships with. Absent means "the shipped version", which is the rule the plugin
// followed before the field existed and the safe reading of a manifest that
// predates it.
function manifestMinHelperVersion(text, pluginId) {
  try {
    const manifest = JSON.parse(String(text || ""))
    if (String(manifest.id || "") !== String(pluginId || "")) return ""
    return String(manifest.minHelperVersion || "")
  } catch (_) {
    return ""
  }
}

// The helper's stderr lines that trace ordinary progress: discovery timings,
// selected interfaces and peers found. They go to the shell log at debug
// level. Everything else, including any line not listed here, is treated as
// a problem and keeps warning level, so a new or unexpected message is never
// quietened by mistake.
const ROUTINE_HELPER_LINES = [
  /^discovery (started|finished|cancelled|stopped): \+\d+ ms$/,
  /^initial multicast sent: \+\d+ ms$/,
  /^grace period finished: \+\d+ ms$/,
  /^HTTP fallback (started: \+\d+ ms|skipped: .*)$/,
  /^HTTP scan finished: \+\d+ ms$/,
  /^HTTP peer found: /,
  /^full subnet scan started: \+\d+ ms$/,
  /^subnets selected: /,
  /^cached candidates: /,
  /^cached probe (started|failed): /,
  /^cached peer confirmed: /,
  /^CACHE (HIT|MISS): /,
  /^peer (discovered via multicast|emitted to frontend): /,
  /^peer registered: /,
  /^interfaces selected:$/,
  /^ {2}[^ ][^>]* \([^()]*\)$/,
  /^announce: [^>]* -> sent$/,
  /^removed \d+ stale Nearby partial files$/
]

function helperLogLevel(line) {
  const text = String(line === undefined || line === null ? "" : line)
  for (let i = 0; i < ROUTINE_HELPER_LINES.length; i++) {
    if (ROUTINE_HELPER_LINES[i].test(text)) return "debug"
  }
  return "warn"
}

if (typeof module !== "undefined") module.exports = { parseLine, upsertDevice, snapshotDevices, iconFor, formatBytes, failureText, incomingMessage, incomingSummary, notificationText, plainName, notificationDue, progressSamples, progressRate, formatDuration, progressDetail, imagePreviewMode, previewableImage, fileUrl, enqueueIncoming, holdText, MAX_HELD_TEXTS, removeIncoming, currentIncoming, hasIncoming, incomingNotificationCommand, panelNotificationCommand, receivedLink, receivedTopEntry, receivedShowTarget, outgoingCommand, viewAfterOutgoing, barEntry, entryWritable, shellConfigIn, receiverEnabledIn, displayName, deviceNameModeIn, customDeviceNameIn, generatedDeviceName, resolveDeviceName, downloadDirIn, containsHome, folderName, helperVersionMatches, compareVersions, helperSatisfies, manifestVersion, manifestMinHelperVersion, helperLogLevel, MAX_DEVICES }
