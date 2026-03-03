/// NOTE: The leading "///" is just to ensure uniqueness for the search; it will be removed in replacement.
import { loadIpa } from "./ipaViewer.js";
import plist from "plist";
import JSZip from "jszip";
import bplist from "bplist-parser";
import { Buffer } from "buffer";

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const fileInput = document.getElementById("fileInput");
const fileNameEl = document.getElementById("fileName");
const statusEl = document.getElementById("status");
const appIconEl = document.getElementById("appIcon");

const bundleIdEl = document.getElementById("bundleId");
const bundleNameEl = document.getElementById("bundleName");
const bundleNameInputEl = document.getElementById("bundleNameInput");
const versionEl = document.getElementById("version");
const buildEl = document.getElementById("build");
const minIosEl = document.getElementById("minIos");
const minIosInputEl = document.getElementById("minIosInput");
const devicesEl = document.getElementById("devices");
const compat32bitEl = document.getElementById("compat32bit");
const softwareVersionExternalIdEl = document.getElementById(
  "softwareVersionExternalId"
);
const aiPromptInputEl = document.getElementById("aiPromptInput");
const aiRunBtnEl = document.getElementById("aiRunBtn");
const animationModeToggleEl = document.getElementById("animationModeToggle");
const aiSearchInputEl = document.getElementById("aiSearchInput");
const aiSearchBtnEl = document.getElementById("aiSearchBtn");
const aiSearchResultsEl = document.getElementById("aiSearchResults");
const showPlistsOnlyEl = document.getElementById("showPlistsOnly");
const showCafOnlyEl = document.getElementById("showCafOnly");
const showPngOnlyEl = document.getElementById("showPngOnly");
const modifyToggleEl = document.getElementById("modifyToggle");
const downloadBtnEl = document.getElementById("downloadBtn");

const filesListEl = document.getElementById("filesList");
const fileCountEl = document.getElementById("fileCount");

let allEntries = [];
let currentZip = null;
let modifyMode = false;
let currentFileName = "";
let currentInfo = null;

function resetView() {
  if (appIconEl) {
    appIconEl.src = "";
    appIconEl.style.visibility = "hidden";
  }
  bundleIdEl.textContent = "—";
  bundleNameEl.textContent = "—";
  if (bundleNameInputEl) {
    bundleNameInputEl.value = "";
    bundleNameInputEl.style.display = "none";
    bundleNameEl.style.display = "";
  }
  versionEl.textContent = "—";
  buildEl.textContent = "—";
  minIosEl.textContent = "—";
  if (minIosInputEl) {
    minIosInputEl.value = "";
    minIosInputEl.style.display = "none";
    minIosEl.style.display = "";
  }
  devicesEl.textContent = "—";
  compat32bitEl.textContent = "—";
  softwareVersionExternalIdEl.textContent = "—";
  allEntries = [];
  filesListEl.innerHTML = "";
  fileCountEl.textContent = "";
  statusEl.textContent = "";
  currentZip = null;
  modifyMode = false;
  currentFileName = "";
  currentInfo = null;
  if (showPlistsOnlyEl) {
    showPlistsOnlyEl.checked = false;
  }
  if (showCafOnlyEl) {
    showCafOnlyEl.checked = false;
  }
  if (showPngOnlyEl) {
    showPngOnlyEl.checked = false;
  }
  if (modifyToggleEl) {
    modifyToggleEl.classList.remove("active");
    modifyToggleEl.textContent = "Modify";
  }
  if (downloadBtnEl) {
    downloadBtnEl.style.display = "none";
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
  const name =
    info.displayName || info.bundleName || info.bundleId || "—";
  bundleNameEl.textContent = name;
  if (bundleNameInputEl) {
    bundleNameInputEl.value = name === "—" ? "" : name;
  }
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
    if (modifyMode) {
      row.classList.add("modify-mode");
    }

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

    if (modifyMode && currentZip && !e.dir) {
      const actionsEl = document.createElement("div");
      actionsEl.className = "file-actions";

      const downloadBtn = document.createElement("button");
      downloadBtn.type = "button";
      downloadBtn.className = "file-action-button";
      downloadBtn.textContent = "Download";
      downloadBtn.addEventListener("click", async () => {
        if (!currentZip) return;
        const entry = currentZip.file(e.name);
        if (!entry) return;
        try {
          const blob = await entry.async("blob");
          const url = URL.createObjectURL(blob);
          const a = document.createElement("a");
          a.href = url;

          const parts = e.name.split("/");
          const fileName = parts[parts.length - 1] || "file";
          a.download = fileName;

          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          URL.revokeObjectURL(url);
        } catch (err) {
          console.error("Failed to download file", err);
        }
      });

      const deleteBtn = document.createElement("button");
      deleteBtn.type = "button";
      deleteBtn.className = "file-action-button";
      deleteBtn.textContent = "Delete";
      deleteBtn.addEventListener("click", () => {
        if (!currentZip) return;
        currentZip.remove(e.name);
        refreshEntriesFromZip();
      });

      const replaceInput = document.createElement("input");
      replaceInput.type = "file";
      replaceInput.style.display = "none";
      replaceInput.addEventListener("change", async (ev) => {
        const file = ev.target.files && ev.target.files[0];
        if (!file || !currentZip) return;
        const buf = await file.arrayBuffer();
        currentZip.file(e.name, new Uint8Array(buf));
        refreshEntriesFromZip();
        replaceInput.value = "";
      });

      const replaceBtn = document.createElement("button");
      replaceBtn.type = "button";
      replaceBtn.className = "file-action-button";
      replaceBtn.textContent = "Replace";
      replaceBtn.addEventListener("click", () => {
        replaceInput.click();
      });

      const renameBtn = document.createElement("button");
      renameBtn.type = "button";
      renameBtn.className = "file-action-button";
      renameBtn.textContent = "Rename";
      renameBtn.addEventListener("click", async () => {
        if (!currentZip) return;
        const newName = window.prompt("New file name", e.name);
        if (!newName || newName === e.name) return;
        const oldEntry = currentZip.file(e.name);
        if (!oldEntry) return;
        const data = await oldEntry.async("uint8array");
        currentZip.file(newName, data);
        currentZip.remove(e.name);
        refreshEntriesFromZip();
      });

      actionsEl.appendChild(downloadBtn);
      actionsEl.appendChild(deleteBtn);
      actionsEl.appendChild(replaceBtn);
      actionsEl.appendChild(renameBtn);
      actionsEl.appendChild(replaceInput);

      row.appendChild(actionsEl);
    }

    filesListEl.appendChild(row);
  }
}

function applyFilterAndRender() {
  let entriesToShow = allEntries;

  if (showPlistsOnlyEl && showPlistsOnlyEl.checked) {
    entriesToShow = entriesToShow.filter((e) => /\.plist$/i.test(e.name));
  }

  if (showCafOnlyEl && showCafOnlyEl.checked) {
    entriesToShow = entriesToShow.filter((e) => /\.caf$/i.test(e.name));
  }

  if (showPngOnlyEl && showPngOnlyEl.checked) {
    entriesToShow = entriesToShow.filter((e) => /\.png$/i.test(e.name));
  }

  renderFiles(entriesToShow);
}

function refreshEntriesFromZip() {
  if (!currentZip) return;
  const entries = [];
  currentZip.forEach((relativePath, zipEntry) => {
    entries.push({
      name: relativePath,
      dir: zipEntry.dir,
      size:
        zipEntry._data && typeof zipEntry._data.uncompressedSize === "number"
          ? zipEntry._data.uncompressedSize
          : undefined,
    });
  });
  allEntries = entries;
  applyFilterAndRender();
}

async function buildNewAppWithAi(prompt) {
  if (!prompt) return;

  if (aiRunBtnEl) {
    aiRunBtnEl.disabled = true;
  }
  statusEl.textContent = "AI designing new app (early access)…";

  // Small deliberate delay so building feels substantial
  await sleep(600);

  const legacyIos6Requested = /ios\s*6(\.0)?/i.test(prompt);

  try {
    const completion = await websim.chat.completions.create({
      messages: [
        {
          role: "system",
          content:
            'You design a realistic iOS app bundle structure for an IPA-like ZIP.\n' +
            'You cannot provide compiled binaries, so the result will NOT be directly installable on a real device,\n' +
            'and any IPA you design here is for inspection, education, and tooling tests only (it will typically fail with install errors such as "Installation service internal error").\n' +
            'but your structure, Info.plist, and resources must look like a real iOS app.\n' +
            '\n' +
            'Key IPA / .app basics you MUST follow:\n' +
            '- There is a Payload/ folder, containing exactly one <AppName>.app folder.\n' +
            '- Inside the .app there is an Info.plist with correct iOS keys.\n' +
            '- CFBundleIdentifier is a reverse-DNS string (e.g. "com.example.game").\n' +
            '- CFBundleName / CFBundleDisplayName are short user-visible names.\n' +
            '- CFBundleExecutable is the binary name (string only; you do NOT create that binary).\n' +
            '- MinimumOSVersion must be a realistic iOS version string like "6.0", "9.0", "12.0".\n' +
            '\n' +
            'All source code files you describe MUST be written in Objective-C using real iOS SDK APIs available on the chosen MinimumOSVersion.\n' +
            '- Use UIKit (and Foundation/CoreGraphics/etc.) with import syntax like #import <UIKit/UIKit.h>.\n' +
            '- For classic setups, include an AppDelegate, a main.m that calls UIApplicationMain, and at least one UIViewController subclass.\n' +
            '- Use APIs that actually existed for that iOS SDK (e.g. for iOS 6 use pre-Auto Layout-era patterns or very early Auto Layout, avoid modern classes like UIStackView or UIScene).\n' +
            '\n' +
            'Remember that Objective-C extends C with Smalltalk-style message passing and a dynamic runtime: you freely mix C functions/structs with Objective-C classes and methods in the same files, you send messages like [myObject sayHello], and the runtime handles object creation, message dispatch, introspection, and ARC-managed memory at runtime; write your example code in that idiomatic style, using properties, categories, protocols, and fast enumeration where natural, as you would in a real Cocoa Touch (UIKit + Foundation) project.\n' +
            '\n' +
            'You MUST consider deployment target and CPU architecture when choosing APIs (but always stay in Objective-C):\n' +
            '- For minOS <= 7.0: use Objective-C + UIKit only, avoid Swift and modern APIs.\n' +
            '- For 7.1 <= minOS < 11.0: use Objective-C with APIs that existed in those OS versions; do not use Swift.\n' +
            '- For minOS >= 11.0: you may use newer UIKit features, but still express code in Objective-C.\n' +
            '\n' +
            'Architectures must align with the MinimumOSVersion:\n' +
            '- For minOS <= 7.0: architectures should effectively be "armv7".\n' +
            '- For 7.1 <= minOS < 11.0: architectures should be "armv7 + arm64" (to support older + newer devices).\n' +
            '- For minOS >= 11.0: architectures should be "arm64 only".\n' +
            'If the user explicitly requests iOS 6, you MUST pick a minOS of "6.0" and architectures of "armv7", and you MUST target realistic iOS 6 SDK APIs in Objective-C.\n' +
            '\n' +
            'Respond ONLY with JSON, no extra text, using this schema:\n' +
            '{\n' +
            '  "appName": "string",\n' +
            '  "bundleId": "string",\n' +
            '  "minOS": "string",\n' +
            '  "architectures": "string",      // e.g. "armv7", "armv7 + arm64", "arm64 only"\n' +
            '  "files": [\n' +
            '    {\n' +
            '      "path": "string",              // relative to the .app folder, e.g. "Main.m" or "Classes/AppDelegate.m" or "Assets/background.png"\n' +
            '      "kind": "text" | "image",     // type of file\n' +
            '      "content": "string?",         // required when kind == "text"; Objective-C source, plist XML, or other text\n' +
            '      "imagePrompt": "string?"      // required when kind == "image"\n' +
            '    }\n' +
            '  ]\n' +
            '}\n' +
            "Keep the structure small and simple. Prefer a single scene or view implementation,\n" +
            "and a few resources. Ensure minOS is a realistic iOS version string like '6.0', '9.0', or '12.0', and ensure all code is Objective-C using APIs valid for that OS.\n",
        },
        {
          role: "user",
          content: JSON.stringify({ prompt, legacyIos6Requested }),
        },
      ],
      json: true,
    });

    // Extra delay to simulate deeper planning / building
    await sleep(800);

    let design;
    try {
      design = JSON.parse(completion.content);
    } catch (e) {
      console.error("Failed to parse AI build JSON", e, completion);
      statusEl.textContent = "AI returned invalid app design JSON";
      return;
    }

    const appName =
      (design && typeof design.appName === "string" && design.appName.trim()) ||
      "AI App";
    const bundleId =
      (design &&
        typeof design.bundleId === "string" &&
        design.bundleId.trim()) ||
      "com.example.aiapp";
    let minOS =
      (design && typeof design.minOS === "string" && design.minOS.trim()) ||
      "12.0";

    // Enforce iOS 6 compatibility if explicitly requested
    if (legacyIos6Requested) {
      minOS = "6.0";
    }

    const minOsNum = parseFloat(minOS);
    let architecturesFromDesign =
      (design &&
        typeof design.architectures === "string" &&
        design.architectures.trim()) ||
      "";

    // Derive architectures from MinimumOSVersion for realism and compatibility.
    // This always takes precedence over a conflicting AI suggestion.
    let architectures = architecturesFromDesign;
    if (!Number.isNaN(minOsNum)) {
      if (minOsNum <= 7) {
        architectures = "armv7";
      } else if (minOsNum < 11) {
        architectures = "armv7 + arm64";
      } else {
        architectures = "arm64 only";
      }
    } else if (!architectures) {
      // Fallback when minOS cannot be parsed
      architectures = "armv7 + arm64";
    }

    const files = Array.isArray(design.files) ? design.files : [];

    const appFolder = `${appName}.app`;
    const zip = new JSZip();

    // Build a basic Info.plist
    const requiredCapabilities = [];

    // Derive required CPU capabilities from the architecture string
    const archLower = architectures.toLowerCase();
    if (archLower.includes("armv7")) {
      requiredCapabilities.push("armv7");
    }
    if (archLower.includes("arm64")) {
      requiredCapabilities.push("arm64");
    }

    const infoPlistObj = {
      CFBundleIdentifier: bundleId,
      CFBundleName: appName,
      CFBundleDisplayName: appName,
      CFBundleShortVersionString: "1.0",
      CFBundleVersion: "1",
      MinimumOSVersion: minOS,
      UIDeviceFamily: [1], // iPhone by default
      CFBundleExecutable: appName.replace(/\s+/g, ""),
    };

    if (requiredCapabilities.length > 0) {
      infoPlistObj.UIRequiredDeviceCapabilities = requiredCapabilities;
    }

    const infoXml = plist.build(infoPlistObj);
    const infoPlistPath = `Payload/${appFolder}/Info.plist`;
    zip.file(infoPlistPath, infoXml);

    statusEl.textContent = `AI generating app files (iOS ${minOS}, ${architectures})…`;

    // Add AI-designed files
    for (const f of files) {
      if (!f || typeof f.path !== "string") continue;
      const relPath = f.path.replace(/^\/+/, "");
      let fullPath = relPath;
      if (!/^Payload\//i.test(relPath)) {
        fullPath = `Payload/${appFolder}/${relPath}`;
      }

      if (f.kind === "text" && typeof f.content === "string") {
        zip.file(fullPath, f.content);
      } else if (f.kind === "image" && typeof f.imagePrompt === "string") {
        try {
          // Small delay per image to simulate heavier work
          await sleep(300);

          const imageResult = await websim.imageGen({
            prompt: f.imagePrompt,
            transparent: false,
          });
          if (!imageResult || !imageResult.url) continue;

          const response = await fetch(imageResult.url);
          const blob = await response.blob();
          const arrayBuffer = await blob.arrayBuffer();
          const uint8 = new Uint8Array(arrayBuffer);
          zip.file(fullPath, uint8);
        } catch (err) {
          console.error("Failed to generate AI image for", fullPath, err);
        }
      }
    }

    statusEl.textContent = "Building AI-generated IPA (including architecture metadata)…";
    const blob = await zip.generateAsync({ type: "blob" });

    // Load the generated IPA through the existing pipeline
    const { info, entries, zip: loadedZip } = await loadIpa(blob, (message) => {
      statusEl.textContent = message;
    });

    currentZip = loadedZip || null;
    currentInfo = info || null;
    allEntries = entries || [];
    currentFileName = `${appName.replace(/\s+/g, "") || "ai-app"}.ipa`;
    fileNameEl.textContent = currentFileName;
    if (injectorCurrentIpaLabelEl) {
      injectorCurrentIpaLabelEl.textContent = currentFileName;
    }

    // Show icon if available
    if (appIconEl) {
      if (currentInfo && currentInfo.iconPath && currentZip) {
        try {
          const entry = currentZip.file(currentInfo.iconPath);
          if (entry) {
            const iconBlob = await entry.async("blob");
            const url = URL.createObjectURL(iconBlob);
            appIconEl.src = url;
            appIconEl.style.visibility = "visible";
          } else {
            appIconEl.src = "";
            appIconEl.style.visibility = "hidden";
          }
        } catch (e) {
          console.error("Failed to load AI app icon", e);
          appIconEl.src = "";
          appIconEl.style.visibility = "hidden";
        }
      } else {
        appIconEl.src = "";
        appIconEl.style.visibility = "hidden";
      }
    }

    updateInfoPanel(currentInfo || {});
    applyEditableFieldsVisibility();
    applyFilterAndRender();

    statusEl.textContent = `AI app created for iOS ${minOS} (${architectures}). You can now modify or download it, but it is a placeholder bundle and will not install on a real device without a real compiled binary and proper signing.`;
  } catch (err) {
    console.error("AI build failed", err);
    statusEl.textContent = "AI app build failed";
  } finally {
    if (aiRunBtnEl) {
      aiRunBtnEl.disabled = false;
    }
  }
}

async function generateImageBytesFromPrompt(prompt, seed) {
  try {
    const imageResult = await websim.imageGen({
      prompt,
      transparent: false,
      ...(typeof seed === "number" ? { seed } : {}),
    });
    if (!imageResult || !imageResult.url) return null;
    const response = await fetch(imageResult.url);
    const blob = await response.blob();
    const arrayBuffer = await blob.arrayBuffer();
    return new Uint8Array(arrayBuffer);
  } catch (err) {
    console.error("Failed to generate image from prompt", err);
    return null;
  }
}

async function generateAnimationFrameBytes(imagePrompt, frameIndex, totalFrames, baseSeed) {
  const frameNumber = frameIndex + 1;
  const prompt =
    `${imagePrompt} (animation frame ${frameNumber} of ${totalFrames}, ` +
    `same character and style, smooth sequence)`;
  const seed = typeof baseSeed === "number" ? baseSeed + frameIndex : undefined;
  return generateImageBytesFromPrompt(prompt, seed);
}

async function replaceAnimationSequenceInZip(zip, path, imagePrompt) {
  if (!zip || !path || !imagePrompt) return false;

  // Extract directory, prefix, numeric frame and extension from the basename
  const lastSlash = path.lastIndexOf("/");
  const dir = lastSlash >= 0 ? path.slice(0, lastSlash + 1) : "";
  const basename = lastSlash >= 0 ? path.slice(lastSlash + 1) : path;

  const m = basename.match(/^(.*?)(\d+)(\.[^./]+)$/);
  if (!m) {
    return false; // Not a numbered frame file
  }

  const prefix = m[1];
  const frameDigits = m[2];
  const ext = m[3];

  const frames = [];

  zip.forEach((relPath, zipEntry) => {
    if (zipEntry.dir) return;
    if (!relPath.startsWith(dir)) return;

    const name = relPath.slice(dir.length);
    const match = name.match(/^(.*?)(\d+)(\.[^./]+)$/);
    if (!match) return;

    const pfx = match[1];
    const numStr = match[2];
    const extStr = match[3];

    if (pfx !== prefix || extStr.toLowerCase() !== ext.toLowerCase()) return;

    const num = parseInt(numStr, 10);
    if (Number.isNaN(num)) return;

    frames.push({ path: relPath, index: num });
  });

  if (frames.length <= 1) {
    return false; // No real sequence, let caller fall back to single replacement
  }

  // Sort frames by their numeric index
  frames.sort((a, b) => a.index - b.index);

  const totalFrames = frames.length;
  const baseSeed = Math.floor(Math.random() * 1_000_000_000);

  for (let i = 0; i < totalFrames; i++) {
    const frame = frames[i];
    try {
      const bytes = await generateAnimationFrameBytes(
        imagePrompt,
        i,
        totalFrames,
        baseSeed
      );
      if (!bytes) continue;
      zip.file(frame.path, bytes);
    } catch (err) {
      console.error("Failed to generate animation frame for", frame.path, err);
    }
  }

  return true;
}

// Try to replace an image either directly in the main ZIP or inside nested ZIPs
// whose paths mention "sharedassets" or "resources".
async function replaceImageInZipOrNested(zip, path, imagePrompt, animationMode) {
  if (!zip || !path || !imagePrompt) return false;

  // 1) Try direct replacement first in the main IPA ZIP
  const directEntry = zip.file(path);
  if (directEntry) {
    // If Animation Mode is on, first attempt to treat this as a frame in a sequence.
    if (animationMode) {
      const didSequence = await replaceAnimationSequenceInZip(
        zip,
        path,
        imagePrompt
      );
      if (didSequence) return true;
    }

    const bytes = await generateImageBytesFromPrompt(imagePrompt);
    if (!bytes) return false;
    zip.file(path, bytes);
    return true;
  }

  // 2) Look inside nested archives with "sharedassets" or "resources" in their path
  const targetBase = path.split("/").pop().toLowerCase();

  const candidateContainers = [];
  zip.forEach((relPath, zipEntry) => {
    if (zipEntry.dir) return;
    const lower = relPath.toLowerCase();
    if (
      (lower.includes("sharedassets") || lower.includes("resources")) &&
      lower.endsWith(".zip")
    ) {
      candidateContainers.push(relPath);
    }
  });

  for (const containerPath of candidateContainers) {
    try {
      const containerEntry = zip.file(containerPath);
      if (!containerEntry) continue;

      const containerBuffer = await containerEntry.async("arraybuffer");
      const nestedZip = await JSZip.loadAsync(containerBuffer);

      // Find file inside nested ZIP with matching basename
      let targetPathInNested = null;
      nestedZip.forEach((innerPath, innerEntry) => {
        if (innerEntry.dir) return;
        const base = innerPath.split("/").pop().toLowerCase();
        if (base === targetBase) {
          targetPathInNested = innerPath;
        }
      });

      if (!targetPathInNested) {
        continue;
      }

      const bytes = await generateImageBytesFromPrompt(imagePrompt);
      if (!bytes) continue;

      nestedZip.file(targetPathInNested, bytes);

      // Re-pack nested archive and write back into parent ZIP
      const rebuilt = await nestedZip.generateAsync({ type: "arraybuffer" });
      zip.file(containerPath, new Uint8Array(rebuilt));
      return true;
    } catch (err) {
      console.error(
        "Failed attempting nested sharedassets/resources replacement in",
        containerPath,
        err
      );
      continue;
    }
  }

  // 3) As a last resort, look for Unity-style asset containers named
  //    "resources.assets" or starting with "sharedassets" and overwrite
  //    them with new AI-generated image bytes if the prompt suggests
  //    a global visual change (e.g. "make all images cats").
  const assetBundleCandidates = [];
  zip.forEach((relPath, zipEntry) => {
    if (zipEntry.dir) return;
    const base = relPath.split("/").pop().toLowerCase();
    if (base === "resources.assets" || base.startsWith("sharedassets")) {
      assetBundleCandidates.push(relPath);
    }
  });

  if (assetBundleCandidates.length > 0) {
    // Heuristic: detect intent to change many/all images to a new theme.
    const globalChangeIntent = /all\s+images|every\s+image|make.*images.*cats/i.test(
      imagePrompt.toLowerCase()
    );

    const bytes = await generateImageBytesFromPrompt(
      globalChangeIntent
        ? `sprite or texture-like image, ${imagePrompt}`
        : imagePrompt
    );
    if (!bytes) return false;

    // Overwrite each Unity asset bundle with the generated bytes.
    // This is highly experimental and will almost certainly break the game,
    // but it allows heavy-handed "turn all images into X" style edits.
    for (const bundlePath of assetBundleCandidates) {
      try {
        zip.file(bundlePath, bytes);
      } catch (err) {
        console.error("Failed to overwrite asset bundle", bundlePath, err);
      }
    }
    return true;
  }

  return false;
}

async function parsePlistUint8(uint8) {
  // Detect binary plist: starts with "bplist"
  const isBinary =
    uint8.length >= 6 &&
    uint8[0] === 0x62 &&
    uint8[1] === 0x70 &&
    uint8[2] === 0x6c &&
    uint8[3] === 0x69 &&
    uint8[4] === 0x73 &&
    uint8[5] === 0x74;

  if (isBinary) {
    const parsed = await bplist.parseBuffer(Buffer.from(uint8));
    return parsed && parsed[0] ? parsed[0] : {};
  } else {
    const text = new TextDecoder("utf-8").decode(uint8);
    return plist.parse(text);
  }
}

function setPlistKeyPath(obj, keyPath, value) {
  if (!obj || typeof obj !== "object" || !keyPath) return;
  const segments = keyPath.split(".").map((s) => s.trim()).filter(Boolean);
  if (!segments.length) return;
  let cursor = obj;
  for (let i = 0; i < segments.length - 1; i++) {
    const seg = segments[i];
    if (
      cursor[seg] === undefined ||
      cursor[seg] === null ||
      typeof cursor[seg] !== "object"
    ) {
      cursor[seg] = {};
    }
    cursor = cursor[seg];
  }
  cursor[segments[segments.length - 1]] = value;
}

async function updatePlistFileInZip(zip, path, keyPath, value) {
  if (!zip || !path || !keyPath) return false;
  const entry = zip.file(path);
  if (!entry) return false;
  try {
    const uint8 = await entry.async("uint8array");
    const plistObj = await parsePlistUint8(uint8);
    if (!plistObj || typeof plistObj !== "object") return false;

    setPlistKeyPath(plistObj, keyPath, value);

    const xml = plist.build(plistObj);
    zip.file(path, xml);
    return true;
  } catch (err) {
    console.error("Failed to update plist", path, err);
    return false;
  }
}

// Rewrite a single text file (code, config, plist XML, etc.) using the AI.
async function editTextFileWithAi(path, originalText, userInstruction) {
  const instruction =
    (userInstruction && userInstruction.trim()) ||
    "Modify this file to satisfy the user’s high-level request for the app (e.g. tweak gameplay, scoring, or coins) while keeping it valid and syntactically correct.";

  try {
    const completion = await websim.chat.completions.create({
      messages: [
        {
          role: "system",
          content:
            "You rewrite a single text file inside an iOS app (Objective-C, C, C++, Lua, JavaScript, JSON, plist XML, config, etc.).\n" +
            "You are given:\n" +
            "- file path\n" +
            "- a high-level instruction\n" +
            "- the current full contents of the file\n" +
            "You must return the FULL new contents of the file after applying the instruction.\n" +
            "Do not explain your changes.\n" +
            "Do not wrap the result in JSON, backticks, or markup.\n" +
            "Just output the raw file text as it should appear on disk.\n" +
            "Preserve syntax and platform conventions (e.g. valid Objective-C for .m/.mm/.h, valid Lua for .lua, etc.).\n" +
            "If the instruction is impossible or unsafe, make the smallest reasonable change that approximates it.",
        },
        {
          role: "user",
          content: JSON.stringify({
            path,
            instruction,
            originalText,
          }),
        },
      ],
    });

    const newText = (completion && completion.content) || "";
    return typeof newText === "string" ? newText : "";
  } catch (err) {
    console.error("editTextFileWithAi failed for", path, err);
    return "";
  }
}

async function runAiModification() {
  if (!aiPromptInputEl) return;
  const prompt = aiPromptInputEl.value.trim();
  if (!prompt) return;

  // If no IPA is currently loaded, build a new one instead of modifying
  if (!currentZip) {
    await buildNewAppWithAi(prompt);
    return;
  }

  if (aiRunBtnEl) {
    aiRunBtnEl.disabled = true;
  }
  statusEl.textContent = "AI analyzing IPA (early access)…";

  try {
    const fileSummaries = allEntries
      .filter((e) => !e.dir)
      .map((e) => ({
        path: e.name,
        size: e.size || 0,
        type: guessType(e.name),
      }));

    // Collect lightweight text samples (e.g. plists, scripts) so the AI can reason
    // about their contents when deciding what to modify.
    const textSamples = [];
    // Increase sample coverage so the AI sees more of the codebase and configs
    const MAX_SAMPLES = 40;
    const MAX_CHARS = 3000;

    for (const entryMeta of allEntries) {
      if (textSamples.length >= MAX_SAMPLES) break;
      if (entryMeta.dir) continue;

      const type = guessType(entryMeta.name);
      const isTextLike =
        type === "plist" ||
        type === "text" ||
        /\.plist$/i.test(entryMeta.name) ||
        /\.(m|mm|h|c|cpp|js|ts|lua|json|xml|txt)$/i.test(entryMeta.name);

      if (!isTextLike) continue;

      const entry = currentZip.file(entryMeta.name);
      if (!entry) continue;

      try {
        const text = await entry.async("text");
        textSamples.push({
          path: entryMeta.name,
          snippet: text.slice(0, MAX_CHARS),
        });
      } catch {
        // Ignore unreadable files
      }
    }

    const completion = await websim.chat.completions.create({
      messages: [
        {
          role: "system",
          content:
            'You receive an IPA\'s file manifest and a user request.\n' +
            'Your job is to decide which files to modify to satisfy the request.\n' +
            'You cannot see full file contents, only paths, sizes, type guesses, and a limited set of text snippets.\n' +
            'You may request that the host generate new image content, rewrite specific text files (code/config), or create new small text files.\n' +
            '\n' +
            'Think like a game/ app modder who is willing to make educated guesses:\n' +
            '- Interpret the user request non‑literally; treat it as a behavioral goal, not exact wording.\n' +
            "- For example, if the user says 'I want no pipes to be generated', you look for any code that spawns obstacles, columns, pipes, or vertically spaced objects (even if they are not literally called 'pipe'), then disable that spawning logic.\n' +
            "- If the user wants coins/score changes, look for variables, functions, or config constants related to score, coins, currency, rewards, or pickups, even under different names.\n" +
            "- Use heuristics on file names and snippets: words like 'spawn', 'obstacle', 'column', 'tube', 'enemy', 'platform', 'cloud', etc. can be metaphors for pipes; treat anything that looks structurally similar as a candidate.\n" +
            "- It is better to pick a plausible file and attempt an edit than to do nothing; avoid returning an empty operations list when any code/config file looks even remotely related.\n" +
            '\n' +
            'Respond ONLY with JSON, no explanation text.\n' +
            'Use this schema:\n' +
            '{\n' +
            '  "operations": [\n' +
            '    {\n' +
            '      "action": "delete" | "rename" | "replaceImage" | "updatePlist" | "editText" | "createTextFile",\n' +
            '      "path": "string",              // existing file path (or suggested path for createTextFile)\n' +
            '      "newPath": "string?",         // required when action == "rename" or action == "createTextFile"\n' +
            '      "imagePrompt": "string?",     // required when action == "replaceImage" – description of new image\n' +
            '      "plistKeyPath": "string?",    // required when action == "updatePlist" – e.g. "CFBundleIdentifier" or "NSAppTransportSecurity.NSAllowsArbitraryLoads"\n' +
            '      "plistValue": "string?",      // new value when action == "updatePlist"\n' +
            '      "editInstruction": "string?", // required when action == "editText" – how to change that specific file\'s behavior\n' +
            '      "newContent": "string?",      // required when action == "createTextFile" – full contents of the new file\n' +
            '      "reason": "string"            // short note on why this file was targeted\n' +
            '    }\n' +
            '  ]\n' +
            '}\n' +
            "You may assume some file content is provided in `textSamples` – use those snippets to choose correct plist keys or script files.\n" +
            "Only include operations that are clearly helpful for the user's request, but err on the side of attempting edits rather than returning nothing.\n" +
            "Prefer targeting obvious candidates (e.g. background images named like 'background', 'bg', 'wallpaper', etc.).\n" +
            "Use replaceImage when the user clearly wants a visual change (e.g. changing or removing backgrounds), and keep the same file path.\n" +
            "Use updatePlist for things like changing bundle IDs, display names, or other Info.plist-style keys.\n" +
            "Use editText when the user wants to change behavior/logic (e.g. disable spawning pipes, force a score/coin amount, change gameplay rules) in a specific script/code/config file.\n" +
            "Use createTextFile only for small helper configs or scripts when truly needed; do not create large or many files.\n" +
            "When in doubt, choose at least one or two best-guess code or config files and return editText operations that push the behavior toward the user's intent.\n",
        },
        {
          role: "user",
          content: JSON.stringify({
            prompt,
            files: fileSummaries,
            textSamples,
          }),
        },
      ],
      json: true,
    });

    let result;
    try {
      result = JSON.parse(completion.content);
    } catch (e) {
      console.error("Failed to parse AI JSON", e, completion);
      statusEl.textContent = "AI returned invalid JSON";
      return;
    }

    if (!result || !Array.isArray(result.operations)) {
      statusEl.textContent = "AI did not return any operations";
      return;
    }

    let appliedCount = 0;

    for (const op of result.operations) {
      if (!op || typeof op.path !== "string") continue;
      const path = op.path;

      if (op.action === "delete") {
        if (currentZip.file(path)) {
          currentZip.remove(path);
          appliedCount += 1;
        }
      } else if (op.action === "rename" && typeof op.newPath === "string") {
        const entry = currentZip.file(path);
        if (entry) {
          const data = await entry.async("uint8array");
          currentZip.file(op.newPath, data);
          currentZip.remove(path);
          appliedCount += 1;
        }
      } else if (
        op.action === "replaceImage" &&
        typeof op.imagePrompt === "string"
      ) {
        try {
          const didReplace = await replaceImageInZipOrNested(
            currentZip,
            path,
            op.imagePrompt,
            !!(animationModeToggleEl && animationModeToggleEl.checked)
          );
          if (didReplace) {
            appliedCount += 1;
          }
        } catch (imageErr) {
          console.error("Failed to replace image via AI for", path, imageErr);
        }
      } else if (
        op.action === "updatePlist" &&
        typeof op.plistKeyPath === "string" &&
        typeof op.plistValue === "string"
      ) {
        try {
          const didUpdate = await updatePlistFileInZip(
            currentZip,
            path,
            op.plistKeyPath,
            op.plistValue
          );
          if (didUpdate) {
            appliedCount += 1;
          }
        } catch (plistErr) {
          console.error("Failed to apply plist update via AI for", path, plistErr);
        }
      } else if (op.action === "editText") {
        try {
          const entry = currentZip.file(path);
          if (!entry) {
            continue;
          }
          const originalText = await entry.async("text");
          const instruction =
            (typeof op.editInstruction === "string" &&
              op.editInstruction.trim()) ||
            prompt;
          const newText = await editTextFileWithAi(
            path,
            originalText,
            instruction
          );
          if (newText && typeof newText === "string" && newText.length > 0) {
            currentZip.file(path, newText);
            appliedCount += 1;
          }
        } catch (editErr) {
          console.error("Failed to apply text edit via AI for", path, editErr);
        }
      } else if (
        op.action === "createTextFile" &&
        typeof op.newPath === "string" &&
        typeof op.newContent === "string"
      ) {
        try {
          currentZip.file(op.newPath, op.newContent);
          appliedCount += 1;
        } catch (createErr) {
          console.error("Failed to create text file via AI for", op.newPath, createErr);
        }
      }
    }

    if (appliedCount > 0) {
      refreshEntriesFromZip();
      statusEl.textContent = `AI edits applied (${appliedCount} file${appliedCount === 1 ? "" : "s"} changed)`;
    } else {
      statusEl.textContent = "AI found no files to change for that request";
    }
  } catch (err) {
    console.error("AI modification failed", err);
    statusEl.textContent = "AI edit failed";
  } finally {
    if (aiRunBtnEl) {
      aiRunBtnEl.disabled = false;
    }
  }
}

// AI searcher: scans all text-like files, sends snippets + query to the model,
// and returns a ranked list of likely matches with actions to download or view.
async function runAiSearch() {
  if (!aiSearchInputEl || !aiSearchResultsEl) return;
  const query = aiSearchInputEl.value.trim();
  if (!query) return;

  if (!currentZip || !allEntries.length) {
    statusEl.textContent = "Load an IPA before using AI searcher.";
    return;
  }

  if (aiSearchBtnEl) {
    aiSearchBtnEl.disabled = true;
  }
  statusEl.textContent = "AI searcher: scanning text files…";

  // Step 1: collect text-like files and small snippets
  const MAX_FILES = 80;
  const MAX_SNIPPET_CHARS = 2000;
  const MAX_FILE_SIZE_BYTES = 256 * 1024; // skip very large files

  const textEntries = allEntries.filter((e) => {
    if (e.dir) return false;
    if (e.size && e.size > MAX_FILE_SIZE_BYTES) return false;
    const type = guessType(e.name);
    if (type === "plist" || type === "text") return true;
    if (
      /\.(plist|strings|json|xml|txt|cfg|ini|yaml|yml|js|ts|lua|php|py|m|mm|h|sh|bat|cmd)$/i.test(
        e.name
      )
    ) {
      return true;
    }
    return false;
  });

  const limitedEntries = textEntries.slice(0, MAX_FILES);
  const fileSamples = [];

  for (const e of limitedEntries) {
    const entry = currentZip.file(e.name);
    if (!entry) continue;
    try {
      const text = await entry.async("text");
      fileSamples.push({
        path: e.name,
        snippet: text.slice(0, MAX_SNIPPET_CHARS),
      });
    } catch {
      // ignore unreadable file
    }
  }

  // Render process explanation immediately
  aiSearchResultsEl.innerHTML = "";
  const processBlock = document.createElement("div");
  processBlock.className = "ai-search-process";
  processBlock.innerHTML = `
    <div style="font-size:11px; opacity:0.9; margin-bottom:4px; font-weight:600;">
      What AI searcher does:
    </div>
    <ol style="margin:0 0 6px 16px; padding:0; font-size:10px; opacity:0.7;">
      <li>Scans the IPA for text-like files (plists, configs, scripts, JSON, etc.).</li>
      <li>Takes small snippets from each file so the AI can understand what they contain.</li>
      <li>Sends your search phrase and those snippets to the AI to find anything related.</li>
      <li>Ranks the most relevant files and lists them below with reasons.</li>
      <li>Lets you download the file or display its full contents directly.</li>
    </ol>
  `;
  aiSearchResultsEl.appendChild(processBlock);

  if (!fileSamples.length) {
    statusEl.textContent = "AI searcher: no readable text files found in this IPA.";
    if (aiSearchBtnEl) aiSearchBtnEl.disabled = false;
    return;
  }

  statusEl.textContent = "AI searcher: asking AI to locate relevant files…";

  try {
    const completion = await websim.chat.completions.create({
      messages: [
        {
          role: "system",
          content:
            'You help locate files inside an iOS app bundle based on a natural language query.\n' +
            "You are given a list of files with short text snippets from each.\n" +
            "Your job is to pick the files that are most relevant to the user's query\n" +
            "(for example, server URLs, configuration plists, feature flags, login/registration logic, etc.).\n" +
            "Respond ONLY with JSON, following this schema:\n" +
            "{\n" +
            '  "matches": [\n' +
            "    {\n" +
            '      "path": "string",       // file path you think is relevant\n' +
            '      "reason": "string",     // short explanation of why it matches\n' +
            '      "relevance": number     // 0–1, higher means more relevant\n' +
            "    }\n" +
            "  ]\n" +
            "}\n" +
            "Only include files that you are reasonably confident about. Prefer plists or configs that clearly match the query.",
        },
        {
          role: "user",
          content: JSON.stringify({
            query,
            files: fileSamples,
          }),
        },
      ],
      json: true,
    });

    let result;
    try {
      result = JSON.parse(completion.content);
    } catch (e) {
      console.error("AI searcher: invalid JSON", e, completion);
      statusEl.textContent = "AI searcher failed: AI returned invalid JSON.";
      return;
    }

    const matches = Array.isArray(result.matches) ? result.matches : [];
    if (!matches.length) {
      statusEl.textContent = "AI searcher: no files matched that query.";
      const emptyMsg = document.createElement("div");
      emptyMsg.style.fontSize = "10px";
      emptyMsg.style.opacity = "0.7";
      emptyMsg.textContent = "No relevant files found for that search phrase.";
      aiSearchResultsEl.appendChild(emptyMsg);
      return;
    }

    // Sort by relevance descending
    matches.sort((a, b) => (b.relevance || 0) - (a.relevance || 0));

    const listContainer = document.createElement("div");
    listContainer.style.display = "flex";
    listContainer.style.flexDirection = "column";
    listContainer.style.gap = "6px";

    for (const m of matches) {
      if (!m || typeof m.path !== "string") continue;
      const card = document.createElement("div");
      card.className = "blob-card"; // reuse existing small card styling

      const header = document.createElement("div");
      header.className = "blob-card-header";

      const pathEl = document.createElement("div");
      pathEl.className = "blob-card-version";
      pathEl.textContent = m.path;

      const scoreEl = document.createElement("div");
      scoreEl.className = "blob-card-build";
      const score =
        typeof m.relevance === "number"
          ? `${Math.round(Math.max(0, Math.min(1, m.relevance)) * 100)}%`
          : "—";
      scoreEl.textContent = `Match: ${score}`;

      header.appendChild(pathEl);
      header.appendChild(scoreEl);

      const reasonRow = document.createElement("div");
      reasonRow.style.fontSize = "10px";
      reasonRow.style.opacity = "0.75";
      reasonRow.textContent = m.reason || "AI thinks this file matches your query.";

      const actionsRow = document.createElement("div");
      actionsRow.className = "blob-card-status-row";

      const label = document.createElement("div");
      label.className = "blob-card-status";
      label.textContent = "File found";

      const buttons = document.createElement("div");
      buttons.style.display = "inline-flex";
      buttons.style.gap = "4px";

      const downloadBtn = document.createElement("button");
      downloadBtn.type = "button";
      downloadBtn.className = "blob-card-download-btn";
      downloadBtn.textContent = "Download";

      downloadBtn.onclick = async () => {
        try {
          const entry = currentZip.file(m.path);
          if (!entry) return;
          const blob = await entry.async("blob");
          const url = URL.createObjectURL(blob);
          const a = document.createElement("a");
          const baseName = m.path.split("/").pop() || "file.txt";
          a.href = url;
          a.download = baseName;
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          URL.revokeObjectURL(url);
        } catch (e) {
          console.error("AI searcher: download failed for", m.path, e);
        }
      };

      const viewBtn = document.createElement("button");
      viewBtn.type = "button";
      viewBtn.className = "blob-card-download-btn";
      viewBtn.textContent = "Display contents";

      viewBtn.onclick = async () => {
        try {
          const entry = currentZip.file(m.path);
          if (!entry) return;
          const text = await entry.async("text");
          const preview = document.createElement("pre");
          preview.style.marginTop = "4px";
          preview.style.padding = "4px 6px";
          preview.style.borderRadius = "4px";
          preview.style.background = "#101010";
          preview.style.maxHeight = "160px";
          preview.style.overflow = "auto";
          preview.style.fontSize = "9px";
          preview.style.whiteSpace = "pre-wrap";
          preview.textContent = text;
          // Remove old previews on this card
          const old = card.querySelector("pre");
          if (old) old.remove();
          card.appendChild(preview);
        } catch (e) {
          console.error("AI searcher: view failed for", m.path, e);
        }
      };

      buttons.appendChild(downloadBtn);
      buttons.appendChild(viewBtn);
      actionsRow.appendChild(label);
      actionsRow.appendChild(buttons);

      card.appendChild(header);
      card.appendChild(reasonRow);
      card.appendChild(actionsRow);

      listContainer.appendChild(card);
    }

    aiSearchResultsEl.appendChild(listContainer);
    statusEl.textContent = `AI searcher: found ${matches.length} file${
      matches.length === 1 ? "" : "s"
    } that may match your query.`;
  } catch (err) {
    console.error("AI searcher failed", err);
    statusEl.textContent = "AI searcher failed while querying the AI.";
  } finally {
    if (aiSearchBtnEl) {
      aiSearchBtnEl.disabled = false;
    }
  }
}

if (showPlistsOnlyEl) {
  showPlistsOnlyEl.addEventListener("change", () => {
    applyFilterAndRender();
  });
}

if (showCafOnlyEl) {
  showCafOnlyEl.addEventListener("change", () => {
    applyFilterAndRender();
  });
}

if (showPngOnlyEl) {
  showPngOnlyEl.addEventListener("change", () => {
    applyFilterAndRender();
  });
}

if (aiRunBtnEl) {
  aiRunBtnEl.addEventListener("click", () => {
    runAiModification();
  });
}

if (aiSearchBtnEl) {
  aiSearchBtnEl.addEventListener("click", () => {
    runAiSearch();
  });
}

if (aiSearchInputEl) {
  aiSearchInputEl.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      runAiSearch();
    }
  });
}

function applyEditableFieldsVisibility() {
  // App Name
  if (bundleNameInputEl) {
    if (modifyMode) {
      bundleNameEl.style.display = "none";
      bundleNameInputEl.style.display = "";
    } else {
      bundleNameEl.style.display = "";
      bundleNameInputEl.style.display = "none";
    }
  }

  // Minimum iOS
  if (minIosInputEl) {
    if (modifyMode) {
      minIosEl.style.display = "none";
      minIosInputEl.style.display = "";
    } else {
      minIosEl.style.display = "";
      minIosInputEl.style.display = "none";
    }
  }
}

async function updateAppNameInPlist(newName) {
  if (!currentZip || !currentInfo || !currentInfo.infoPlistPath || !currentInfo.raw) return;
  const trimmed = newName.trim();
  if (!trimmed) return;

  const plistObj = { ...currentInfo.raw };
  plistObj.CFBundleDisplayName = trimmed;
  if (!plistObj.CFBundleName) {
    plistObj.CFBundleName = trimmed;
  }

  const xml = plist.build(plistObj);
  currentZip.file(currentInfo.infoPlistPath, xml);

  currentInfo.displayName = trimmed;
  currentInfo.bundleName = trimmed;
  currentInfo.raw = plistObj;
  updateInfoPanel(currentInfo);
}

if (bundleNameInputEl) {
  bundleNameInputEl.addEventListener("blur", () => {
    const val = bundleNameInputEl.value;
    if (!val) return;
    updateAppNameInPlist(val);
  });
  bundleNameInputEl.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      const val = bundleNameInputEl.value;
      if (!val) return;
      updateAppNameInPlist(val);
      bundleNameInputEl.blur();
    }
  });
}

// Update Minimum iOS in Info.plist and recompute 32-bit compatibility
async function updateMinIosInPlist(newMinIos) {
  if (!currentZip || !currentInfo || !currentInfo.infoPlistPath || !currentInfo.raw) return;
  const trimmed = newMinIos.trim();
  if (!trimmed) return;

  const plistObj = { ...currentInfo.raw };
  plistObj.MinimumOSVersion = trimmed;

  // Recalculate 32-bit compatibility based on new MinimumOSVersion
  let compat32Bit;
  const minOsNum = parseFloat(trimmed);
  if (!Number.isNaN(minOsNum)) {
    if (minOsNum >= 11) {
      compat32Bit = "No";
    } else {
      compat32Bit = "Yes (likely)";
    }
  }

  const displayName =
    plistObj.CFBundleDisplayName ||
    plistObj.CFBundleName ||
    plistObj.CFBundleExecutable;

  if (typeof displayName === "string" && displayName.includes("CrackerXI")) {
    compat32Bit = "No";
  }

  const xml = plist.build(plistObj);
  currentZip.file(currentInfo.infoPlistPath, xml);

  currentInfo.minOS = trimmed;
  currentInfo.compat32Bit = compat32Bit;
  currentInfo.raw = plistObj;
  updateInfoPanel(currentInfo);
}

if (minIosInputEl) {
  minIosInputEl.addEventListener("blur", () => {
    const val = minIosInputEl.value;
    if (!val) return;
    updateMinIosInPlist(val);
  });
  minIosInputEl.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      const val = minIosInputEl.value;
      if (!val) return;
      updateMinIosInPlist(val);
      minIosInputEl.blur();
    }
  });
}

if (modifyToggleEl) {
  modifyToggleEl.addEventListener("click", () => {
    if (!currentZip) return;
    modifyMode = !modifyMode;
    if (modifyMode) {
      modifyToggleEl.classList.add("active");
      modifyToggleEl.textContent = "Done";
      if (downloadBtnEl) {
        downloadBtnEl.style.display = "inline-flex";
      }
    } else {
      modifyToggleEl.classList.remove("active");
      modifyToggleEl.textContent = "Modify";
      if (downloadBtnEl) {
        downloadBtnEl.style.display = "none";
      }
    }
    applyEditableFieldsVisibility();
    applyFilterAndRender();
  });
}

if (downloadBtnEl) {
  downloadBtnEl.addEventListener("click", async () => {
    if (!currentZip) return;
    statusEl.textContent = "Building modified IPA…";
    try {
      const blob = await currentZip.generateAsync({ type: "blob" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      const baseName =
        currentFileName && currentFileName.toLowerCase().endsWith(".ipa")
          ? currentFileName
          : (currentFileName || "modified") + ".ipa";
      a.download = baseName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      statusEl.textContent = "Modified IPA downloaded";
    } catch (e) {
      console.error(e);
      statusEl.textContent = "Failed to build modified IPA";
    }
  });
}

fileInput.addEventListener("change", async (event) => {
  const file = event.target.files && event.target.files[0];
  resetView();

  if (!file) {
    fileNameEl.textContent = "";
    if (injectorCurrentIpaLabelEl) {
      injectorCurrentIpaLabelEl.textContent = "None loaded";
    }
    return;
  }

  currentFileName = file.name;
  fileNameEl.textContent = file.name;
  if (injectorCurrentIpaLabelEl) {
    injectorCurrentIpaLabelEl.textContent = currentFileName;
  }
  statusEl.textContent = "Reading IPA…";

  try {
    const { info, entries, zip } = await loadIpa(file, (message) => {
      statusEl.textContent = message;
    });

    currentInfo = info || null;
    currentZip = zip || null;

    if (injectorCurrentIpaLabelEl) {
      injectorCurrentIpaLabelEl.textContent = currentFileName || "Unknown IPA";
    }

    if (appIconEl) {
      if (currentInfo && currentInfo.iconPath && currentZip) {
        try {
          const entry = currentZip.file(currentInfo.iconPath);
          if (entry) {
            const blob = await entry.async("blob");
            const url = URL.createObjectURL(blob);
            appIconEl.src = url;
            appIconEl.style.visibility = "visible";
          } else {
            appIconEl.src = "";
            appIconEl.style.visibility = "hidden";
          }
        } catch (e) {
          console.error("Failed to load app icon", e);
          appIconEl.src = "";
          appIconEl.style.visibility = "hidden";
        }
      } else {
        appIconEl.src = "";
        appIconEl.style.visibility = "hidden";
      }
    }

    updateInfoPanel(currentInfo || {});
    applyEditableFieldsVisibility();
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

// Tab + Cydia blobs logic
const ipaTabBtn = document.getElementById("ipaTabBtn");
const blobsTabBtn = document.getElementById("blobsTabBtn");
const injectorTabBtn = document.getElementById("injectorTabBtn");
const ipaPanelEl = document.getElementById("ipaPanel");
const blobsPanelEl = document.getElementById("blobsPanel");
const injectorPanelEl = document.getElementById("injectorPanel");
const ecidInputEl = document.getElementById("ecidInput");
const deviceTypeInputEl = document.getElementById("deviceTypeInput");
const blobsCheckBtnEl = document.getElementById("blobsCheckBtn");
const blobsResultEl = document.getElementById("blobsResult");
const blobsStatusEl = document.getElementById("blobsStatus");

const injectorFileInputEl = document.getElementById("injectorFileInput");
const injectorRunBtnEl = document.getElementById("injectorRunBtn");
const injectorStatusEl = document.getElementById("injectorStatus");
const injectorCurrentIpaLabelEl = document.getElementById("injectorCurrentIpaLabel");
const injectorDownloadBtnEl = document.getElementById("injectorDownloadBtn");

function showIpaPanel() {
  if (ipaTabBtn) ipaTabBtn.classList.add("active");
  if (blobsTabBtn) blobsTabBtn.classList.remove("active");
  if (injectorTabBtn) injectorTabBtn.classList.remove("active");
  if (ipaPanelEl) {
    ipaPanelEl.classList.add("panel-active");
    ipaPanelEl.classList.remove("panel-hidden");
  }
  if (blobsPanelEl) {
    blobsPanelEl.classList.add("panel-hidden");
    blobsPanelEl.classList.remove("panel-active");
  }
  if (injectorPanelEl) {
    injectorPanelEl.classList.add("panel-hidden");
    injectorPanelEl.classList.remove("panel-active");
  }
}

function showBlobsPanel() {
  if (ipaTabBtn) ipaTabBtn.classList.remove("active");
  if (blobsTabBtn) blobsTabBtn.classList.add("active");
  if (injectorTabBtn) injectorTabBtn.classList.remove("active");
  if (ipaPanelEl) {
    ipaPanelEl.classList.add("panel-hidden");
    ipaPanelEl.classList.remove("panel-active");
  }
  if (blobsPanelEl) {
    blobsPanelEl.classList.add("panel-active");
    blobsPanelEl.classList.remove("panel-hidden");
  }
  if (injectorPanelEl) {
    injectorPanelEl.classList.add("panel-hidden");
    injectorPanelEl.classList.remove("panel-active");
  }
}

function showInjectorPanel() {
  if (ipaTabBtn) ipaTabBtn.classList.remove("active");
  if (blobsTabBtn) blobsTabBtn.classList.remove("active");
  if (injectorTabBtn) injectorTabBtn.classList.add("active");
  if (ipaPanelEl) {
    ipaPanelEl.classList.add("panel-hidden");
    ipaPanelEl.classList.remove("panel-active");
  }
  if (blobsPanelEl) {
    blobsPanelEl.classList.add("panel-hidden");
    blobsPanelEl.classList.remove("panel-active");
  }
  if (injectorPanelEl) {
    injectorPanelEl.classList.add("panel-active");
    injectorPanelEl.classList.remove("panel-hidden");
  }
}

if (ipaTabBtn) {
  ipaTabBtn.addEventListener("click", () => {
    showIpaPanel();
  });
}

if (blobsTabBtn) {
  blobsTabBtn.addEventListener("click", () => {
    showBlobsPanel();
  });
}

if (injectorTabBtn) {
  injectorTabBtn.addEventListener("click", () => {
    showInjectorPanel();
  });
}

function normalizeDeviceType(raw) {
  if (!raw) return "";
  let dt = raw.trim();

  // If user enters short form like "3,1", map to a full identifier.
  const shortMap = {
    "1,1": "iPhone1,1", // iPhone
    "1,2": "iPhone1,2", // iPhone 3G
    "2,1": "iPhone2,1", // iPhone 3GS
    "3,1": "iPhone3,1", // iPhone 4 (GSM)
    "3,2": "iPhone3,2", // iPhone 4 (Rev A)
    "3,3": "iPhone3,3", // iPhone 4 (CDMA)
    "4,1": "iPhone4,1", // iPhone 4S
    "5,1": "iPhone5,1", // iPhone 5 (GSM)
    "5,2": "iPhone5,2", // iPhone 5 (Global)
    "5,3": "iPhone5,3", // iPhone 5c (GSM)
    "5,4": "iPhone5,4", // iPhone 5c (Global)
    "6,1": "iPhone6,1", // iPhone 5s (GSM)
    "6,2": "iPhone6,2", // iPhone 5s (Global)
  };

  if (shortMap[dt]) {
    return shortMap[dt];
  }

  // If it looks like just "3,1" and not in map, assume iPhone prefix.
  if (/^\d+,\d+$/.test(dt)) {
    return "iPhone" + dt;
  }

  return dt;
}

const LEGACY_IOS_BUILDS = [
  // iOS 4.x
  { version: "4.0", build: "8A293" },
  { version: "4.0.1", build: "8A306" },
  { version: "4.0.2", build: "8A400" },
  { version: "4.1", build: "8B117" }, // 8B118 for iPod touch 4G
  { version: "4.2.1", build: "8C148" }, // 8E600 for iPhone 4 CDMA
  { version: "4.3", build: "8F190" }, // 8F191 for iPad 2
  { version: "4.3.1", build: "8G4" },
  { version: "4.3.2", build: "8H7" }, // 8H8 for iPad 2
  { version: "4.3.3", build: "8J2" },
  { version: "4.3.4", build: "8K2" },
  { version: "4.3.5", build: "8L1" },

  // iOS 5.x
  { version: "5.0", build: "9A334" },
  { version: "5.0.1", build: "9A405" },
  { version: "5.1", build: "9B176" },
  { version: "5.1.1", build: "9B206" },

  // iOS 6.x
  { version: "6.0", build: "10A403" },
  { version: "6.0.1", build: "10A523" },
  { version: "6.0.2", build: "10A551" },
  { version: "6.1", build: "10B141" },
  { version: "6.1.2", build: "10B146" },
  { version: "6.1.3", build: "10B329" },
  { version: "6.1.4", build: "10B350" },
  { version: "6.1.5", build: "10B400" },
  { version: "6.1.6", build: "10B500" },

  // iOS 7.x
  { version: "7.0", build: "11A465" },
  { version: "7.0.1", build: "11A470a" },
  { version: "7.0.2", build: "11A501" },
  { version: "7.0.3", build: "11B511" },
  { version: "7.0.4", build: "11B554a" },
  { version: "7.0.5", build: "11B601" },
  { version: "7.0.6", build: "11B651" },
  { version: "7.1", build: "11D167" },
  { version: "7.1.1", build: "11D201" },
  { version: "7.1.2", build: "11D257" },
];

async function fetchCydiaBlobs(ecidRaw, deviceTypeRaw) {
  const ecid = (ecidRaw || "").trim();
  const deviceType = normalizeDeviceType(deviceTypeRaw || "");
  if (!ecid || !deviceType) return;

  if (blobsCheckBtnEl) {
    blobsCheckBtnEl.disabled = true;
  }
  if (blobsStatusEl) {
    blobsStatusEl.textContent =
      "Checking Cydia / TSS for saved blobs across iOS 4.x–7.x…";
  }
  if (blobsResultEl) {
    blobsResultEl.innerHTML = "";
  }

  const headerCard = document.createElement("div");
  headerCard.className = "blob-card";
  const headerTitle = document.createElement("div");
  headerTitle.className = "blob-card-header";
  const headerLeft = document.createElement("div");
  headerLeft.className = "blob-card-version";
  headerLeft.textContent = `Device: ${deviceType} · ECID: ${ecid}`;
  const headerRight = document.createElement("div");
  headerRight.className = "blob-card-build";
  headerRight.textContent = "Cydia TSS (legacy iOS 4.x–7.x)";
  headerTitle.appendChild(headerLeft);
  headerTitle.appendChild(headerRight);
  headerCard.appendChild(headerTitle);
  if (blobsResultEl) {
    blobsResultEl.appendChild(headerCard);
  }

  const tasks = [];

  for (const { version, build } of LEGACY_IOS_BUILDS) {
    const card = document.createElement("div");
    card.className = "blob-card";

    const header = document.createElement("div");
    header.className = "blob-card-header";

    const versionEl = document.createElement("div");
    versionEl.className = "blob-card-version";
    versionEl.textContent = `iOS ${version}`;

    const buildEl = document.createElement("div");
    buildEl.className = "blob-card-build";
    buildEl.textContent = build;

    header.appendChild(versionEl);
    header.appendChild(buildEl);

    const statusRow = document.createElement("div");
    statusRow.className = "blob-card-status-row";

    const statusBadge = document.createElement("div");
    statusBadge.className = "blob-card-status checking";
    statusBadge.textContent = "Checking…";

    const downloadBtn = document.createElement("button");
    downloadBtn.type = "button";
    downloadBtn.className = "blob-card-download-btn";
    downloadBtn.textContent = "Download";
    downloadBtn.disabled = true;

    statusRow.appendChild(statusBadge);
    statusRow.appendChild(downloadBtn);

    card.appendChild(header);
    card.appendChild(statusRow);

    if (blobsResultEl) {
      blobsResultEl.appendChild(card);
    }

    const task = (async () => {
      const url =
        `https://cydia.saurik.com/TSS/controller?action=2&buildid=${encodeURIComponent(
          build
        )}` +
        `&ecid=${encodeURIComponent(ecid)}` +
        `&device=${encodeURIComponent(deviceType)}`;

      try {
        const resp = await fetch(url, { method: "GET" }).catch((e) => {
          console.warn("TSS fetch error", e);
          return null;
        });

        if (!resp) {
          statusBadge.textContent = "Error contacting server";
          statusBadge.className = "blob-card-status error";
          downloadBtn.disabled = true;
          return;
        }

        if (!resp.ok) {
          statusBadge.textContent = "Not Found";
          statusBadge.className = "blob-card-status not-found";
          downloadBtn.disabled = true;
          return;
        }

        const text = await resp.text();
        const hasData = text && text.trim().length > 0;

        if (!hasData) {
          statusBadge.textContent = "Not Found";
          statusBadge.className = "blob-card-status not-found";
          downloadBtn.disabled = true;
          return;
        }

        statusBadge.textContent = "Blobs Found";
        statusBadge.className = "blob-card-status found";
        downloadBtn.disabled = false;

        downloadBtn.onclick = async () => {
          try {
            // Re-fetch for download to avoid reusing possibly truncated preview data.
            const downloadResp = await fetch(url, { method: "GET" });
            if (!downloadResp.ok) {
              console.error("Download failed for", build, downloadResp.status);
              return;
            }
            const blobData = await downloadResp.blob();
            const blobUrl = URL.createObjectURL(blobData);
            const a = document.createElement("a");
            a.href = blobUrl;
            a.download = `${ecid}-${deviceType}-${build}.shsh`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(blobUrl);
          } catch (e) {
            console.error("Failed to download blobs for", build, e);
          }
        };
      } catch (err) {
        console.error("Failed to check build", build, err);
        statusBadge.textContent = "Error";
        statusBadge.className = "blob-card-status error";
        downloadBtn.disabled = true;
      }
    })();

    tasks.push(task);
  }

  await Promise.all(tasks);

  if (blobsStatusEl) {
    blobsStatusEl.textContent =
      "Finished checking legacy builds on Cydia / TSS server.";
  }

  if (blobsCheckBtnEl) {
    blobsCheckBtnEl.disabled = false;
  }
}

if (blobsCheckBtnEl && ecidInputEl && deviceTypeInputEl) {
  blobsCheckBtnEl.addEventListener("click", () => {
    fetchCydiaBlobs(ecidInputEl.value, deviceTypeInputEl.value);
  });

  ecidInputEl.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      fetchCydiaBlobs(ecidInputEl.value, deviceTypeInputEl.value);
    }
  });

  deviceTypeInputEl.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      fetchCydiaBlobs(ecidInputEl.value, deviceTypeInputEl.value);
    }
  });
}

// Simple Deb/Dylib injector: drops the library into the app's Frameworks folder.
// NOTE: This does NOT patch Mach-O load commands; it only injects at the bundle level.
async function injectLibraryIntoCurrentIpa(file) {
  if (!file) {
    if (injectorStatusEl) {
      injectorStatusEl.textContent = "Select a .dylib or .deb file first.";
    }
    return;
  }

  if (!currentZip || !currentInfo || !currentInfo.infoPlistPath) {
    if (injectorStatusEl) {
      injectorStatusEl.textContent =
        "Load an IPA in the IPA Viewer tab before injecting.";
    }
    return;
  }

  const nameLower = file.name.toLowerCase();
  const isDylib = nameLower.endsWith(".dylib");
  const isDeb = nameLower.endsWith(".deb");

  if (!isDylib && !isDeb) {
    if (injectorStatusEl) {
      injectorStatusEl.textContent = "Unsupported file type; use .dylib or .deb.";
    }
    return;
  }

  if (injectorRunBtnEl) {
    injectorRunBtnEl.disabled = true;
  }
  if (injectorStatusEl) {
    injectorStatusEl.textContent = "Reading library…";
  }

  const arrayBuffer = await file.arrayBuffer();
  const bytes = new Uint8Array(arrayBuffer);

  const infoPlistPath = currentInfo.infoPlistPath;
  // Derive the .app folder path from Info.plist (e.g. Payload/App.app/Info.plist)
  const appDirMatch = infoPlistPath.match(/^(.*\.app\/)/);
  const appDir = appDirMatch ? appDirMatch[1] : infoPlistPath.replace(/Info\.plist$/i, "");
  let targetPath;

  if (isDylib) {
    const frameworksDir = appDir + "Frameworks/";
    targetPath = frameworksDir + file.name;
    currentZip.file(targetPath, bytes);
  } else {
    // .deb: we can't fully unpack ar/tar in this browser-only tool,
    // so we stash the .deb alongside the app as a helper payload.
    const debDir = appDir + "Debs/";
    targetPath = debDir + file.name;
    currentZip.file(targetPath, bytes);
  }

  refreshEntriesFromZip();

  if (injectorStatusEl) {
    injectorStatusEl.textContent =
      (isDylib
        ? `Injected dylib into ${targetPath}. `
        : `Added .deb into ${targetPath}. `) +
      "Bundle updated in IPA; Mach-O load commands are not patched in this web tool.";
  }

  if (injectorRunBtnEl) {
    injectorRunBtnEl.disabled = false;
  }
}

if (injectorRunBtnEl && injectorFileInputEl) {
  injectorRunBtnEl.addEventListener("click", async () => {
    const file =
      injectorFileInputEl.files && injectorFileInputEl.files[0]
        ? injectorFileInputEl.files[0]
        : null;
    try {
      await injectLibraryIntoCurrentIpa(file);
    } catch (e) {
      console.error("Injector failed", e);
      if (injectorStatusEl) {
        injectorStatusEl.textContent = "Injection failed.";
      }
      if (injectorRunBtnEl) {
        injectorRunBtnEl.disabled = false;
      }
    }
  });
}

// Download the current IPA (including any injected libraries) from the injector tab.
if (injectorDownloadBtnEl) {
  injectorDownloadBtnEl.addEventListener("click", async () => {
    if (!currentZip) {
      if (injectorStatusEl) {
        injectorStatusEl.textContent = "Load an IPA before downloading.";
      }
      return;
    }
    if (injectorStatusEl) {
      injectorStatusEl.textContent = "Building injected IPA…";
    }
    try {
      const blob = await currentZip.generateAsync({ type: "blob" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      const baseName =
        currentFileName && currentFileName.toLowerCase().endsWith(".ipa")
          ? currentFileName
          : (currentFileName || "injected") + ".ipa";
      a.href = url;
      a.download = baseName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      if (injectorStatusEl) {
        injectorStatusEl.textContent = "Injected IPA downloaded.";
      }
    } catch (e) {
      console.error("Failed to build injected IPA", e);
      if (injectorStatusEl) {
        injectorStatusEl.textContent = "Failed to build injected IPA.";
      }
    }
  });
}

// Ensure IPA panel is visible on load
showIpaPanel();