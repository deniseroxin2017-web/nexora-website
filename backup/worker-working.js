	
const ALLOWED_ORIGINS = [
  "https://deniseroxin2017-web.github.io",
  "http://localhost:8080",
  "http://localhost:8081"
];

const SESSION_DURATION = 12 * 60 * 60;

const ALLOWED_STATUSES = [
  "Новая",
  "В работе",
  "Завершена",
  "Отменена"
];

function json(data, status = 200, origin = "") {
  const headers = {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  };

  if (ALLOWED_ORIGINS.includes(origin)) {
    headers["Access-Control-Allow-Origin"] = origin;
    headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS";
    headers["Access-Control-Allow-Headers"] = "Content-Type, Authorization";
    headers["Vary"] = "Origin";
  }

  return new Response(JSON.stringify(data), {
    status,
    headers
  });
}

function toBase64Url(bytes) {
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }

  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function fromBase64Url(value) {
  let base64 = value
    .replace(/-/g, "+")
    .replace(/_/g, "/");

  base64 += "=".repeat((4 - base64.length % 4) % 4);

  const binary = atob(base64);

  const bytes = new Uint8Array(binary.length);

  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }

  return bytes;
}

async function hmac(message, secret) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );

  return new Uint8Array(
    await crypto.subtle.sign(
      "HMAC",
      key,
      new TextEncoder().encode(message)
    )
  );
}

async function safeEqual(a, b) {
  const encoder = new TextEncoder();

  const hashA = new Uint8Array(
    await crypto.subtle.digest("SHA-256", encoder.encode(a))
  );

  const hashB = new Uint8Array(
    await crypto.subtle.digest("SHA-256", encoder.encode(b))
  );

  let difference = 0;

  for (let i = 0; i < hashA.length; i++) {
    difference |= hashA[i] ^ hashB[i];
  }

  return difference === 0;
}

async function createToken(secret) {
  const payload = {
    role: "owner",
    exp: Math.floor(Date.now() / 1000) + SESSION_DURATION
  };

  const encoded = toBase64Url(
    new TextEncoder().encode(JSON.stringify(payload))
  );

  const signature = toBase64Url(
    await hmac(encoded, secret)
  );

  return `${encoded}.${signature}`;
}

async function verifyToken(token, secret) {
  try {
    const parts = token.split(".");
    if (parts.length !== 2) return false;

    const [payloadPart, signaturePart] = parts;
    const expected = await hmac(payloadPart, secret);
    const received = fromBase64Url(signaturePart);

    if (expected.length !== received.length) return false;

    let difference = 0;

    for (let i = 0; i < expected.length; i++) {
      difference |= expected[i] ^ received[i];
    }

    if (difference !== 0) return false;

    const payload = JSON.parse(
      new TextDecoder().decode(fromBase64Url(payloadPart))
    );

    return (
      payload.role === "owner" &&
      Number.isFinite(payload.exp) &&
      payload.exp > Math.floor(Date.now() / 1000)
    );
  } catch {
    return false;
  }
}

// Проверка авторизации для закрытых маршрутов
async function isOwner(request, env) {
  const authorization =
    request.headers.get("Authorization") || "";

  const token = authorization.startsWith("Bearer ")
    ? authorization.slice(7)
    : "";

  return verifyToken(token, env.SESSION_SECRET);
}

// Запрос к Google Apps Script
async function callSheets(env, params) {
  const body = new URLSearchParams({
    ...params,
    secret: env.SHEETS_API_SECRET
  });

  const response = await fetch(env.APPS_SCRIPT_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded"
    },
    body
  });

  const text = await response.text();

  let result;

  try {
    result = JSON.parse(text);
  } catch {
    throw new Error("Invalid response from Google Apps Script");
  }

  if (!response.ok || !result.success) {
  console.error("Google Apps Script details:", {
    status: response.status,
    error: result.error || "Unknown error"
  });

  throw new Error("Google Apps Script request failed");
}

  return result;
}


const PASSWORD_ITERATIONS = 100000;
const EMPLOYEE_SESSION_DURATION = 12 * 60 * 60 * 1000;

// Преобразование байтов в Base64 URL
function bytesToBase64Url(bytes) {
  let binary = "";

  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }

  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

// Обратное преобразование
function base64UrlToBytes(value) {
  const base64 = value
    .replace(/-/g, "+")
    .replace(/_/g, "/");

  const binary = atob(base64);

  return Uint8Array.from(
    binary,
    char => char.charCodeAt(0)
  );
}

// Создание хеша пароля
async function hashEmployeePassword(password) {
  const encoder = new TextEncoder();

  const salt = crypto.getRandomValues(
    new Uint8Array(16)
  );

  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(password),
    "PBKDF2",
    false,
    ["deriveBits"]
  );

  const derived = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt,
      iterations: PASSWORD_ITERATIONS,
      hash: "SHA-256"
    },
    key,
    256
  );

  return [
    "pbkdf2",
    PASSWORD_ITERATIONS,
    bytesToBase64Url(salt),
    bytesToBase64Url(new Uint8Array(derived))
  ].join("$");
}

// Проверка пароля
async function verifyEmployeePassword(password, storedHash) {
  try {
    const parts = storedHash.split("$");

    if (parts.length !== 4 || parts[0] !== "pbkdf2") {
      return false;
    }

    const iterations = Number(parts[1]);

    if (
      !Number.isInteger(iterations) ||
      iterations < 100000 ||
      iterations > 1000000
    ) {
      return false;
    }

    const salt = base64UrlToBytes(parts[2]);
    const expected = base64UrlToBytes(parts[3]);

    const key = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(password),
      "PBKDF2",
      false,
      ["deriveBits"]
    );

    const derived = new Uint8Array(
      await crypto.subtle.deriveBits(
        {
          name: "PBKDF2",
          salt,
          iterations,
          hash: "SHA-256"
        },
        key,
        256
      )
    );

    if (derived.length !== expected.length) {
      return false;
    }

    let difference = 0;

    for (let i = 0; i < derived.length; i++) {
      difference |= derived[i] ^ expected[i];
    }

    return difference === 0;
  } catch {
    return false;
  }
}

// Хеширование токена сессии
async function hashSessionToken(token) {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(token)
  );

  return bytesToBase64Url(
    new Uint8Array(digest)
  );
}


// Создание сессии сотрудника
async function createEmployeeSession(env, userId) {
  const tokenBytes = crypto.getRandomValues(new Uint8Array(32));
  const token = toBase64Url(tokenBytes);
  const tokenHash = await hashSessionToken(token);
  const now = Date.now();
  const expiresAt = new Date(now + EMPLOYEE_SESSION_DURATION).toISOString();

  await env.DB.prepare(`
    INSERT INTO sessions (id, user_id, token_hash, expires_at)
    VALUES (?, ?, ?, ?)
  `).bind(crypto.randomUUID(), userId, tokenHash, expiresAt).run();

  return token;
}

// Проверка сессии сотрудника
async function verifyEmployeeSession(request, env) {
  const authorization = request.headers.get("Authorization") || "";
  const token = authorization.startsWith("Bearer ")
    ? authorization.slice(7).trim()
    : "";

  if (!token || token.length > 512) return null;

  const tokenHash = await hashSessionToken(token);
  const session = await env.DB.prepare(`
    SELECT
      s.id AS session_id,
      u.id,
      u.email,
      u.first_name,
      u.last_name,
      u.role,
      u.status
    FROM sessions s
    JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ?
      AND s.revoked_at IS NULL
      AND s.expires_at > ?
      AND u.status = 'active'
      AND u.role IN ('employee', 'admin')
    LIMIT 1
  `).bind(tokenHash, new Date().toISOString()).first();

  return session || null;
}

// Авторизация сотрудника по почте и паролю
async function loginEmployee(env, data) {
  const email = String(data.email || "").trim().toLowerCase();
  const password = typeof data.password === "string" ? data.password : "";

  if (!email || email.length > 254 || !password || password.length > 128) {
    return { success: false, status: 401, error: "Неверная почта или пароль" };
  }

  const user = await env.DB.prepare(`
    SELECT id, email, password_hash, first_name, last_name, role, status
    FROM users
    WHERE email = ?
    LIMIT 1
  `).bind(email).first();

  if (!user || !await verifyEmployeePassword(password, user.password_hash)) {
    return { success: false, status: 401, error: "Неверная почта или пароль" };
  }

  if (!["employee", "admin"].includes(user.role)) {
    return { success: false, status: 403, error: "Для этой учётной записи используется другой способ входа" };
  }

  if (user.status === "pending") {
    return { success: false, status: 403, error: "Ваша регистрация ещё не одобрена владельцем" };
  }

  if (user.status !== "active") {
    return { success: false, status: 403, error: "Доступ к аккаунту закрыт" };
  }

  const token = await createEmployeeSession(env, user.id);

  return {
    success: true,
    token,
    user: {
      id: user.id,
      email: user.email,
      firstName: user.first_name,
      lastName: user.last_name,
      role: user.role
    }
  };
}

// Регистрация сотрудника
async function registerEmployee(env, data) {
  const firstName = String(data.firstName || "").trim();
  const lastName = String(data.lastName || "").trim();
  const email = String(data.email || "").trim().toLowerCase();
  const password = data.password;
  const phone = String(data.phone || "").trim();

  if (
    firstName.length < 2 ||
    firstName.length > 60 ||
    lastName.length < 2 ||
    lastName.length > 60
  ) {
    return {
      success: false,
      status: 400,
      error: "Проверьте имя и фамилию"
    };
  }

  if (
    email.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
  ) {
    return {
      success: false,
      status: 400,
      error: "Некорректный email"
    };
  }

  if (
    typeof password !== "string" ||
    password.length < 12 ||
    password.length > 128
  ) {
    return {
      success: false,
      status: 400,
      error: "Пароль должен содержать от 12 до 128 символов"
    };
  }

  if (phone.length > 30) {
    return {
      success: false,
      status: 400,
      error: "Некорректный телефон"
    };
  }

  const userId = crypto.randomUUID();
  const passwordHash = await hashEmployeePassword(password);

  try {
    await env.DB.batch([
      env.DB.prepare(`
        INSERT INTO users (
          id,
          email,
          password_hash,
          first_name,
          last_name,
          role,
          status
        )
        VALUES (?, ?, ?, ?, ?, 'employee', 'pending')
      `).bind(
        userId,
        email,
        passwordHash,
        firstName,
        lastName
      ),

      env.DB.prepare(`
        INSERT INTO employee_profiles (
          user_id,
          phone
        )
        VALUES (?, ?)
      `).bind(
        userId,
        phone || null
      )
    ]);

    return {
      success: true,
      status: 201,
      message: "Регистрация отправлена на подтверждение"
    };

  } catch (error) {
    if (
      String(error.message || "").toLowerCase().includes("unique")
    ) {
      return {
        success: false,
        status: 409,
        error: "Этот email уже зарегистрирован"
      };
    }

    console.error("Employee registration error:", error);

    return {
      success: false,
      status: 500,
      error: "Не удалось зарегистрировать сотрудника"
    };
  }
}

// Объединение массивов байтов
function pushConcatBytes(...arrays) {
  const length = arrays.reduce((sum, item) => sum + item.length, 0);
  const result = new Uint8Array(length);
  let offset = 0;

  for (const item of arrays) {
    result.set(item, offset);
    offset += item.length;
  }

  return result;
}

// HKDF: получение ключевого материала

async function pushHKDF(input, salt, info, length) {
  const key = await crypto.subtle.importKey(
    "raw",
    input,
    "HKDF",
    false,
    ["deriveBits"]
  );

  return new Uint8Array(
    await crypto.subtle.deriveBits(
      {
        name: "HKDF",
        hash: "SHA-256",
        salt,
        info
      },
      key,
      length * 8
    )
  );
}


// Импорт приватного VAPID-ключа
async function importVapidPrivateKey(env) {
  const pem = String(env.VAPID_PRIVATE_KEY || "")
    .replace(/\\n/g, "\n");

  const base64 = pem
    .replace(/-----BEGIN PRIVATE KEY-----/g, "")
    .replace(/-----END PRIVATE KEY-----/g, "")
    .replace(/\s/g, "");

  if (!base64) {
    throw new Error("VAPID private key is missing or invalid");
  }

  let binary;

try {
  binary = atob(base64);
} catch (error) {
  console.error("VAPID_BASE64_ERROR:", error.message);
  throw new Error("VAPID private key has invalid Base64");
}

console.log("VAPID_KEY_DIAGNOSTICS:", {
  hasHeader: pem.includes("-----BEGIN PRIVATE KEY-----"),
  hasFooter: pem.includes("-----END PRIVATE KEY-----"),
  base64Length: base64.length,
  decodedLength: binary.length
});

  const keyBytes = Uint8Array.from(
    binary,
    char => char.charCodeAt(0)
  );

  return crypto.subtle.importKey(
    "pkcs8",
    keyBytes,
    {
      name: "ECDSA",
      namedCurve: "P-256"
    },
    false,
    ["sign"]
  );
}

// Создание VAPID JWT
async function createVapidToken(endpoint, env) {
  const url = new URL(endpoint);
  const audience = url.origin;

  const header = {
    typ: "JWT",
    alg: "ES256"
  };

  const payload = {
    aud: audience,
    exp: Math.floor(Date.now() / 1000) + 12 * 60 * 60,
    sub: "https://deniseroxin2017-web.github.io/nexora-website/"
  };

  const encodedHeader = toBase64Url(
    new TextEncoder().encode(JSON.stringify(header))
  );

  const encodedPayload = toBase64Url(
    new TextEncoder().encode(JSON.stringify(payload))
  );

  const unsignedToken = `${encodedHeader}.${encodedPayload}`;

  const privateKey = await importVapidPrivateKey(env);

  const signature = new Uint8Array(
    await crypto.subtle.sign(
      {
        name: "ECDSA",
        hash: "SHA-256"
      },
      privateKey,
      new TextEncoder().encode(unsignedToken)
    )
  );

  return `${unsignedToken}.${toBase64Url(signature)}`;
}




async function encryptPushPayload(subscription, payload) {
  const receiverPublicKey = fromBase64Url(subscription.p256dh);
  const authSecret = fromBase64Url(subscription.auth);

  if (receiverPublicKey.length !== 65 || authSecret.length !== 16) {
    throw new Error("Invalid push subscription keys");
  }

  const receiverKey = await crypto.subtle.importKey(
    "raw",
    receiverPublicKey,
    { name: "ECDH", namedCurve: "P-256" },
    false,
    []
  );

  
  const senderKeys = await crypto.subtle.generateKey(
  { name: "ECDH", namedCurve: "P-256" },
  true,
  ["deriveBits"]
);

if (!("publicKey" in senderKeys)) {
  throw new Error("Failed to generate ECDH key pair");
}
const exportedPublicKey = await crypto.subtle.exportKey(
  "raw",
  senderKeys.publicKey
);



if (!(exportedPublicKey instanceof ArrayBuffer)) {
  throw new Error("Invalid exported ECDH public key");
}

const senderPublicKey = new Uint8Array(exportedPublicKey);
const ecdhAlgorithm = {
  name: "ECDH",
  public: receiverKey
};

const sharedSecret = new Uint8Array(
  await crypto.subtle.deriveBits(
    ecdhAlgorithm,
    senderKeys.privateKey,
    256
  )
);
;

  const encoder = new TextEncoder();

  const authInfo = pushConcatBytes(
    encoder.encode("WebPush: info\0"),
    receiverPublicKey,
    senderPublicKey
  );

  const ikm = await pushHKDF(
    sharedSecret,
    authSecret,
    authInfo,
    32
  );

  const salt = crypto.getRandomValues(new Uint8Array(16));

  const contentKey = await pushHKDF(
    ikm,
    salt,
    encoder.encode("Content-Encoding: aes128gcm\0"),
    16
  );

  const nonce = await pushHKDF(
    ikm,
    salt,
    encoder.encode("Content-Encoding: nonce\0"),
    12
  );

  const aesKey = await crypto.subtle.importKey(
    "raw",
    contentKey,
    { name: "AES-GCM" },
    false,
    ["encrypt"]
  );

  const plaintext = pushConcatBytes(
    encoder.encode(JSON.stringify(payload)),
    new Uint8Array([2])
  );

  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: "AES-GCM", iv: nonce, tagLength: 128 },
      aesKey,
      plaintext
    )
  );

  const recordSize = new Uint8Array(4);
  new DataView(recordSize.buffer).setUint32(0, 4096);

  return pushConcatBytes(
    salt,
    recordSize,
    new Uint8Array([senderPublicKey.length]),
    senderPublicKey,
    ciphertext
    
  );
}

// Отправка одного Web Push
async function sendWebPush(subscription, payload, env) {
  const endpoint = new URL(subscription.endpoint);

  const allowedHosts = [
    "web.push.apple.com",
    "fcm.googleapis.com",
    "updates.push.services.mozilla.com"
  ];

  const allowedHost = allowedHosts.some(
    host =>
      endpoint.hostname === host ||
      endpoint.hostname.endsWith("." + host)
  );

  if (endpoint.protocol !== "https:" || !allowedHost) {
    throw new Error("Unsupported push service endpoint");
  }

  const jwt = await createVapidToken(
    subscription.endpoint,
    env
  );

  const encrypted = await encryptPushPayload(
    subscription,
    payload
  );

  const response = await fetch(subscription.endpoint, {
    method: "POST",
    headers: {
      "Authorization": `vapid t=${jwt}, k=${env.VAPID_PUBLIC_KEY}`,
      "Content-Type": "application/octet-stream",
      "Content-Encoding": "aes128gcm",
      "TTL": "86400",
      "Urgency": "normal"
    },
    body: encrypted
  });

  const responseText = await response.text();

  console.log("PUSH_SERVICE_RESPONSE:", {
    status: response.status,
    body: responseText.slice(0, 500)
  });

  return {
    success: response.status >= 200 && response.status < 300,
    status: response.status
  };
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    const path = new URL(request.url).pathname;

    if (origin && !ALLOWED_ORIGINS.includes(origin)) {
      return new Response("Forbidden", { status: 403 });
    }

    if (request.method === "OPTIONS") {
      if (!ALLOWED_ORIGINS.includes(origin)) {
        return new Response(null, { status: 403 });
      }

      return new Response(null, {
        status: 204,
        headers: {
          "Access-Control-Allow-Origin": origin,
          "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type, Authorization",
          "Access-Control-Max-Age": "86400",
          "Vary": "Origin"
        }
      });
    }

    if (!env.ADMIN_PASSWORD || !env.SESSION_SECRET) {
      return json(
        { error: "Server secrets are not configured" },
        500,
        origin
      );
    }
    // Вход владельца
if (path === "/api/login" && request.method === "POST") {
  try {
    const contentType = request.headers.get("Content-Type") || "";

    if (!contentType.includes("application/json")) {
      return json({ success: false, error: "Unsupported content type" }, 415, origin);
    }

    const body = await request.json();
    const password = typeof body.password === "string" ? body.password : "";

    if (!password || password.length > 1024) {
      return json({ success: false, error: "Неверный пароль" }, 401, origin);
    }

    const valid = await safeEqual(password, env.ADMIN_PASSWORD);

    if (!valid) {
      return json({ success: false, error: "Неверный пароль" }, 401, origin);
    }

    const token = await createToken(env.SESSION_SECRET);

    return json({ success: true, token }, 200, origin);
  } catch (error) {
    console.error("LOGIN_ERROR:", error);
    return json({ success: false, error: "Ошибка входа" }, 400, origin);
  }
}

// Проверка авторизации владельца
if (path === "/api/me" && request.method === "GET") {
  const authenticated = await isOwner(request, env);

  if (!authenticated) {
    return json({ authenticated: false }, 401, origin);
  }

  return json({ authenticated: true }, 200, origin);
}

// Вход сотрудника или администратора
if (path === "/api/employee/login" && request.method === "POST") {
  try {
    if (!env.DB) {
      return json({ success: false, error: "Database unavailable" }, 500, origin);
    }

    const contentType = request.headers.get("Content-Type") || "";
    if (!contentType.includes("application/json")) {
      return json({ success: false, error: "Ожидается JSON" }, 415, origin);
    }

    const body = await request.json();
    const result = await loginEmployee(env, body);

    return json(result, result.status || 200, origin);
  } catch (error) {
    console.error("EMPLOYEE_LOGIN_ERROR:", error);
    return json({ success: false, error: "Ошибка входа" }, 500, origin);
  }
}

// Проверка сессии сотрудника или администратора
if (path === "/api/employee/me" && request.method === "GET") {
  try {
    if (!env.DB) {
      return json({ authenticated: false }, 500, origin);
    }

    const user = await verifyEmployeeSession(request, env);

    if (!user) {
      return json({ authenticated: false }, 401, origin);
    }

    return json({
      authenticated: true,
      user: {
        id: user.id,
        email: user.email,
        firstName: user.first_name,
        lastName: user.last_name,
        role: user.role
      }
    }, 200, origin);
  } catch (error) {
    console.error("EMPLOYEE_SESSION_ERROR:", error);
    return json({ authenticated: false }, 500, origin);
  }
}

// Загрузка фотографии сотрудника в Google Drive
if (path === "/api/employee/avatar" && request.method === "POST") {
  try {
    const user = await verifyEmployeeSession(request, env);

    if (!user || user.role !== "employee") {
      return json({ success: false, error: "Недостаточно прав" }, 403, origin);
    }

    if (!(request.headers.get("Content-Type") || "").includes("application/json")) {
      return json({ success: false, error: "Ожидается JSON" }, 415, origin);
    }

    const body = await request.json();
    const mimeType = String(body.mimeType || "");
    const base64 = String(body.base64 || "");

    if (
      mimeType !== "image/jpeg" ||
      !base64 ||
      base64.length > 1400000 ||
      !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)
    ) {
      return json({ success: false, error: "Некорректное изображение" }, 400, origin);
    }

    const result = await callSheets(env, {
      action: "avatar_upload",
      employeeId: user.id,
      mimeType,
      base64
    });

    if (!result.fileId) {
      throw new Error("Google Drive did not return file ID");
    }

    await env.DB.prepare(`
      INSERT INTO employee_profiles (user_id, avatar_file_id)
      VALUES (?, ?)
      ON CONFLICT(user_id) DO UPDATE SET avatar_file_id = excluded.avatar_file_id
    `).bind(user.id, result.fileId).run();

    return json({ success: true }, 200, origin);
  } catch (error) {
    console.error("EMPLOYEE_AVATAR_UPLOAD_ERROR:", error);
    return json({ success: false, error: "Не удалось сохранить фотографию" }, 500, origin);
  }
}

// Получение фотографии сотрудника из Google Drive
if (path === "/api/employee/avatar" && request.method === "GET") {
  try {
    const user = await verifyEmployeeSession(request, env);

    if (!user || user.role !== "employee") {
      return json({ success: false, error: "Недостаточно прав" }, 403, origin);
    }

    const profile = await env.DB.prepare(`
      SELECT avatar_file_id
      FROM employee_profiles
      WHERE user_id = ?
    `).bind(user.id).first();

    if (!profile?.avatar_file_id) {
      return json({ success: true, hasAvatar: false }, 200, origin);
    }

    const result = await callSheets(env, {
      action: "avatar_get",
      employeeId: user.id,
      fileId: profile.avatar_file_id
    });

    return json({
      success: true,
      hasAvatar: true,
      mimeType: result.mimeType,
      base64: result.base64
    }, 200, origin);
  } catch (error) {
    console.error("EMPLOYEE_AVATAR_GET_ERROR:", error);
    return json({ success: false, error: "Не удалось загрузить фотографию" }, 500, origin);
  }
}

// Удаление фотографии сотрудника
if (path === "/api/employee/avatar/delete" && request.method === "POST") {
  try {
    const user = await verifyEmployeeSession(request, env);

    if (!user || user.role !== "employee") {
      return json({ success: false, error: "Недостаточно прав" }, 403, origin);
    }

    const profile = await env.DB.prepare(`
      SELECT avatar_file_id
      FROM employee_profiles
      WHERE user_id = ?
    `).bind(user.id).first();

    if (profile?.avatar_file_id) {
      await callSheets(env, {
        action: "avatar_delete",
        employeeId: user.id,
        fileId: profile.avatar_file_id
      });

      await env.DB.prepare(`
        UPDATE employee_profiles
        SET avatar_file_id = NULL
        WHERE user_id = ?
      `).bind(user.id).run();
    }

    return json({ success: true }, 200, origin);
  } catch (error) {
    console.error("EMPLOYEE_AVATAR_DELETE_ERROR:", error);
    return json({ success: false, error: "Не удалось удалить фотографию" }, 500, origin);
  }
}
// Публичный VAPID-ключ для подключения push-уведомлений
if (path === "/api/push/public-key" && request.method === "GET") {
  if (!env.VAPID_PUBLIC_KEY) {
    return json({
      success: false,
      error: "Push notifications are not configured"
    }, 500, origin);
  }

  return json({
    success: true,
    publicKey: env.VAPID_PUBLIC_KEY
  }, 200, origin);
}
    // Проверка API и подключения D1
if (path === "/api/health" && request.method === "GET") {
  try {
    if (!env.DB) {
      return json({
        status: "error",
        database: "not_bound"
      }, 500, origin);
    }

    const result = await env.DB
      .prepare("SELECT 1 AS connected")
      .first();

    if (result?.connected !== 1) {
      throw new Error("D1 connection test failed");
    }

    return json({
      status: "ok",
      service: "NEXORA API",
      database: "connected"
    }, 200, origin);

  } catch (error) {
    console.error("D1 connection error:", error);

    return json({
      status: "error",
      service: "NEXORA API",
      database: "unavailable"
    }, 500, origin);
  }
}

    
    // Регистрация нового сотрудника
    if (path === "/api/register" && request.method === "POST") {
      try {
        if (!env.DB) {
          return json({ error: "Database unavailable" }, 500, origin);
        }

        const contentType = request.headers.get("Content-Type") || "";

        if (!contentType.includes("application/json")) {
          return json({ error: "Ожидается JSON" }, 415, origin);
        }

        const body = await request.json();
        const result = await registerEmployee(env, body);
        if (result.success) {
  try {
    const ownerPush = await env.DB.prepare(`
      SELECT endpoint, p256dh, auth
      FROM owner_push_subscriptions
      WHERE owner_email = ?
    `).bind("deniseroxin2017@gmail.com").all();

    for (const subscription of ownerPush.results || []) {
      try {
        const pushResult = await sendWebPush(
          subscription,
          {
            title: "Новая регистрация",
            body: "Поступила новая заявка на регистрацию сотрудника.",
            url: "https://deniseroxin2017-web.github.io/nexora-website/admin/"
          },
          env
        );

        if (pushResult.status === 404 || pushResult.status === 410) {
          await env.DB.prepare(`
            DELETE FROM owner_push_subscriptions
            WHERE endpoint = ?
          `).bind(subscription.endpoint).run();
        }
      } catch (pushError) {
        console.error("Registration push failed:", pushError);
      }
    }
  } catch (pushError) {
    console.error("Owner push lookup failed:", pushError);
  }
}

        return json(
          result.success
            ? {
                success: true,
                message: result.message
              }
            : {
                success: false,
                error: result.error
              },
          result.status,
          origin
        );
      } catch (error) {
        console.error(
  "REGISTRATION_DEBUG:",
  JSON.stringify({
    name: error?.name,
    message: error?.message,
    text: String(error),
    stack: error?.stack
  })
);
        return json({
          success: false,
          error: "Ошибка регистрации"
        }, 400, origin);
      }
    }
   

// Сохранение push-подписки владельца
if (path === "/api/push/subscribe" && request.method === "POST") {
  if (!(await isOwner(request, env))) {
    return json({ success: false, error: "Unauthorized" }, 401, origin);
  }

  if (!env.DB) {
    return json({ success: false, error: "Database unavailable" }, 500, origin);
  }

  try {
    const body = await request.json();

    const endpoint = String(body.endpoint || "");
    const p256dh = String(body.keys?.p256dh || "");
    const auth = String(body.keys?.auth || "");

    if (
      endpoint.length > 3000 ||
      !endpoint.startsWith("https://") ||
      p256dh.length > 200 ||
      auth.length > 200 ||
      !p256dh ||
      !auth
    ) {
      return json({ success: false, error: "Некорректная подписка" }, 400, origin);
    }

    await env.DB.prepare(`
      INSERT INTO owner_push_subscriptions (
        id, owner_name, owner_email, endpoint, p256dh, auth
      )
      VALUES (?, 'Админ', ?, ?, ?, ?)
      ON CONFLICT(endpoint) DO UPDATE SET
        p256dh = excluded.p256dh,
        auth = excluded.auth,
        updated_at = CURRENT_TIMESTAMP
    `).bind(
      crypto.randomUUID(),
      "deniseroxin2017@gmail.com",
      endpoint,
      p256dh,
      auth
    ).run();

    return json({ success: true }, 200, origin);

  } catch (error) {
    console.error("PUSH_SUBSCRIBE_ERROR:", error);

    return json({
      success: false,
      error: "Не удалось сохранить подписку"
    }, 500, origin);
  }
}

// Удаление push-подписки владельца
if (path === "/api/push/unsubscribe" && request.method === "POST") {
  if (!(await isOwner(request, env))) {
    return json({ success: false, error: "Unauthorized" }, 401, origin);
  }

  if (!env.DB) {
    return json({ success: false, error: "Database unavailable" }, 500, origin);
  }

  try {
    const body = await request.json();
    const endpoint = String(body.endpoint || "");

    if (!endpoint || endpoint.length > 3000) {
      return json({ success: false, error: "Некорректный endpoint" }, 400, origin);
    }

    await env.DB.prepare(`
      DELETE FROM owner_push_subscriptions
      WHERE endpoint = ?
      AND owner_email = ?
    `).bind(
      endpoint,
      "deniseroxin2017@gmail.com"
    ).run();

    return json({ success: true }, 200, origin);

  } catch (error) {
    console.error("PUSH_UNSUBSCRIBE_ERROR:", error);

    return json({
      success: false,
      error: "Не удалось удалить подписку"
    }, 500, origin);
  }
}


// Уведомление владельца о новой заявке с сайта
if (path === "/api/push/new-lead" && request.method === "POST") {
  if (!env.PUSH_NOTIFY_SECRET) {
    return json({ success: false, error: "Push secret not configured" }, 500, origin);
  }

  if (!env.DB) {
    return json({ success: false, error: "Database unavailable" }, 500, origin);
  }

  try {
    const body = await request.json();
    const secret = typeof body.secret === "string" ? body.secret : "";

    if (!secret || !(await safeEqual(secret, env.PUSH_NOTIFY_SECRET))) {
      return json({ success: false, error: "Unauthorized" }, 401, origin);
    }

    const name = typeof body.name === "string" ? body.name.trim().slice(0, 100) : "";
    const platform = typeof body.platform === "string" ? body.platform.trim().slice(0, 50) : "";

    if (!name) {
      return json({ success: false, error: "Client name is required" }, 400, origin);
    }

    const result = await env.DB.prepare(`
      SELECT endpoint, p256dh, auth
      FROM owner_push_subscriptions
      WHERE owner_email = ?
    `).bind("deniseroxin2017@gmail.com").all();

    const subscriptions = result.results || [];

    if (subscriptions.length === 0) {
      return json({ success: false, error: "Нет сохранённых push-подписок" }, 404, origin);
    }

    const outcomes = [];

    for (const subscription of subscriptions) {
      try {
        const response = await sendWebPush(subscription, {
          title: "Новая заявка — NEXORA",
          body: name + (platform ? " · " + platform : "") + " оставил(а) заявку",
          url: "https://deniseroxin2017-web.github.io/nexora-website/admin/"
        }, env);

        outcomes.push({
          success: response.success,
          status: response.status
        });

        if (response.status === 404 || response.status === 410) {
          await env.DB.prepare(`
            DELETE FROM owner_push_subscriptions
            WHERE endpoint = ?
          `).bind(subscription.endpoint).run();
        }
      } catch (error) {
        console.error("NEW_LEAD_PUSH_SEND_ERROR:", error);
        outcomes.push({ success: false, error: "Ошибка отправки" });
      }
    }

    const sent = outcomes.filter(item => item.success).length;

    return json({
      success: sent > 0,
      sent,
      total: subscriptions.length,
      outcomes
    }, 200, origin);

  } catch (error) {
    console.error("NEW_LEAD_PUSH_ERROR:", error);
    return json({ success: false, error: "Ошибка уведомления о новой заявке" }, 500, origin);
  }
}

// Тестовая отправка push-уведомления владельцу
if (path === "/api/push/test" && request.method === "POST") {
  if (!(await isOwner(request, env))) {
    return json({
      success: false,
      error: "Unauthorized"
    }, 401, origin);
  }

  if (!env.DB) {
    return json({
      success: false,
      error: "Database unavailable"
    }, 500, origin);
  }

  try {
    const result = await env.DB.prepare(`
      SELECT endpoint, p256dh, auth
      FROM owner_push_subscriptions
      WHERE owner_email = ?
    `).bind("deniseroxin2017@gmail.com").all();

    const subscriptions = result.results || [];

    if (subscriptions.length === 0) {
      return json({
        success: false,
        error: "Нет сохранённых push-подписок"
      }, 404, origin);
    }

    const outcomes = [];

    for (const subscription of subscriptions) {
      try {
        const response = await sendWebPush(
          subscription,
          {
            title: "NEXORA CONTROL",
            body: "Тестовое уведомление. Push работает!",
            url: "https://deniseroxin2017-web.github.io/nexora-website/admin/"
          },
          env
        );

        outcomes.push({
          success: response.success,
          status: response.status
        });

        if (response.status === 404 || response.status === 410) {
          await env.DB.prepare(`
            DELETE FROM owner_push_subscriptions
            WHERE endpoint = ?
          `).bind(subscription.endpoint).run();
        }

      } catch (error) {
        console.error("PUSH_SEND_ERROR:", error);
        outcomes.push({
          success: false,
          error: "Ошибка отправки"
        });
      }
    }

    const sent = outcomes.filter(item => item.success).length;

    return json({
      success: sent > 0,
      sent,
      total: subscriptions.length,
      outcomes
    }, 200, origin);

  } catch (error) {
    console.error("PUSH_TEST_ERROR:", error);

    return json({
      success: false,
      error: "Ошибка тестовой отправки"
    }, 500, origin);
  }
}

// Получение сотрудников, ожидающих подтверждения
if (path === "/api/employees/pending" && request.method === "GET") {
  if (!(await isOwner(request, env))) {
    return json({ error: "Unauthorized" }, 401, origin);
  }

  if (!env.DB) {
    return json({ error: "Database unavailable" }, 500, origin);
  }

  try {
    const result = await env.DB.prepare(`
      SELECT
        u.id,
        u.first_name,
        u.last_name,
        u.email,
        u.created_at,
        p.phone
      FROM users u
      LEFT JOIN employee_profiles p ON p.user_id = u.id
      WHERE u.role = 'employee'
        AND u.status = 'pending'
      ORDER BY u.created_at ASC
    `).all();

    return json({
      success: true,
      employees: result.results || []
    }, 200, origin);

  } catch (error) {
    console.error("Pending employees error:", error);

    return json({
      error: "Не удалось получить сотрудников"
    }, 500, origin);
  }
}

// Получение списка активных сотрудников для назначения заявок
if (path === "/api/employees/active" && request.method === "GET") {
  const authenticated = await isOwner(request, env);

  if (!authenticated) {
    return json({ error: "Unauthorized" }, 401, origin);
  }

  try {
    const result = await env.DB.prepare(`
      SELECT id, first_name, last_name, email
      FROM users
      WHERE role = 'employee' AND status = 'active'
      ORDER BY first_name ASC
    `).all();

    return json({ employees: result.results || [] }, 200, origin);
  } catch (error) {
    return json({ error: "Не удалось загрузить сотрудников" }, 500, origin);
  }
}

// Подтверждение или отклонение регистрации
if (path === "/api/employees/status" && request.method === "POST") {
  if (!(await isOwner(request, env))) return json({error:"Unauthorized"},401,origin);
  try {
    const body = await request.json();
    const userId = String(body.userId || "").trim();
    const status = String(body.status || "");
    if (!userId || userId.length > 64 || !["active","rejected","blocked"].includes(status))
      return json({error:"Некорректные данные"},400,origin);
    const current = await env.DB.prepare("SELECT status FROM users WHERE id=? AND role='employee'").bind(userId).first();
    if (!current) return json({error:"Сотрудник не найден"},404,origin);
    const allowed = (current.status==="pending" && ["active","rejected"].includes(status)) ||
      (current.status==="active" && status==="blocked") ||
      ((current.status==="blocked" || current.status==="rejected") && status==="active");
    if (!allowed) return json({error:"Недопустимый переход статуса"},409,origin);
    const batch = [env.DB.prepare("UPDATE users SET status=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND role='employee'").bind(status,userId)];
    if (status==="blocked") batch.push(env.DB.prepare("UPDATE sessions SET revoked_at=CURRENT_TIMESTAMP WHERE user_id=? AND revoked_at IS NULL").bind(userId));
    await env.DB.batch(batch);
    return json({success:true,status,sessionsRevoked:status==="blocked"},200,origin);
  } catch(e) { console.error("Employee status:",e); return json({error:"Не удалось изменить статус"},500,origin); }
}

if (path === "/api/team" && request.method === "GET") {
  if (!(await isOwner(request,env))) return json({error:"Unauthorized"},401,origin);
  try {
    const r=await env.DB.prepare(`SELECT u.id,u.first_name,u.last_name,u.email,u.status,u.created_at,
      p.phone,p.position,p.hire_date FROM users u LEFT JOIN employee_profiles p ON p.user_id=u.id
      WHERE u.role='employee' ORDER BY CASE u.status WHEN 'pending' THEN 1 WHEN 'active' THEN 2 WHEN 'blocked' THEN 3 WHEN 'rejected' THEN 4 END,u.created_at DESC`).all();
    return json({success:true,employees:r.results||[]},200,origin);
  } catch(e) { console.error("Team:",e); return json({error:"Не удалось загрузить команду"},500,origin); }
}

// Получение заявок
    if (path === "/api/leads" && request.method === "GET") {
      if (!(await isOwner(request, env))) {
        return json({ error: "Unauthorized" }, 401, origin);
      }

      if (!env.APPS_SCRIPT_URL || !env.SHEETS_API_SECRET) {
        return json({ error: "Sheets API is not configured" }, 500, origin);
      }

      try {
        const result = await callSheets(env, {
          action: "list"
        });

        return json({
          success: true,
          leads: result.leads || []
        }, 200, origin);
      } catch (error) {
        console.error("Leads list error:", error.message);

        return json({
          error: "Не удалось получить заявки из Google Таблицы"
        }, 502, origin);
      }
    }

        // CRM: create / edit / physical delete in Google Sheets
    if (path === "/api/leads/create" && request.method === "POST") {
      if (!(await isOwner(request,env))) return json({error:"Unauthorized"},401,origin);
      try {
        const b=await request.json(), name=String(b.name||"").trim(), contact=String(b.contact||"").trim(),
          platform=String(b.platform||"").trim(), task=String(b.task||"").trim(), status=String(b.status||"Новая"),
          employeeId=String(b.employeeId||"").trim();
        if (!name||!contact||!task||name.length>100||contact.length>150||platform.length>50||task.length>3000||
          !ALLOWED_STATUSES.includes(status)||employeeId.length>64) return json({error:"Проверьте поля заявки"},400,origin);
        if (employeeId && !(await env.DB.prepare("SELECT id FROM users WHERE id=? AND role='employee' AND status='active'").bind(employeeId).first()))
          return json({error:"Ответственный не найден или не активен"},400,origin);
        const r=await callSheets(env,{action:"create",name,contact,platform,task,status,employeeId});
        return json({success:!!r.success},200,origin);
      } catch(e) { console.error("Lead create:",e); return json({error:"Не удалось создать заявку"},502,origin); }
    }
    if (path === "/api/leads/edit" && request.method === "POST") {
      if (!(await isOwner(request,env))) return json({error:"Unauthorized"},401,origin);
      try {
        const b=await request.json(), row=Number(b.row), name=String(b.name||"").trim(),
          contact=String(b.contact||"").trim(), platform=String(b.platform||"").trim(), task=String(b.task||"").trim();
        if (!Number.isInteger(row)||row<2||!name||!contact||!task||name.length>100||contact.length>150||platform.length>50||task.length>3000)
          return json({error:"Проверьте поля заявки"},400,origin);
        const r=await callSheets(env,{action:"edit",row:String(row),name,contact,platform,task});
        return json({success:!!r.success},200,origin);
      } catch(e) { console.error("Lead edit:",e); return json({error:"Не удалось изменить заявку"},502,origin); }
    }
    if (path === "/api/leads/delete" && request.method === "POST") {
      if (!(await isOwner(request,env))) return json({error:"Unauthorized"},401,origin);
      try {
        const b=await request.json(), row=Number(b.row);
        if (!Number.isInteger(row)||row<2) return json({error:"Некорректная строка"},400,origin);
        const r=await callSheets(env,{action:"delete",row:String(row)});
        return json({success:!!r.success},200,origin);
      } catch(e) { console.error("Lead delete:",e); return json({error:"Не удалось удалить заявку"},502,origin); }
    }

// Изменение статуса заявки
    if (path === "/api/leads/status" && request.method === "POST") {
      if (!(await isOwner(request, env))) {
        return json({ error: "Unauthorized" }, 401, origin);
      }

      if (!env.APPS_SCRIPT_URL || !env.SHEETS_API_SECRET) {
        return json({ error: "Sheets API is not configured" }, 500, origin);
      }

      try {
        const body = await request.json();
        const row = Number(body.row);
        const status = body.status;

        if (
          !Number.isInteger(row) ||
          row < 2 ||
          !ALLOWED_STATUSES.includes(status)
        ) {
          return json({ error: "Некорректные данные" }, 400, origin);
        }

        const result = await callSheets(env, {
          action: "update",
          row: String(row),
          status
        });

        return json({
          success: result.success
        }, 200, origin);
      } catch (error) {
        console.error("Lead update error:", error.message);

        return json({
          error: "Не удалось изменить статус заявки"
        }, 502, origin);
      }
    }

        // Назначение заявки активному сотруднику
    if (path === "/api/leads/assign" && request.method === "POST") {
      if (!(await isOwner(request, env))) {
        return json({ error: "Unauthorized" }, 401, origin);
      }

      try {
        const body = await request.json();
        const row = Number(body.row);
        const employeeId = String(body.employeeId || "").trim();

        if (!Number.isInteger(row) || row < 2 || !employeeId) {
          return json({ error: "Некорректные данные" }, 400, origin);
        }

        const employee = await env.DB.prepare(`
          SELECT id
          FROM users
          WHERE id = ? AND role = 'employee' AND status = 'active'
        `).bind(employeeId).first();

        if (!employee) {
          return json({ error: "Сотрудник не найден или не активен" }, 404, origin);
        }

        const result = await callSheets(env, {
          action: "assign",
          row: String(row),
          employeeId
        });

        if (!result || !result.success) {
          return json({ error: "Не удалось назначить заявку" }, 502, origin);
        }

        return json({ success: true }, 200, origin);
      } catch (error) {
        console.error("Lead assign error:", error.message);
        return json({ error: "Ошибка назначения заявки" }, 500, origin);
      }
    }

    const chatRoute = path.startsWith("/api/chat/");
    const chatOwner = chatRoute ? await isOwner(request,env) : false;
    const chatSession = chatRoute && !chatOwner ? await verifyEmployeeSession(request,env) : null;
    const chatActor = chatOwner ? {id:"owner",name:"Владелец"} :
      (chatSession && chatSession.role === "employee" ? {id:chatSession.id,name:`${chatSession.first_name} ${chatSession.last_name}`.trim()} : null);
    if (chatRoute && !chatActor) return json({error:"Unauthorized"},401,origin);
    if (chatRoute) {
      const touch = () => env.DB.prepare(`INSERT INTO chat_presence(user_id,user_name,last_seen_at)
        VALUES(?,?,CURRENT_TIMESTAMP) ON CONFLICT(user_id) DO UPDATE SET
        user_name=excluded.user_name,last_seen_at=CURRENT_TIMESTAMP`).bind(chatActor.id,chatActor.name).run();
      const valid = async id => {
        if (id==="team") return true;
        const m=/^dm:([^:]+):([^:]+)$/.exec(id);
        if (!m || ![m[1],m[2]].includes("owner")) return false;
        const employee=m[1]==="owner"?m[2]:m[1];
        if (!chatOwner && employee !== chatActor.id) return false;
        return !!(await env.DB.prepare("SELECT id FROM users WHERE id=? AND role='employee'").bind(employee).first());
      };
      try {
        await touch();
        if (path==="/api/chat/presence" && request.method==="GET") {
          const r=await env.DB.prepare(`SELECT user_id,user_name,last_seen_at,
            CASE WHEN last_seen_at>=datetime('now','-60 seconds') THEN 1 ELSE 0 END AS online
            FROM chat_presence ORDER BY user_name`).all();
          return json({success:true,presence:r.results||[]},200,origin);
        }
        if (path==="/api/chat/threads" && request.method==="GET") {
          const r=await env.DB.prepare("SELECT id,first_name,last_name,status FROM users WHERE role='employee' ORDER BY first_name,last_name").all();
          const threads=[{id:"team",title:"Общий чат команды",kind:"team"}];
          for (const e of r.results||[]) {
            if (!chatOwner && e.id !== chatActor.id) continue;
            const pair=["owner",e.id].sort();
            threads.push({id:`dm:${pair[0]}:${pair[1]}`,title:`${e.first_name} ${e.last_name}`,kind:"dm",status:e.status});
          }
          return json({success:true,threads},200,origin);
        }
        if (path==="/api/chat/messages" && request.method==="GET") {
          const u=new URL(request.url), thread=u.searchParams.get("thread")||"";
          const rawAfter=Number(u.searchParams.get("after")||0);
          const after=Number.isSafeInteger(rawAfter)&&rawAfter>0?rawAfter:0;
          if (!(await valid(thread))) return json({error:"Недопустимый диалог"},400,origin);

          let r;
          if (after>0) {
            r=await env.DB.prepare(`SELECT rowid AS seq,id,thread_id,sender_id,sender_name,body,created_at
              FROM chat_messages WHERE thread_id=? AND rowid>? ORDER BY rowid ASC LIMIT 100`).bind(thread,after).all();
          } else {
            r=await env.DB.prepare(`SELECT seq,id,thread_id,sender_id,sender_name,body,created_at FROM (
              SELECT rowid AS seq,id,thread_id,sender_id,sender_name,body,created_at
              FROM chat_messages WHERE thread_id=? ORDER BY rowid DESC LIMIT 100
            ) ORDER BY seq ASC`).bind(thread).all();
          }
          return json({success:true,messages:r.results||[]},200,origin);
        }

        if (path==="/api/chat/read" && request.method==="POST") {
          const b=await request.json(), thread=String(b.threadId||"");
          if (!(await valid(thread))) return json({error:"Недопустимый диалог"},400,origin);
          await env.DB.prepare(`INSERT INTO chat_reads(thread_id,user_id,last_read_at) VALUES(?,?,CURRENT_TIMESTAMP)
            ON CONFLICT(thread_id,user_id) DO UPDATE SET last_read_at=CURRENT_TIMESTAMP`).bind(thread,chatActor.id).run();
          return json({success:true},200,origin);
        }
        if (path==="/api/chat/send" && request.method==="POST") {
          const b=await request.json(), thread=String(b.threadId||""), message=typeof b.message==="string"?b.message.trim():"";
          if (!(await valid(thread))||!message||message.length>4000) return json({error:"Сообщение должно содержать 1–4000 символов"},400,origin);
          const id=crypto.randomUUID();
          await env.DB.prepare("INSERT INTO chat_messages(id,thread_id,sender_id,sender_name,body) VALUES(?,?,?,?,?)").bind(id,thread,chatActor.id,chatActor.name,message).run();
          const saved=await env.DB.prepare("SELECT id,thread_id,sender_id,sender_name,body,created_at FROM chat_messages WHERE id=?").bind(id).first();
          return json({success:true,message:saved},201,origin);
        }
      } catch(e) { console.error("Chat:",e); return json({error:"Ошибка внутреннего чата"},500,origin); }
    }

	return json({ error: "Not found" }, 404, origin);
  }
};
