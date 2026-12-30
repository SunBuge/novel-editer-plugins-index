#!/usr/bin/env node
// 写作助手插件市场索引审核脚本（Node.js ≥ 18，无第三方依赖）。
//
// 用法：
//   node scripts/check-index.mjs                        # 校验本仓库 index.json（联网下载并校验安装包、签名与截图）
//   node scripts/check-index.mjs --index <URL|路径>     # 校验指定索引（https 地址或本地文件）
//   node scripts/check-index.mjs --trusted-keys <路径>  # 追加第三方发布者公钥（trusted_keys.json 格式，可多次传入）
//   node scripts/check-index.mjs --offline              # 只做结构校验（不联网）
//
// 校验内容：
// 1. 索引结构：version === 1、plugins 非空且 ≤ 200 条、id 唯一且合法（与宿主同规则）、name、
//    latest / minAppVersion 为 SemVer、downloadUrl 为 https、sha256 为 64 位十六进制、
//    permissions 均为宿主已知权限且无重复、repo / categories / screenshots 合法；
// 2. 联网校验（默认）：
//    - 下载 downloadUrl（≤ 5MB），SHA-256 必须等于索引 sha256；
//    - 解析 zip（stored / deflate），校验 manifest.json 的 id / version 与索引一致、权限声明与索引一致；
//    - signature.json 必须存在且为有效的 Ed25519 签名（载荷 = 域串 + 按路径升序的文件 SHA-256，与宿主一致）；
//      受信任公钥 = 内置官方发布者 sunbuge + --trusted-keys 传入的公钥（同 keyId 后者覆盖前者）；
//    - 逐张下载 screenshots（≤ 512KB），校验文件头为 PNG / JPEG / WebP / GIF。
// 任何一项失败时进程退出码为 1；全部通过为 0。

import { createHash, createPublicKey, verify } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { inflateRawSync } from "node:zlib";

const SIGNING_DOMAIN = "novelediter-plugin-signature-v1";
const ED25519_SPKI_PREFIX = Buffer.from("302a300506032b6570032100", "hex");
const MAX_PACKAGE_BYTES = 5 * 1024 * 1024;
const MAX_PACKAGE_FILES = 256;
const MAX_SCREENSHOTS = 4;
const MAX_SCREENSHOT_URL_LEN = 512;
const MAX_SCREENSHOT_BYTES = 512 * 1024;
const MAX_PLUGINS = 200;

// 宿主已知权限（与 src/plugin/manifest.rs 的 KNOWN_PERMISSIONS 保持一致）。
const KNOWN_PERMISSIONS = [
  "work.read",
  "chapter.read",
  "selection.read",
  "editor.insert",
  "storage",
  "clipboard.read",
  "clipboard.write",
  "net",
  "ai",
  "notify",
  "plugins.read",
  "plugins.install",
];

// 应用内置信任的官方发布者公钥（与宿主 src/plugin/signature.rs 的 BUILTIN_TRUSTED_KEYS 保持一致）。
const BUILTIN_TRUSTED_KEYS = [
  {
    keyId: "sunbuge",
    publicKey: "a61b378eaaf08bb7732b5be57e8f351f723eda665b5caebe1bfeda4fec54ebdb",
    label: "SunBuge（官方示例发布者）",
  },
];

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const DEFAULT_INDEX = join(SCRIPT_DIR, "..", "index.json");

function sha256Hex(buffer) {
  return createHash("sha256").update(buffer).digest("hex");
}

function isSemver(value) {
  if (typeof value !== "string") return false;
  const core = value.split(/[-+]/)[0].trim();
  const parts = core.split(".");
  return parts.length === 3 && parts.every((part) => /^\d+$/.test(part));
}

function isValidPluginId(value) {
  return (
    typeof value === "string" &&
    value.length > 0 &&
    value.length <= 64 &&
    /[A-Za-z0-9]/.test(value) &&
    /^[A-Za-z0-9._-]+$/.test(value)
  );
}

function isHttpsUrl(value, maxLen = 2048) {
  return (
    typeof value === "string" &&
    value.length > 0 &&
    value.length <= maxLen &&
    value.toLowerCase().startsWith("https://") &&
    !/[\s\u0000-\u001f\u007f]/.test(value)
  );
}

function isLocalizedText(value) {
  if (typeof value === "string") return value.trim().length > 0;
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const items = Object.values(value);
    return items.length > 0 && items.every((item) => typeof item === "string") && items.some((item) => item.trim().length > 0);
  }
  return false;
}

function isValidRepo(value) {
  if (typeof value !== "string") return false;
  if (/^https:\/\/github\.com\/[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+\/?$/.test(value)) return true;
  return /^[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+$/.test(value);
}

function imageKind(bytes) {
  if (bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return "png";
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "jpg";
  if (
    bytes.length >= 12 &&
    bytes.subarray(0, 4).toString("ascii") === "RIFF" &&
    bytes.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "webp";
  }
  if (bytes.length >= 6) {
    const head = bytes.subarray(0, 6).toString("ascii");
    if (head === "GIF87a" || head === "GIF89a") return "gif";
  }
  return null;
}

async function fetchBuffer(url, maxBytes) {
  const response = await fetch(url, {
    redirect: "follow",
    headers: { "User-Agent": "novelediter-plugin-index-checker" },
  });
  if (!response.ok) throw new Error(`下载失败：HTTP ${response.status}（${url}）`);
  const declared = Number(response.headers.get("content-length") || 0);
  if (declared > maxBytes) throw new Error(`内容超过大小上限（${maxBytes} 字节）`);
  const buffer = Buffer.from(await response.arrayBuffer());
  if (buffer.length > maxBytes) throw new Error(`内容超过大小上限（${maxBytes} 字节）`);
  return buffer;
}

async function loadIndex(source) {
  if (/^https:\/\//i.test(source)) {
    const buffer = await fetchBuffer(source, 1024 * 1024);
    return JSON.parse(buffer.toString("utf8"));
  }
  if (/^http:\/\//i.test(source)) throw new Error("索引地址必须是 https://（或本地文件路径）");
  return JSON.parse(readFileSync(source, "utf8"));
}

function loadTrustedKeys(file) {
  const raw = JSON.parse(readFileSync(file, "utf8"));
  const list = Array.isArray(raw) ? raw : raw && Array.isArray(raw.keys) ? raw.keys : null;
  if (!list) throw new Error(`trusted_keys 文件格式应为 { "keys": [...] } 或数组：${file}`);
  const keys = [];
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const keyId = String(item.keyId || item.key_id || "").trim();
    const publicKey = String(item.publicKey || item.public_key || "").trim().toLowerCase();
    if (!keyId || !/^[0-9a-f]{64}$/.test(publicKey)) {
      throw new Error(`trusted_keys 中公钥非法（keyId=${keyId || "?"}，应为 64 位十六进制）：${file}`);
    }
    keys.push({ keyId, publicKey, label: String(item.label || "") });
  }
  return keys;
}

// 最小 zip 读取器：支持 stored(0) / deflate(8)，返回 Map<路径, Buffer>。
function readZip(buffer) {
  const minEocd = Math.max(0, buffer.length - 22 - 0xffff);
  let eocd = -1;
  for (let i = buffer.length - 22; i >= minEocd; i--) {
    if (buffer.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error("不是有效的 zip（缺少中央目录结尾记录）");
  const totalEntries = buffer.readUInt16LE(eocd + 10);
  const cdOffset = buffer.readUInt32LE(eocd + 16);
  if (totalEntries === 0) throw new Error("zip 为空（没有任何文件）");
  if (totalEntries > MAX_PACKAGE_FILES) throw new Error(`zip 文件数超过上限（${MAX_PACKAGE_FILES}）`);
  if (cdOffset >= buffer.length) throw new Error("zip 中央目录偏移非法");

  const files = new Map();
  let totalSize = 0;
  let cursor = cdOffset;
  for (let index = 0; index < totalEntries; index++) {
    if (cursor + 46 > buffer.length || buffer.readUInt32LE(cursor) !== 0x02014b50) {
      throw new Error("zip 中央目录损坏");
    }
    const method = buffer.readUInt16LE(cursor + 10);
    const compSize = buffer.readUInt32LE(cursor + 20);
    const uncompSize = buffer.readUInt32LE(cursor + 24);
    const nameLen = buffer.readUInt16LE(cursor + 28);
    const extraLen = buffer.readUInt16LE(cursor + 30);
    const commentLen = buffer.readUInt16LE(cursor + 32);
    const localOffset = buffer.readUInt32LE(cursor + 42);
    const name = buffer.subarray(cursor + 46, cursor + 46 + nameLen).toString("utf8");
    cursor += 46 + nameLen + extraLen + commentLen;
    if (
      !name ||
      name.startsWith("/") ||
      name.includes("\\") ||
      name.split("/").includes("..") ||
      name.split("/").some((part) => part === "")
    ) {
      throw new Error(`zip 内路径非法：${name}`);
    }
    if (localOffset + 30 > buffer.length || buffer.readUInt32LE(localOffset) !== 0x04034b50) {
      throw new Error(`zip 本地文件头损坏：${name}`);
    }
    const localNameLen = buffer.readUInt16LE(localOffset + 26);
    const localExtraLen = buffer.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + localNameLen + localExtraLen;
    const dataEnd = dataStart + compSize;
    if (dataEnd > buffer.length) throw new Error(`zip 数据越界：${name}`);
    const raw = buffer.subarray(dataStart, dataEnd);
    let data;
    if (method === 0) data = Buffer.from(raw);
    else if (method === 8) data = inflateRawSync(raw);
    else throw new Error(`不支持的 zip 压缩方式 ${method}：${name}`);
    if (data.length !== uncompSize) throw new Error(`zip 文件大小不一致：${name}`);
    totalSize += data.length;
    if (totalSize > MAX_PACKAGE_BYTES) throw new Error("插件包解压后超过大小上限（5MB）");
    files.set(name, data);
  }
  return files;
}

function signingPayload(files) {
  const names = Array.from(files.keys())
    .filter((name) => name !== "signature.json")
    .sort((left, right) => Buffer.compare(Buffer.from(left, "utf8"), Buffer.from(right, "utf8")));
  const lines = [SIGNING_DOMAIN];
  for (const name of names) lines.push(`${name}\t${sha256Hex(files.get(name))}`);
  return Buffer.from(lines.join("\n") + "\n", "utf8");
}

function verifyPackageSignature(files, trustedKeys) {
  const signatureRaw = files.get("signature.json");
  if (!signatureRaw) {
    return { ok: false, error: "缺少 signature.json（从插件市场安装强制要求签名）" };
  }
  let signature;
  try {
    signature = JSON.parse(signatureRaw.toString("utf8"));
  } catch {
    return { ok: false, error: "signature.json 不是合法 JSON" };
  }
  if (signature.version !== 1) return { ok: false, error: `不支持的签名版本：${signature.version}` };
  if (String(signature.algorithm || "").toLowerCase() !== "ed25519") {
    return { ok: false, error: `不支持的签名算法：${signature.algorithm}` };
  }
  const keyId = String(signature.keyId || "").trim();
  if (!keyId) return { ok: false, error: "signature.json 缺少 keyId" };
  const signatureHex = String(signature.signature || "").trim().toLowerCase();
  if (!/^[0-9a-f]{128}$/.test(signatureHex)) {
    return { ok: false, error: "签名格式非法（应为 128 位十六进制）", keyId };
  }
  const key = trustedKeys.get(keyId);
  if (!key) {
    return {
      ok: false,
      keyId,
      error: `发布者公钥「${keyId}」不在受信任集合中；第三方发布者请用 --trusted-keys 提供其 trusted_keys.json`,
    };
  }
  let valid = false;
  try {
    const publicKey = createPublicKey({
      key: Buffer.concat([ED25519_SPKI_PREFIX, Buffer.from(key.publicKey, "hex")]),
      format: "der",
      type: "spki",
    });
    valid = verify(null, signingPayload(files), publicKey, Buffer.from(signatureHex, "hex"));
  } catch (error) {
    return { ok: false, error: `验签异常：${error.message}`, keyId };
  }
  if (!valid) {
    return { ok: false, keyId, error: `签名无效（${keyId}）：签名与包内容不匹配，包内容可能被修改` };
  }
  return { ok: true, keyId, label: key.label || "" };
}

function checkEntryShape(entry, errors) {
  if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
    errors.push("条目应为对象");
    return;
  }
  if (!isValidPluginId(entry.id)) errors.push(`id 非法（应为 1~64 位字母数字与 . _ -）：${JSON.stringify(entry.id)}`);
  if (!isLocalizedText(entry.name)) errors.push("缺少 name（字符串或 { zh-CN, en } 对象）");
  if (entry.description !== undefined && !isLocalizedText(entry.description)) {
    errors.push("description 格式应为字符串或 { zh-CN, en } 对象");
  }
  if (entry.author !== undefined && typeof entry.author !== "string") errors.push("author 应为字符串");
  if (!isSemver(entry.latest)) errors.push(`latest 不是合法 SemVer：${JSON.stringify(entry.latest)}`);
  if (!isHttpsUrl(entry.downloadUrl)) errors.push("downloadUrl 必须是以 https:// 开头的下载地址");
  if (typeof entry.sha256 !== "string" || !/^[0-9a-f]{64}$/i.test(entry.sha256)) {
    errors.push("sha256 应为 64 位十六进制字符串");
  }
  if (entry.repo !== undefined && !isValidRepo(entry.repo)) {
    errors.push("repo 应为 owner/repo 或 https://github.com/owner/repo");
  }
  if (entry.permissions !== undefined) {
    if (!Array.isArray(entry.permissions)) {
      errors.push("permissions 应为数组");
    } else {
      const seen = new Set();
      for (const permission of entry.permissions) {
        if (typeof permission !== "string" || !KNOWN_PERMISSIONS.includes(permission)) {
          errors.push(`未知权限：${JSON.stringify(permission)}`);
        } else if (seen.has(permission)) {
          errors.push(`权限重复声明：${permission}`);
        } else {
          seen.add(permission);
        }
      }
    }
  }
  if (entry.categories !== undefined) {
    if (
      !Array.isArray(entry.categories) ||
      entry.categories.length > 24 ||
      entry.categories.some((item) => typeof item !== "string" || !item.trim() || item.length > 32)
    ) {
      errors.push("categories 应为不超过 24 个非空字符串（每个 ≤32 字符）");
    }
  }
  if (entry.minAppVersion !== undefined && !isSemver(entry.minAppVersion)) {
    errors.push(`minAppVersion 不是合法 SemVer：${JSON.stringify(entry.minAppVersion)}`);
  }
  if (entry.screenshots !== undefined) {
    if (!Array.isArray(entry.screenshots)) {
      errors.push("screenshots 应为数组");
    } else {
      if (entry.screenshots.length > MAX_SCREENSHOTS) {
        errors.push(`screenshots 超过数量上限（最多 ${MAX_SCREENSHOTS} 张）`);
      }
      for (const shot of entry.screenshots) {
        if (!isHttpsUrl(shot, MAX_SCREENSHOT_URL_LEN)) {
          errors.push(`截图地址不合法（需为 https、≤${MAX_SCREENSHOT_URL_LEN} 字符）：${JSON.stringify(shot)}`);
        }
      }
    }
  }
}

async function checkEntryOnline(entry, trustedKeys, errors) {
  const notes = [];
  const packageBytes = await fetchBuffer(entry.downloadUrl, MAX_PACKAGE_BYTES);
  const actualSha = sha256Hex(packageBytes);
  if (actualSha !== String(entry.sha256).toLowerCase()) {
    errors.push(`SHA-256 不一致（索引 ${String(entry.sha256).toLowerCase()}，实际 ${actualSha}）`);
  }
  const files = readZip(packageBytes);
  const manifestRaw = files.get("manifest.json");
  if (!manifestRaw) {
    errors.push("安装包缺少 manifest.json");
  } else {
    let manifest;
    try {
      manifest = JSON.parse(manifestRaw.toString("utf8"));
    } catch {
      errors.push("包内 manifest.json 不是合法 JSON");
    }
    if (manifest) {
      if (manifest.id !== entry.id) {
        errors.push(`包内 manifest.id（${manifest.id}）与索引不一致`);
      }
      if (manifest.version !== entry.latest) {
        errors.push(`包内 manifest.version（${manifest.version}）与索引 latest（${entry.latest}）不一致`);
      }
      if (manifest.apiVersion !== 1) {
        errors.push(`包内 manifest.apiVersion 应为 1（实际 ${JSON.stringify(manifest.apiVersion)}）`);
      }
      const packagePerms = Array.isArray(manifest.permissions) ? manifest.permissions.map(String).sort() : [];
      const entryPerms = Array.isArray(entry.permissions) ? entry.permissions.map(String).sort() : [];
      if (packagePerms.join(",") !== entryPerms.join(",")) {
        errors.push(
          `索引 permissions（[${entryPerms.join(", ")}]）与包内声明（[${packagePerms.join(", ")}]）不一致`
        );
      }
    }
  }
  const signature = verifyPackageSignature(files, trustedKeys);
  if (!signature.ok) {
    errors.push(`签名校验失败：${signature.error}`);
  } else {
    notes.push(`签名有效：${signature.label || signature.keyId}（${signature.keyId}）`);
  }
  if (Array.isArray(entry.screenshots)) {
    for (const shot of entry.screenshots) {
      if (!isHttpsUrl(shot, MAX_SCREENSHOT_URL_LEN)) continue;
      try {
        const bytes = await fetchBuffer(shot, MAX_SCREENSHOT_BYTES);
        const kind = imageKind(bytes);
        if (!kind) errors.push(`截图不是受支持的图片格式（PNG / JPEG / WebP / GIF）：${shot}`);
        else notes.push(`截图 ${kind} ${(bytes.length / 1024).toFixed(1)}KB`);
      } catch (error) {
        errors.push(`截图下载失败：${shot}（${error.message}）`);
      }
    }
  }
  return notes;
}

function parseArgs(argv) {
  const options = { index: "", trustedKeys: [], offline: false, help: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--offline") options.offline = true;
    else if (arg === "--help" || arg === "-h") options.help = true;
    else if (arg === "--index") {
      const value = argv[++i];
      if (!value) throw new Error("--index 需要一个值");
      options.index = value;
    } else if (arg === "--trusted-keys") {
      const value = argv[++i];
      if (!value) throw new Error("--trusted-keys 需要一个值");
      options.trustedKeys.push(value);
    } else {
      throw new Error(`未知参数：${arg}（使用 --help 查看用法）`);
    }
  }
  return options;
}

function printHelp() {
  console.log(`写作助手插件市场索引审核脚本（Node.js ≥ 18，无第三方依赖）

用法：
  node scripts/check-index.mjs                       校验本仓库 index.json
  node scripts/check-index.mjs --index <URL|路径>    校验指定索引
  node scripts/check-index.mjs --trusted-keys <路径> 追加第三方发布者公钥（可多次）
  node scripts/check-index.mjs --offline             仅结构校验（不联网）
  node scripts/check-index.mjs --help                显示本帮助`);
}

async function main() {
  let options;
  try {
    options = parseArgs(process.argv.slice(2));
  } catch (error) {
    console.error(`参数错误：${error.message}`);
    process.exitCode = 1;
    return;
  }
  if (options.help) {
    printHelp();
    return;
  }

  const source = options.index
    ? /^https?:\/\//i.test(options.index)
      ? options.index
      : isAbsolute(options.index)
        ? options.index
        : resolve(process.cwd(), options.index)
    : DEFAULT_INDEX;
  console.log(`校验索引：${source}${options.offline ? "（离线模式：仅结构校验）" : ""}`);

  const trustedKeys = new Map(BUILTIN_TRUSTED_KEYS.map((key) => [key.keyId, { ...key }]));
  for (const file of options.trustedKeys) {
    let keys;
    try {
      keys = loadTrustedKeys(isAbsolute(file) ? file : resolve(process.cwd(), file));
    } catch (error) {
      console.error(`读取 --trusted-keys 失败：${error.message}`);
      process.exitCode = 1;
      return;
    }
    for (const key of keys) trustedKeys.set(key.keyId, key);
  }

  let index;
  try {
    index = await loadIndex(source);
  } catch (error) {
    console.error(`读取索引失败：${error.message}`);
    process.exitCode = 1;
    return;
  }

  const indexErrors = [];
  if (!index || typeof index !== "object" || Array.isArray(index)) {
    console.error("索引应为 JSON 对象");
    process.exitCode = 1;
    return;
  }
  if (index.version !== 1) indexErrors.push(`索引 version 应为 1（实际 ${JSON.stringify(index.version)}）`);
  if (typeof index.updatedAt !== "string" || !/^\d{4}-\d{2}-\d{2}/.test(index.updatedAt)) {
    indexErrors.push("updatedAt 应为 ISO 8601 时间字符串");
  }
  const plugins = Array.isArray(index.plugins) ? index.plugins : null;
  if (!plugins) indexErrors.push("索引缺少 plugins 数组");
  else {
    if (plugins.length === 0) indexErrors.push("plugins 为空：至少收录一个插件");
    if (plugins.length > MAX_PLUGINS) indexErrors.push(`plugins 超过上限（最多 ${MAX_PLUGINS} 条）`);
  }

  let passed = 0;
  let failed = 0;
  const seenIds = new Set();
  if (plugins) {
    for (let i = 0; i < plugins.length; i++) {
      const entry = plugins[i];
      const errors = [];
      const id = entry && typeof entry === "object" ? String(entry.id ?? "") : "";
      const label = id || `#${i}`;
      checkEntryShape(entry, errors);
      if (id) {
        if (seenIds.has(id)) errors.push(`id 重复：${id}`);
        seenIds.add(id);
      }
      let notes = [];
      if (!options.offline && errors.length === 0) {
        try {
          notes = await checkEntryOnline(entry, trustedKeys, errors);
        } catch (error) {
          errors.push(error.message);
        }
      }
      if (errors.length > 0) {
        failed++;
        console.log(`✘ ${label}${typeof entry?.latest === "string" ? ` v${entry.latest}` : ""}`);
        for (const error of errors) console.log(`    - ${error}`);
      } else {
        passed++;
        const version = typeof entry?.latest === "string" ? ` v${entry.latest}` : "";
        const suffix = notes.length > 0 ? `（${notes.join("；")}）` : "";
        console.log(`✔ ${label}${version}${suffix}`);
      }
    }
  }

  if (indexErrors.length > 0) {
    console.log("索引级错误：");
    for (const error of indexErrors) console.log(`    - ${error}`);
  }
  console.log("——");
  console.log(`共 ${plugins ? plugins.length : 0} 条：通过 ${passed}，失败 ${failed}；索引级错误 ${indexErrors.length} 个`);
  process.exitCode = failed > 0 || indexErrors.length > 0 ? 1 : 0;
}

main().catch((error) => {
  console.error(`校验异常：${error && error.stack ? error.stack : error}`);
  process.exitCode = 1;
});
