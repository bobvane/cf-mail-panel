import { HTML } from "./ui.js";

const CF_API = "https://api.cloudflare.com/client/v4";
const SESSION_DAYS = 7;

export function validatePassword(password) {
  if (typeof password !== "string" || password.length < 10) return "密码至少需要 10 位";
  if (!/[a-z]/.test(password)) return "密码需要包含小写字母";
  if (!/[A-Z]/.test(password)) return "密码需要包含大写字母";
  if (!/[0-9]/.test(password)) return "密码需要包含数字";
  if (!/[^A-Za-z0-9]/.test(password)) return "密码需要包含符号";
  return "";
}

export function normalizeAlias(name) {
  return String(name || "").trim().toLowerCase();
}

export function validateAlias(name) {
  if (!/^[a-z0-9](?:[a-z0-9._-]{0,62}[a-z0-9])?$/.test(name)) {
    return "别名只能用小写字母、数字、点、下划线和连字符，且不能以符号开头或结尾";
  }
  return "";
}

export function validateEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || "").trim());
}

export function decideForward({ aliases, settings, recipient }) {
  const local = String(recipient || "").split("@")[0].toLowerCase().split("+")[0];
  const alias = aliases.find((item) => item.name === local);
  if (alias?.enabled) return { action: "forward", target: alias.target, alias: alias.name };
  if (alias && !alias.enabled) return { action: "reject", reason: "别名已停用" };
  if (settings?.catchAllPolicy === "default" && settings.defaultTarget) {
    return { action: "forward", target: settings.defaultTarget, alias: local };
  }
  return { action: "reject", reason: "别名不存在" };
}

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers },
  });
}

function error(message, status = 400) {
  return json({ error: message }, status);
}

function bytesToBase64(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function base64ToBytes(value) {
  const binary = atob(value);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

function randomBytes(length) {
  return crypto.getRandomValues(new Uint8Array(length));
}

async function sha256Hex(text) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function hashPassword(password, salt = randomBytes(16)) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations: 100000 },
    key,
    256,
  );
  return { salt: bytesToBase64(salt), hash: bytesToBase64(new Uint8Array(bits)) };
}

async function verifyPassword(password, stored) {
  if (!stored?.salt || !stored?.hash) return false;
  const candidate = await hashPassword(password, base64ToBytes(stored.salt));
  return timingSafeEqual(candidate.hash, stored.hash);
}

function timingSafeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function getJSON(env, key, fallback) {
  const value = await env.KV.get(key, "json");
  return value ?? fallback;
}

async function putJSON(env, key, value) {
  await env.KV.put(key, JSON.stringify(value));
}

async function encryptionKey(env) {
  let secret = env.SESSION_SECRET;
  if (!secret) {
    secret = await env.KV.get("system:secret");
    if (!secret) {
      secret = bytesToBase64(randomBytes(32));
      await env.KV.put("system:secret", secret);
    }
  }
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secret));
  return crypto.subtle.importKey("raw", digest, "AES-GCM", false, ["encrypt", "decrypt"]);
}

async function encryptText(env, text) {
  const iv = randomBytes(12);
  const cipher = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    await encryptionKey(env),
    new TextEncoder().encode(text),
  );
  return { iv: bytesToBase64(iv), data: bytesToBase64(new Uint8Array(cipher)) };
}

async function decryptText(env, stored) {
  if (!stored?.iv || !stored?.data) return "";
  const plain = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: base64ToBytes(stored.iv) },
    await encryptionKey(env),
    base64ToBytes(stored.data),
  );
  return new TextDecoder().decode(plain);
}

function cookieValue(request, name) {
  const cookie = request.headers.get("cookie") || "";
  for (const part of cookie.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return rest.join("=");
  }
  return "";
}

async function createSession(env) {
  const token = bytesToBase64(randomBytes(32)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
  const key = `session:${await sha256Hex(token)}`;
  await env.KV.put(key, JSON.stringify({ createdAt: Date.now() }), {
    expirationTtl: SESSION_DAYS * 24 * 60 * 60,
  });
  return token;
}

function sessionCookie(token) {
  return `session=${token}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${SESSION_DAYS * 24 * 60 * 60}`;
}

async function isAuthenticated(request, env) {
  const token = cookieValue(request, "session");
  if (!token) return false;
  return Boolean(await env.KV.get(`session:${await sha256Hex(token)}`));
}

async function cf(env, token, path, options = {}) {
  const response = await fetch(`${CF_API}${path}`, {
    ...options,
    headers: {
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
      ...(options.headers || {}),
    },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.success === false) {
    const message = data.errors?.map((item) => item.message).filter(Boolean).join("；");
    throw new Error(message || `Cloudflare API 请求失败（${response.status}）`);
  }
  return data.result;
}

async function findZone(env, token, domain) {
  const zones = await cf(env, token, `/zones?name=${encodeURIComponent(domain)}`);
  const zone = zones?.[0];
  if (!zone) throw new Error("没有找到这个域名。请确认域名已添加到当前 Cloudflare 账号，且 Token 有权访问它。");
  return zone;
}

async function ensureDestination(env, token, accountId, email) {
  const addresses = await cf(env, token, `/accounts/${accountId}/email/routing/addresses?per_page=100`);
  let found = addresses.find((item) => item.email?.toLowerCase() === email.toLowerCase());
  if (!found) {
    found = await cf(env, token, `/accounts/${accountId}/email/routing/addresses`, {
      method: "POST",
      body: JSON.stringify({ email }),
    });
  }
  return found;
}

async function ensureDmarc(env, token, zoneId, domain) {
  const records = await cf(
    env,
    token,
    `/zones/${zoneId}/dns_records?type=TXT&name=${encodeURIComponent(`_dmarc.${domain}`)}`,
  );
  if (records.some((record) => String(record.content).includes("v=DMARC1"))) return;
  await cf(env, token, `/zones/${zoneId}/dns_records`, {
    method: "POST",
    body: JSON.stringify({
      type: "TXT",
      name: `_dmarc.${domain}`,
      content: "v=DMARC1; p=none;",
      ttl: 1,
      comment: "CF Mail Panel DMARC",
    }),
  });
}

async function configureCloudflare(env, { domain, token, workerName, defaultTarget }) {
  const zone = await findZone(env, token, domain);
  const accountId = zone.account?.id;
  if (!accountId) throw new Error("无法确定 Cloudflare 账号，请检查 Token 权限。");

  const destination = await ensureDestination(env, token, accountId, defaultTarget);

  try {
    await cf(env, token, `/zones/${zone.id}/email/routing/dns`, {
      method: "POST",
      body: JSON.stringify({ name: domain }),
    });
  } catch (firstError) {
    try {
      await cf(env, token, `/zones/${zone.id}/email/routing/enable`, { method: "POST", body: "{}" });
    } catch {
      throw firstError;
    }
  }

  await ensureDmarc(env, token, zone.id, domain);

  await cf(env, token, `/zones/${zone.id}/email/routing/rules/catch_all`, {
    method: "PUT",
    body: JSON.stringify({
      name: "CF Mail Panel catch-all",
      enabled: true,
      matchers: [{ type: "all" }],
      actions: [{ type: "worker", value: [workerName] }],
    }),
  });

  return { zoneId: zone.id, accountId, destinationVerified: Boolean(destination.verified) };
}

async function healthChecks(env, settings, token) {
  const checks = [];
  const records = await cf(env, token, `/zones/${settings.zoneId}/dns_records?per_page=100`);
  const rootMx = records.filter((r) => r.type === "MX" && r.name === settings.domain);
  checks.push({
    label: "收信 MX 记录",
    hint: "告诉别人邮件该送到 Cloudflare。",
    ok: rootMx.some((r) => String(r.content).includes("mx.cloudflare.net")),
  });
  checks.push({
    label: "SPF 记录",
    hint: "声明 Cloudflare 可以代表域名处理邮件。",
    ok: records.some((r) => r.type === "TXT" && r.name === settings.domain && String(r.content).includes("_spf.mx.cloudflare.net")),
  });
  checks.push({
    label: "DKIM 记录",
    hint: "邮件签名验证记录。",
    ok: records.some((r) => r.type === "TXT" && r.name.includes("._domainkey.") && String(r.content).includes("DKIM")),
  });
  checks.push({
    label: "DMARC 记录",
    hint: "防止别人冒充你的域名发邮件。",
    ok: records.some((r) => r.type === "TXT" && r.name === `_dmarc.${settings.domain}` && String(r.content).includes("v=DMARC1")),
  });

  let routingOk = false;
  try {
    const routing = await cf(env, token, `/zones/${settings.zoneId}/email/routing`);
    routingOk = Boolean(routing.enabled);
  } catch {}
  checks.push({ label: "Email Routing", hint: "Cloudflare 域名邮箱收信服务。", ok: routingOk });

  let catchAllOk = false;
  try {
    const rule = await cf(env, token, `/zones/${settings.zoneId}/email/routing/rules/catch_all`);
    catchAllOk = Boolean(
      rule.enabled && rule.actions?.some((a) => a.type === "worker" && a.value?.includes(settings.workerName)),
    );
  } catch {}
  checks.push({ label: "别名收信规则", hint: "把所有名字的邮件交给面板处理。", ok: catchAllOk });

  let destinationOk = false;
  try {
    const addresses = await cf(env, token, `/accounts/${settings.accountId}/email/routing/addresses?per_page=100`);
    destinationOk = addresses.some(
      (item) => item.email?.toLowerCase() === settings.defaultTarget.toLowerCase() && item.verified,
    );
  } catch {}
  checks.push({
    label: "转发邮箱验证",
    hint: destinationOk ? "默认转发邮箱已验证。" : "请打开 Cloudflare 发到默认邮箱的验证邮件并点击验证。",
    ok: destinationOk,
  });

  return { ok: checks.every((check) => check.ok), checks };
}

async function addLog(env, entry) {
  const logs = await getJSON(env, "logs", []);
  logs.unshift({ time: Date.now(), ...entry });
  await putJSON(env, "logs", logs.slice(0, 100));
}

async function handleApi(request, env, url) {
  const auth = await getJSON(env, "auth", null);
  const settings = await getJSON(env, "settings", null);
  const authenticated = await isAuthenticated(request, env);

  if (url.pathname === "/api/state" && request.method === "GET") {
    const aliases = authenticated ? await getJSON(env, "aliases", []) : [];
    const logs = authenticated ? await getJSON(env, "logs", []) : [];
    const tokenStored = authenticated ? await getJSON(env, "cfToken", null) : null;
    return json({
      hasPassword: Boolean(auth),
      authenticated,
      configured: Boolean(settings),
      domain: authenticated ? settings?.domain || "" : "",
      defaultTarget: authenticated ? settings?.defaultTarget || "" : "",
      catchAllPolicy: settings?.catchAllPolicy || "reject",
      tokenConfigured: Boolean(tokenStored),
      tokenMask: tokenStored?.mask || "",
      suggestedWorkerName: url.hostname.endsWith(".workers.dev") ? url.hostname.split(".")[0] : "cf-mail-panel",
      aliases,
      logs,
    });
  }

  if (url.pathname === "/api/setup-password" && request.method === "POST") {
    if (auth) return error("管理员密码已经设置，请直接登录", 409);
    const { password } = await request.json();
    const problem = validatePassword(password);
    if (problem) return error(problem);
    await putJSON(env, "auth", await hashPassword(password));
    const token = await createSession(env);
    return json({ ok: true }, 200, { "set-cookie": sessionCookie(token) });
  }

  if (url.pathname === "/api/login" && request.method === "POST") {
    const ip = request.headers.get("cf-connecting-ip") || "unknown";
    const failKey = `login-fail:${await sha256Hex(ip)}`;
    const fails = Number((await env.KV.get(failKey)) || 0);
    if (fails >= 10) return error("登录失败次数太多，请稍后再试", 429);
    const { password } = await request.json();
    if (!(await verifyPassword(password || "", auth))) {
      await env.KV.put(failKey, String(fails + 1), { expirationTtl: 15 * 60 });
      return error("密码不正确", 401);
    }
    await env.KV.delete(failKey);
    const token = await createSession(env);
    return json({ ok: true }, 200, { "set-cookie": sessionCookie(token) });
  }

  if (!authenticated) return error("请先登录", 401);

  if (url.pathname === "/api/logout" && request.method === "POST") {
    const token = cookieValue(request, "session");
    if (token) await env.KV.delete(`session:${await sha256Hex(token)}`);
    return json({ ok: true }, 200, { "set-cookie": "session=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0" });
  }

  if (url.pathname === "/api/zones" && request.method === "POST") {
    const body = await request.json();
    const token = String(body.token || "").trim();
    if (!token) return error("请先粘贴 Cloudflare API Token");
    const zones = await cf(env, token, "/zones?per_page=100&status=active");
    return json({
      zones: (zones || []).map((zone) => ({
        id: zone.id,
        name: zone.name,
        accountId: zone.account?.id || "",
        accountName: zone.account?.name || "",
      })),
    });
  }

  if (url.pathname === "/api/setup" && request.method === "POST") {
    const body = await request.json();
    const domain = String(body.domain || "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
    const defaultTarget = String(body.defaultTarget || "").trim();
    const token = String(body.token || "").trim();
    const workerName = String(body.workerName || "cf-mail-panel").trim();
    if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(domain)) return error("域名格式不正确，例如 example.com");
    if (!validateEmail(defaultTarget)) return error("转发邮箱格式不正确");
    if (!token) return error("请粘贴 Cloudflare API Token");
    if (!workerName) return error("请填写 Worker 名称");

    const configured = await configureCloudflare(env, { domain, token, workerName, defaultTarget });
    const encrypted = await encryptText(env, token);
    await putJSON(env, "cfToken", { ...encrypted, mask: `••••${token.slice(-4)}` });
    await putJSON(env, "settings", {
      domain,
      defaultTarget,
      workerName,
      zoneId: configured.zoneId,
      accountId: configured.accountId,
      catchAllPolicy: "reject",
    });
    return json({
      ok: true,
      message: configured.destinationVerified
        ? "自动配置完成。现在可以添加邮箱别名了。"
        : "自动配置完成。Cloudflare 已给默认转发邮箱发验证邮件，请点开链接验证后再测试收信。",
    });
  }

  if (!settings) return error("请先完成首次设置", 409);
  const tokenStored = await getJSON(env, "cfToken", null);
  const token = tokenStored ? await decryptText(env, tokenStored) : "";

  if (url.pathname === "/api/health" && request.method === "GET") {
    if (!token) return error("API Token 未配置，无法检测");
    return json(await healthChecks(env, settings, token));
  }

  if (url.pathname === "/api/repair" && request.method === "POST") {
    if (!token) return error("API Token 未配置，无法自动修复");
    const configured = await configureCloudflare(env, {
      domain: settings.domain,
      token,
      workerName: settings.workerName,
      defaultTarget: settings.defaultTarget,
    });
    await putJSON(env, "settings", { ...settings, zoneId: configured.zoneId, accountId: configured.accountId });
    const health = await healthChecks(env, { ...settings, ...configured }, token);
    return json({
      ok: health.ok,
      message: health.ok
        ? "自动修复完成，邮箱设置已恢复正常。"
        : "已尝试修复，但仍有异常。请看状态清单，可能是转发邮箱还没验证。",
      health,
    });
  }

  if (url.pathname === "/api/aliases" && request.method === "POST") {
    const body = await request.json();
    const name = normalizeAlias(body.name);
    const target = String(body.target || "").trim();
    const note = String(body.note || "").trim().slice(0, 100);
    const problem = validateAlias(name);
    if (problem) return error(problem);
    if (!validateEmail(target)) return error("转发邮箱格式不正确");
    const aliases = await getJSON(env, "aliases", []);
    if (aliases.some((alias) => alias.name === name)) return error("这个别名已经存在");
    let destinationVerified = false;
    if (token) {
      const destination = await ensureDestination(env, token, settings.accountId, target);
      destinationVerified = Boolean(destination.verified);
    }
    aliases.push({ name, target, note, enabled: true, createdAt: Date.now() });
    aliases.sort((a, b) => a.name.localeCompare(b.name));
    await putJSON(env, "aliases", aliases);
    return json({
      ok: true,
      message: destinationVerified
        ? `已添加 ${name}@${settings.domain}，现在就可以收信转发。`
        : `已添加 ${name}@${settings.domain}。Cloudflare 会给转发邮箱发验证邮件，验证后才能收到转发。`,
    });
  }

  if (url.pathname === "/api/aliases/toggle" && request.method === "POST") {
    const { name } = await request.json();
    const aliases = await getJSON(env, "aliases", []);
    const alias = aliases.find((item) => item.name === normalizeAlias(name));
    if (!alias) return error("别名不存在", 404);
    alias.enabled = !alias.enabled;
    await putJSON(env, "aliases", aliases);
    return json({ ok: true });
  }

  if (url.pathname === "/api/aliases/delete" && request.method === "POST") {
    const { name } = await request.json();
    const aliases = await getJSON(env, "aliases", []);
    await putJSON(env, "aliases", aliases.filter((item) => item.name !== normalizeAlias(name)));
    return json({ ok: true });
  }

  if (url.pathname === "/api/settings" && request.method === "POST") {
    const body = await request.json();
    const catchAllPolicy = body.catchAllPolicy === "default" ? "default" : "reject";
    await putJSON(env, "settings", { ...settings, catchAllPolicy });
    return json({ ok: true });
  }

  return error("接口不存在", 404);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    try {
      if (url.pathname.startsWith("/api/")) return await handleApi(request, env, url);
      return new Response(HTML, {
        headers: {
          "content-type": "text/html; charset=utf-8",
          "cache-control": "no-store",
          "x-content-type-options": "nosniff",
          "referrer-policy": "no-referrer",
          "content-security-policy": "default-src 'self'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'",
        },
      });
    } catch (err) {
      return error(err?.message || "服务器出错，请稍后重试", 500);
    }
  },

  async email(message, env) {
    const settings = await getJSON(env, "settings", null);
    const aliases = await getJSON(env, "aliases", []);
    const decision = decideForward({ aliases, settings, recipient: message.to });
    if (decision.action !== "forward") {
      await addLog(env, { to: message.to, from: message.from, ok: false, result: `拒收：${decision.reason}` });
      message.setReject(decision.reason);
      return;
    }
    try {
      await message.forward(decision.target);
      await addLog(env, { to: message.to, from: message.from, ok: true, result: `已转发到 ${decision.target}` });
    } catch (err) {
      await addLog(env, { to: message.to, from: message.from, ok: false, result: `转发失败：${err.message}` });
      throw err;
    }
  },
};
