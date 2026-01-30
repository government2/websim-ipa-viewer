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

  const iconPath = findBestIconPath(zip);

  return {
    info: { ...(info || {}), ...(itunes || {}), iconPath },
    entries,
    zip,
  };
}

function findBestIconPath(zip) {
  const files = Object.keys(zip.files).filter((name) =>
    name.toLowerCase().endsWith(".png")
  );

  if (!files.length) return null;

  const selectBestByPrefix = (prefix) => {
    const candidates = files.filter((name) =>
      name.toLowerCase().includes(prefix.toLowerCase())
    );
    if (!candidates.length) return null;

    const scoreOf = (name) => {
      const matches = name.match(/\d+/g);
      if (!matches) return 0;
      return Math.max(...matches.map((n) => parseInt(n, 10) || 0));
    };

    let best = candidates[0];
    let bestScore = scoreOf(best);

    for (const candidate of candidates.slice(1)) {
      const score = scoreOf(candidate);
      if (score > bestScore) {
        best = candidate;
        bestScore = score;
      }
    }
    return best;
  };

  // Prefer AppIcon* PNGs with the highest numeric size in the filename
  let best = selectBestByPrefix("appicon");

  // Fallback to Icon* PNGs if no AppIcon* are found
  if (!best) {
    best = selectBestByPrefix("icon");
  }

  return best || null;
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

