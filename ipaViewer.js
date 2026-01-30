import JSZip from "jszip";
import bplist from "bplist-parser";
import plist from "plist";
import { Buffer } from "buffer";

/**
 * Load and inspect an IPA file.
 * @param {File|Blob} file
 * @param {(msg: string) => void} onStatus
 * @returns {Promise<{info: object, entries: Array}>}
 */
export async function loadIpa(file, onStatus = () => {}) {
  onStatus("Unzipping…");

  const arrayBuffer = await file.arrayBuffer();
  const zip = await JSZip.loadAsync(arrayBuffer);

  const entries = [];
  zip.forEach((relativePath, zipEntry) => {
    entries.push({
      name: relativePath,
      dir: zipEntry.dir,
      size:
        zipEntry._data && typeof zipEntry._data.uncompressedSize === "number"
          ? zipEntry._data.uncompressedSize
          : undefined,
    });
  });

  const info = await extractInfoPlist(zip, onStatus);
  const itunes = await extractITunesMetadata(zip, onStatus);

  const iconPath = findBestIconPath(zip, info);

  return {
    info: { ...(info || {}), ...(itunes || {}), iconPath },
    entries,
    zip,
  };
}

function findBestIconPath(zip, info) {
  const allFiles = Object.keys(zip.files);
  const pngFiles = allFiles.filter((name) =>
    name.toLowerCase().endsWith(".png")
  );
  if (!pngFiles.length) return null;

  const raw = info && info.raw ? info.raw : null;
  const infoPlistPath = info && info.infoPlistPath ? info.infoPlistPath : null;

  // Try to infer the .app bundle directory from Info.plist path
  let appDir = "";
  if (infoPlistPath) {
    const match = infoPlistPath.match(/^(.*\/)[^/]+\.app\/Info\.plist$/);
    if (match) {
      appDir = match[1] + infoPlistPath.split("/").slice(-2, -1)[0] + "/";
    } else {
      const parts = infoPlistPath.split("/");
      parts.pop(); // Info.plist
      appDir = parts.join("/") + "/";
    }
  }

  const isInAppDir = (path) =>
    !appDir || path.toLowerCase().startsWith(appDir.toLowerCase());

  const scaleScore = (name) => {
    // Prefer @3x, then @2x, then no scale
    if (/@3x\./i.test(name)) return 3;
    if (/@2x\./i.test(name)) return 2;
    return 1;
  };

  const numericScore = (name) => {
    const matches = name.match(/\d+/g);
    if (!matches) return 0;
    return Math.max(...matches.map((n) => parseInt(n, 10) || 0));
  };

  const overallScore = (name, weightInAppDir = 1000) => {
    let score = 0;
    if (isInAppDir(name)) score += weightInAppDir;
    score += scaleScore(name) * 100;
    score += numericScore(name);
    return score;
  };

  const pickBest = (candidates) => {
    if (!candidates.length) return null;
    let best = candidates[0];
    let bestScore = overallScore(best);
    for (const c of candidates.slice(1)) {
      const s = overallScore(c);
      if (s > bestScore) {
        best = c;
        bestScore = s;
      }
    }
    return best;
  };

  // 1. Use CFBundleIcons / CFBundleIconFiles from Info.plist if present
  if (raw && typeof raw === "object") {
    const iconFilesFromPlist = new Set();

    const extractIconFiles = (iconsObj) => {
      if (!iconsObj || typeof iconsObj !== "object") return;
      const primary = iconsObj.CFBundlePrimaryIcon;
      if (primary && Array.isArray(primary.CFBundleIconFiles)) {
        for (const f of primary.CFBundleIconFiles) {
          if (typeof f === "string" && f.trim()) {
            iconFilesFromPlist.add(f.trim());
          }
        }
      }
    };

    if (raw.CFBundleIcons) extractIconFiles(raw.CFBundleIcons);
    if (raw["CFBundleIcons~ipad"]) extractIconFiles(raw["CFBundleIcons~ipad"]);
    if (Array.isArray(raw.CFBundleIconFiles)) {
      for (const f of raw.CFBundleIconFiles) {
        if (typeof f === "string" && f.trim()) {
          iconFilesFromPlist.add(f.trim());
        }
      }
    }

    if (iconFilesFromPlist.size > 0) {
      const plistCandidates = [];
      for (const base of iconFilesFromPlist) {
        const baseLower = base.toLowerCase();
        for (const f of pngFiles) {
          const lower = f.toLowerCase();
          const fileName = lower.split("/").pop();
          // Match exact base name, base.png, or prefixed with scale (@2x/@3x)
          if (
            fileName === baseLower ||
            fileName === baseLower + ".png" ||
            fileName.startsWith(baseLower + "@") ||
            fileName.startsWith(baseLower + "-")
          ) {
            plistCandidates.push(f);
          }
        }
      }
      const bestFromPlist = pickBest(plistCandidates);
      if (bestFromPlist) return bestFromPlist;
    }
  }

  // 2. Prefer AppIcon*.png inside the app bundle
  const appIconCandidates = pngFiles.filter((name) =>
    /appicon/i.test(name.split("/").pop() || "")
  );
  const bestAppIcon = pickBest(appIconCandidates);
  if (bestAppIcon) return bestAppIcon;

  // 3. Prefer Icon*.png inside the app bundle
  const iconCandidates = pngFiles.filter((name) =>
    /icon/i.test(name.split("/").pop() || "")
  );
  const bestIcon = pickBest(iconCandidates);
  if (bestIcon) return bestIcon;

  // 4. Explicit Icon.png anywhere (common convention)
  const explicitIcon = pngFiles.find(
    (name) => name.split("/").pop().toLowerCase() === "icon.png"
  );
  if (explicitIcon) return explicitIcon;

  // 5. Fallback: any PNG, best-scored
  return pickBest(pngFiles) || null;
}

async function extractITunesMetadata(zip, onStatus) {
  // Typical path: iTunesMetadata.plist at root of IPA
  const candidates = Object.keys(zip.files).filter((name) =>
    name.match(/\/?iTunesMetadata\.plist$/)
  );

  if (!candidates.length) {
    return {};
  }

  const plistPath = candidates[0];
  onStatus("Reading iTunesMetadata.plist…");

  const entry = zip.file(plistPath);
  if (!entry) {
    return {};
  }

  let parsed;
  try {
    const uint8 = await entry.async("uint8array");

    const isBinary =
      uint8.length >= 6 &&
      uint8[0] === 0x62 &&
      uint8[1] === 0x70 &&
      uint8[2] === 0x6c &&
      uint8[3] === 0x69 &&
      uint8[4] === 0x73 &&
      uint8[5] === 0x74;

    if (isBinary) {
      parsed = (await bplist.parseBuffer(Buffer.from(uint8)))[0];
    } else {
      const text = new TextDecoder("utf-8").decode(uint8);
      parsed = plist.parse(text);
    }
  } catch (err) {
    console.error("Failed to parse iTunesMetadata.plist", err);
    return {};
  }

  if (!parsed || typeof parsed !== "object") return {};

  // Try several known/likely key names, then fall back to a fuzzy search
  const candidateKeys = [
    "SoftwareVersionExternalIdentifier",
    "ExternalVersionSoftwareIdentifier",
    "ExternalVersionIdentifier",
  ];

  let softwareVersionExternalId;

  for (const key of candidateKeys) {
    if (parsed[key] != null) {
      softwareVersionExternalId = String(parsed[key]);
      break;
    }
  }

  if (!softwareVersionExternalId) {
    // Fuzzy search: look for any key that contains
    // "external", "version", and "identifier" (case-insensitive)
    const lowerKeys = Object.keys(parsed);
    for (const key of lowerKeys) {
      const lower = key.toLowerCase();
      if (
        lower.includes("external") &&
        lower.includes("version") &&
        lower.includes("identifier") &&
        parsed[key] != null
      ) {
        softwareVersionExternalId = String(parsed[key]);
        break;
      }
    }
  }

  return {
    softwareVersionExternalId,
  };
}

async function extractInfoPlist(zip, onStatus) {
  // Typical path: Payload/<AppName>.app/Info.plist
  const candidates = Object.keys(zip.files).filter((name) =>
    name.match(/^Payload\/[^/]+\.app\/Info\.plist$/)
  );

  if (!candidates.length) {
    onStatus("Info.plist not found in Payload");
    return { rawPlistFound: false };
  }

  const plistPath = candidates[0];
  onStatus("Reading Info.plist…");

  const entry = zip.file(plistPath);
  if (!entry) {
    onStatus("Info.plist entry missing");
    return { rawPlistFound: false };
  }

  let raw;
  let parsed;
  try {
    const uint8 = await entry.async("uint8array");
    raw = uint8;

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
      parsed = (await bplist.parseBuffer(Buffer.from(uint8)))[0];
    } else {
      const text = new TextDecoder("utf-8").decode(uint8);
      parsed = plist.parse(text);
    }
  } catch (err) {
    console.error("Failed to parse Info.plist", err);
    onStatus("Unable to parse Info.plist");
    return { rawPlistFound: true };
  }

  const info = normalizeInfo(parsed);
  return { ...info, rawPlistFound: true, infoPlistPath: plistPath };
}

function normalizeInfo(plistObj) {
  if (!plistObj || typeof plistObj !== "object") return {};

  const bundleId = plistObj.CFBundleIdentifier;
  const version =
    plistObj.CFBundleShortVersionString || plistObj.CFBundleVersion;
  const build = plistObj.CFBundleVersion;
  const minOS = plistObj.MinimumOSVersion;

  // Device family: numbers mapped to human-readable
  const deviceFamily = plistObj.UIDeviceFamily;
  let devices = "";
  if (Array.isArray(deviceFamily)) {
    const labels = {
      1: "iPhone",
      2: "iPad",
      3: "Apple TV",
      4: "Apple Watch",
    };
    devices = deviceFamily
      .map((n) => labels[n] || String(n))
      .join(", ");
  }

  const displayName =
    plistObj.CFBundleDisplayName ||
    plistObj.CFBundleName ||
    plistObj.CFBundleExecutable;

  // Derive 32-bit compatibility from minimum OS
  let compat32Bit;
  if (typeof minOS === "string") {
    const minOsNum = parseFloat(minOS);
    if (!Number.isNaN(minOsNum)) {
      if (minOsNum >= 11) {
        compat32Bit = "No";
      } else {
        compat32Bit = "Yes (likely)";
      }
    }
  }

  // CrackerXI builds are 64-bit only
  if (typeof displayName === "string" && displayName.includes("CrackerXI")) {
    compat32Bit = "No";
  }

  return {
    bundleId,
    version,
    build,
    minOS,
    devices,
    displayName,
    bundleName: plistObj.CFBundleName,
    compat32Bit,
    raw: plistObj,
  };
}

