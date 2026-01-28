import { loadIpa } from "./ipaViewer.js";

const fileInput = document.getElementById("fileInput");
const fileNameEl = document.getElementById("fileName");
const statusEl = document.getElementById("status");

const bundleIdEl = document.getElementById("bundleId");
const bundleNameEl = document.getElementById("bundleName");
const versionEl = document.getElementById("version");
const buildEl = document.getElementById("build");
const minIosEl = document.getElementById("minIos");
const devicesEl = document.getElementById("devices");
const compat32bitEl = document.getElementById("compat32bit");
const softwareVersionExternalIdEl = document.getElementById(
  "softwareVersionExternalId"
);
const showPlistsOnlyEl = document.getElementById("showPlistsOnly");

const filesListEl = document.getElementById("filesList");
const fileCountEl = document.getElementById("fileCount");

let allEntries = [];

function resetView() {
  bundleIdEl.textContent = "—";
  bundleNameEl.textContent = "—";
  versionEl.textContent = "—";
  buildEl.textContent = "—";
  minIosEl.textContent = "—";
  devicesEl.textContent = "—";
  compat32bitEl.textContent = "—";
  softwareVersionExternalIdEl.textContent = "—";
  allEntries = [];
  filesListEl.innerHTML = "";
  fileCountEl.textContent = "";
  statusEl.textContent = "";
  if (showPlistsOnlyEl) {
    showPlistsOnlyEl.checked = false;
  }
}

function formatSize(bytes) {
  if (bytes == null) return "";
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(2)} MB`;
}

function guessType(path) {
  const parts = path.split("/");
  const name = parts[parts.length - 1] || "";
  const extMatch = name.match(/\.([^.]+)$/);
  const ext = extMatch ? extMatch[1].toLowerCase() : "";

  if (!ext) return "dir/file";
  if (["plist"].includes(ext)) return "plist";
  if (["png", "jpg", "jpeg", "gif", "heic"].includes(ext)) return "image";
  if (["app", "framework", "dylib"].includes(ext)) return "binary";
  if (["json", "js", "ts", "css", "xml", "txt", "html"].includes(ext))
    return "text";
  if (["ipa", "zip"].includes(ext)) return "archive";
  return ext;
}

function updateInfoPanel(info) {
  bundleIdEl.textContent = info.bundleId || "—";
  bundleNameEl.textContent =
    info.displayName || info.bundleName || info.bundleId || "—";
  versionEl.textContent = info.version || "—";
  buildEl.textContent = info.build || "—";
  softwareVersionExternalIdEl.textContent =
    info.softwareVersionExternalId || "—";
  minIosEl.textContent = info.minOS || "—";
  devicesEl.textContent = info.devices || "—";
  compat32bitEl.textContent = info.compat32Bit || "—";
}

function renderFiles(entries) {
  filesListEl.innerHTML = "";
  if (!entries || !entries.length) {
    fileCountEl.textContent = "No files";
    return;
  }

  fileCountEl.textContent = `${entries.length} item${
    entries.length !== 1 ? "s" : ""
  }`;

  for (const e of entries) {
    const row = document.createElement("div");
    row.className = "file-row";

    const pathEl = document.createElement("div");
    pathEl.className = "file-path";
    pathEl.textContent = e.name;

    const typeEl = document.createElement("div");
    typeEl.className = "file-type";
    typeEl.textContent = guessType(e.name);

    const sizeEl = document.createElement("div");
    sizeEl.className = "file-size";
    sizeEl.textContent = e.dir ? "" : formatSize(e.size);

    row.appendChild(pathEl);
    row.appendChild(typeEl);
    row.appendChild(sizeEl);
    filesListEl.appendChild(row);
  }
}

function applyFilterAndRender() {
  const entriesToShow = showPlistsOnlyEl && showPlistsOnlyEl.checked
    ? allEntries.filter((e) => /\.plist$/i.test(e.name))
    : allEntries;

  renderFiles(entriesToShow);
}

if (showPlistsOnlyEl) {
  showPlistsOnlyEl.addEventListener("change", () => {
    applyFilterAndRender();
  });
}

fileInput.addEventListener("change", async (event) => {
  const file = event.target.files && event.target.files[0];
  resetView();

  if (!file) {
    fileNameEl.textContent = "";
    return;
  }

  fileNameEl.textContent = file.name;
  statusEl.textContent = "Reading IPA…";

  try {
    const { info, entries } = await loadIpa(file, (message) => {
      statusEl.textContent = message;
    });

    updateInfoPanel(info || {});
    allEntries = entries || [];
    applyFilterAndRender();
    statusEl.textContent =
      info && info.rawPlistFound
        ? "Info.plist parsed"
        : "Loaded IPA (Info.plist not found or unreadable)";
  } catch (err) {
    console.error(err);
    statusEl.textContent = "Failed to read IPA";
  }
});