// חיבור Google Drive: OAuth ואסימוני גישה.
import { backgroundActors } from "./background.js";
import { readMediaRecordForProbe, safeImageId, validateObjectKey } from "./media.js";
import {
  requireUser
} from "./auth.js";
import {
  DEFAULT_DRIVE_SITE_URL,
  DRIVE_ACCESS_TOKEN_SAFETY_MS,
  DRIVE_STATE_TTL_MS,
  GOOGLE_DRIVE_SCOPE,
  GOOGLE_OAUTH_AUTHORIZE_URL,
  GOOGLE_OAUTH_TOKEN_URL
} from "./config.js";
import {
  safeUid
} from "./uploads.js";
import {
  apiError,
  json
} from "./util.js";

function requireDriveOAuthConfig(env) {
  const clientId = String(env.GOOGLE_DRIVE_CLIENT_ID || "").trim();
  const clientSecret = String(env.GOOGLE_DRIVE_CLIENT_SECRET || "").trim();
  if (!clientId || !clientSecret) {
    throw apiError("חיבור Google Drive הקבוע עדיין לא הוגדר ב-Worker.", 503, "drive_oauth_not_configured");
  }
  return { clientId, clientSecret };
}

function driveRedirectUri(request, env) {
  return String(env.GOOGLE_DRIVE_REDIRECT_URI || `${new URL(request.url).origin}/drive/oauth/callback`).trim();
}

function driveSiteUrl(env, status = "connected", upload = false) {
  const siteUrl = new URL(String(env.GOOGLE_DRIVE_SITE_URL || DEFAULT_DRIVE_SITE_URL).trim());
  siteUrl.searchParams.set(upload ? "driveUpload" : "drive", status);
  return siteUrl.toString();
}

function randomUrlSafeToken(byteLength = 32) {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function driveCredentialKey(uid) {
  const safeUid = String(uid || "").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 160);
  if (!safeUid) throw apiError("מזהה המשתמש אינו תקין.", 400, "invalid_user_id");
  return `private/drive-oauth/credentials/${safeUid}.json`;
}

function driveStateKey(state) {
  const safeState = String(state || "").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 160);
  if (!safeState) throw apiError("מצב OAuth אינו תקין.", 400, "invalid_oauth_state");
  return `private/drive-oauth/states/${safeState}.json`;
}

async function readPrivateJson(env, key) {
  const object = await env.GALLERY_BUCKET.get(key);
  if (!object) return null;
  try {
    return JSON.parse(await object.text());
  } catch (error) {
    console.error("Invalid private JSON object", key, error);
    return null;
  }
}

async function writePrivateJson(env, key, value) {
  await env.GALLERY_BUCKET.put(key, JSON.stringify(value), {
    httpMetadata: { contentType: "application/json; charset=utf-8" }
  });
}

async function exchangeGoogleToken(body, env) {
  const response = await fetch(GOOGLE_OAUTH_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(body)
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || !payload.access_token) {
    console.error("Google OAuth token exchange failed", payload?.error || response.status);
    const code = payload?.error === "invalid_grant" ? "drive_authorization_expired" : "drive_token_exchange_failed";
    throw apiError(
      payload?.error === "invalid_grant"
        ? "הרשאת Google Drive בוטלה או פגה. יש לחבר את Drive פעם נוספת."
        : "Google לא השלימה את חיבור Drive.",
      payload?.error === "invalid_grant" ? 401 : 502,
      code
    );
  }
  return payload;
}

const UPLOAD_SCOPE = "https://www.googleapis.com/auth/drive.file";
function uploadCredentialKey(uid) { return driveCredentialKey(uid).replace("/credentials/", "/upload-credentials/"); }

async function startDriveOAuth(request, env, upload = false) {
  const user = await requireUser(request, env, upload ? ["viewer", "uploader", "admin", "super_admin"] : ["admin", "super_admin"]);
  if (upload && backgroundActors.has(request)) throw apiError("פעולה זו מיועדת למשתמשים.", 403, "drive_scope_denied");
  const { clientId } = requireDriveOAuthConfig(env);
  const state = randomUrlSafeToken();
  await writePrivateJson(env, driveStateKey(state), {
    uid: user.uid,
    email: user.email,
    ...(upload ? { upload: true } : {}),
    createdAt: Date.now(),
    expiresAt: Date.now() + DRIVE_STATE_TTL_MS
  });

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: driveRedirectUri(request, env),
    response_type: "code",
    scope: upload ? UPLOAD_SCOPE : GOOGLE_DRIVE_SCOPE,
    state,
    access_type: "offline",
    include_granted_scopes: upload ? "false" : "true",
    prompt: "consent",
    login_hint: user.email
  });
  return json(request, {
    success: true,
    authorizationUrl: `${GOOGLE_OAUTH_AUTHORIZE_URL}?${params.toString()}`,
    redirectUri: driveRedirectUri(request, env)
  });
}

async function finishDriveOAuth(request, env, url) {
  const state = url.searchParams.get("state") || "";
  const key = driveStateKey(state);
  const savedState = await readPrivateJson(env, key);
  await env.GALLERY_BUCKET.delete(key);

  if (!savedState || Number(savedState.expiresAt) < Date.now()) {
    return Response.redirect(driveSiteUrl(env, "state_error"), 302);
  }
  const upload = savedState.upload === true;
  if (url.searchParams.get("error")) {
    return Response.redirect(driveSiteUrl(env, "cancelled", upload), 302);
  }

  const code = url.searchParams.get("code");
  if (!code) return Response.redirect(driveSiteUrl(env, "failed", upload), 302);
  try {
    const { clientId, clientSecret } = requireDriveOAuthConfig(env);
    const token = await exchangeGoogleToken({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: driveRedirectUri(request, env),
      grant_type: "authorization_code"
    }, env);
    const credentialKey = upload ? uploadCredentialKey(savedState.uid) : driveCredentialKey(savedState.uid);
    const existing = await readPrivateJson(env, credentialKey);
    const refreshToken = token.refresh_token || (!upload ? existing?.refreshToken : null);
    if (upload && !String(token.scope || "").split(/\s+/).includes(UPLOAD_SCOPE)) throw apiError("לא ניתנה הרשאת העלאה לדרייב.", 403, "drive_upload_scope_missing");
    if (!refreshToken) throw apiError("Google לא החזירה הרשאה קבועה. נסה לחבר את Drive שוב.", 502, "missing_refresh_token");

    await writePrivateJson(env, credentialKey, {
      refreshToken,
      accessToken: token.access_token,
      expiresAt: Date.now() + Number(token.expires_in || 3600) * 1000,
      email: savedState.email,
      scope: token.scope || (upload ? UPLOAD_SCOPE : GOOGLE_DRIVE_SCOPE),
      updatedAt: Date.now()
    });
    return Response.redirect(driveSiteUrl(env, "connected", upload), 302);
  } catch (error) {
    console.error("Drive OAuth callback failed", error);
    return Response.redirect(driveSiteUrl(env, "failed", upload), 302);
  }
}

async function getDriveAccessToken(request, env) {
  const user = await requireUser(request, env, ["admin", "super_admin"]);
  const key = driveCredentialKey(user.uid);
  const credential = await readPrivateJson(env, key);
  if (!credential?.refreshToken) {
    return json(request, { success: true, connected: false });
  }

  if (credential.accessToken && Number(credential.expiresAt) > Date.now() + DRIVE_ACCESS_TOKEN_SAFETY_MS) {
    return json(request, {
      success: true,
      connected: true,
      accessToken: credential.accessToken,
      expiresAt: credential.expiresAt,
      email: credential.email || user.email
    });
  }

  const { clientId, clientSecret } = requireDriveOAuthConfig(env);
  try {
    const token = await exchangeGoogleToken({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: credential.refreshToken,
      grant_type: "refresh_token"
    }, env);
    const updatedCredential = {
      ...credential,
      accessToken: token.access_token,
      expiresAt: Date.now() + Number(token.expires_in || 3600) * 1000,
      scope: token.scope || credential.scope || GOOGLE_DRIVE_SCOPE,
      updatedAt: Date.now()
    };
    await writePrivateJson(env, key, updatedCredential);
    return json(request, {
      success: true,
      connected: true,
      accessToken: updatedCredential.accessToken,
      expiresAt: updatedCredential.expiresAt,
      email: updatedCredential.email || user.email
    });
  } catch (error) {
    if (error?.code === "drive_authorization_expired") await env.GALLERY_BUCKET.delete(key);
    throw error;
  }
}

async function disconnectDrive(request, env) {
  const user = await requireUser(request, env, ["admin", "super_admin"]);
  await env.GALLERY_BUCKET.delete(driveCredentialKey(user.uid));
  return json(request, { success: true, connected: false });
}

export {
  requireDriveOAuthConfig,
  driveRedirectUri,
  driveSiteUrl,
  randomUrlSafeToken,
  driveCredentialKey,
  driveStateKey,
  readPrivateJson,
  writePrivateJson,
  exchangeGoogleToken,
  startDriveOAuth,
  finishDriveOAuth,
  getDriveAccessToken,
  disconnectDrive
};

async function persistentUploadToken(request, env) {
  const actor = await requireUser(request, env, ["viewer", "uploader", "admin", "super_admin"]);
  if (backgroundActors.has(request)) throw apiError("פעולה זו מיועדת למשתמשים.", 403, "drive_scope_denied");
  const key = uploadCredentialKey(actor.uid);
  const credential = await readPrivateJson(env, key);
  if (!credential?.refreshToken || !String(credential.scope || "").split(/\s+/).includes(UPLOAD_SCOPE)) {
    throw apiError("יש לחבר את Google Drive פעם אחת.", 401, "drive_upload_connect_required");
  }
  if (credential.accessToken && Number(credential.expiresAt) > Date.now() + DRIVE_ACCESS_TOKEN_SAFETY_MS) return { accessToken: credential.accessToken, uid: actor.uid };
  const { clientId, clientSecret } = requireDriveOAuthConfig(env);
  try {
    const token = await exchangeGoogleToken({ client_id: clientId, client_secret: clientSecret, refresh_token: credential.refreshToken, grant_type: "refresh_token" }, env);
    const updated = { ...credential, accessToken: token.access_token, refreshToken: token.refresh_token || credential.refreshToken, expiresAt: Date.now() + Number(token.expires_in || 3600) * 1000, scope: token.scope || credential.scope };
    if (!String(updated.scope).split(/\s+/).includes(UPLOAD_SCOPE)) throw apiError("הרשאת העלאה חסרה.", 401, "drive_upload_connect_required");
    await writePrivateJson(env, key, updated);
    return { accessToken: updated.accessToken, uid: actor.uid };
  } catch (error) {
    if (error?.code === "drive_authorization_expired") {
      await env.GALLERY_BUCKET.delete(key);
      throw apiError("הרשאת Drive פגה. יש לחבר מחדש.", 401, "drive_upload_connect_required");
    }
    throw error;
  }
}
export async function disconnectUploadDrive(request, env) {
  const actor = await requireUser(request, env, ["viewer", "uploader", "admin", "super_admin"]);
  if (backgroundActors.has(request)) throw apiError("פעולה זו מיועדת למשתמשים.", 403, "drive_scope_denied");
  await env.GALLERY_BUCKET.delete(uploadCredentialKey(actor.uid));
  return json(request, { success: true, connected: false });
}

// Each completed upload has its own private receipt, so simultaneous uploads
// cannot overwrite each other. Newest receipts sort first.
function driveReceiptPrefix(uid) {
  return driveCredentialKey(uid).replace("/credentials/", "/upload-receipts/").replace(/\.json$/, "/");
}
export async function saveDriveUploadReceipt(env, uid, file) {
  const id = String(file.id || "");
  if (!/^[a-zA-Z0-9_-]{1,200}$/.test(id)) throw apiError("Invalid Drive file ID", 502, "drive_receipt_invalid");
  const createdAt = Date.now();
  const receipt = { id, name: String(file.name || "קובץ").slice(0, 240), size: Number(file.size), createdAt, url: "https://drive.google.com/open?id=" + encodeURIComponent(id) };
  const order = String(9999999999999 - createdAt).padStart(13, "0");
  await writePrivateJson(env, driveReceiptPrefix(uid) + order + "-" + id + ".json", receipt);
  return receipt;
}
export async function listDriveUploadReceipts(request, env, url) {
  const actor = await requireUser(request, env, ["viewer", "uploader", "admin", "super_admin"]);
  if (backgroundActors.has(request)) throw apiError("פעולה זו מיועדת למשתמשים.", 403, "drive_scope_denied");
  const cursor = url.searchParams.get("cursor") || "";
  const result = await env.GALLERY_BUCKET.list({ prefix: driveReceiptPrefix(actor.uid), limit: 30, ...(cursor && cursor.length < 4096 ? { cursor } : {}) });
  const receipts = (await Promise.all((result.objects || []).map(object => readPrivateJson(env, object.key)))).filter(Boolean);
  const response = json(request, { success: true, receipts, cursor: result.truncated ? result.cursor : null });
  response.headers.set("Cache-Control", "no-store");
  return response;
}

/** Transfer exact R2 bytes using a Google resumable upload, bounded memory. */
export async function uploadOriginalToDrive(request, env, key, name) {
  const { accessToken, uid } = await persistentUploadToken(request, env);
  const head = await env.GALLERY_BUCKET.head(key);
  if (!head || !head.size) throw apiError("Original file missing", 404, "original_missing");
  const type = head.httpMetadata?.contentType || "application/octet-stream";
  const filename = String(name || head.customMetadata?.originalName || key.split("/").pop()).replace(/[\\/\r\n]/g, "-").slice(0, 240);
  const init = await fetch("https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,name,size", {
    method: "POST", redirect: "manual",
    headers: { Authorization: "Bearer " + accessToken, "Content-Type": "application/json", "X-Upload-Content-Type": type, "X-Upload-Content-Length": String(head.size) },
    body: JSON.stringify({ name: filename, mimeType: type })
  });
  if (!init.ok) throw apiError("Drive authorization or upload initialization failed", 502, "drive_init_failed");
  const location = init.headers.get("Location");
  if (!location || new URL(location).origin !== "https://www.googleapis.com") throw apiError("Invalid Drive upload session", 502, "drive_session_invalid");
  const chunkSize = 8 * 1024 * 1024;
  for (let offset = 0; offset < head.size;) {
    const length = Math.min(chunkSize, head.size - offset);
    const object = await env.GALLERY_BUCKET.get(key, { range: { offset, length }, onlyIf: { etagMatches: head.etag } });
    if (!object?.body) throw apiError("Original file changed during upload", 409, "original_changed");
    const bytes = await object.arrayBuffer();
    if (bytes.byteLength !== length) throw apiError("Incomplete original file", 502, "original_incomplete");
    const response = await fetch(location, { method: "PUT", redirect: "manual", headers: {
      "Content-Type": type, "Content-Range": `bytes ${offset}-${offset + length - 1}/${head.size}`
    }, body: bytes });
    if (response.status === 308) {
      const acknowledged = /^bytes=0-(\d+)$/.exec(response.headers.get("Range") || "");
      if (!acknowledged || Number(acknowledged[1]) !== offset + length - 1 || offset + length >= head.size) throw apiError("Drive did not acknowledge the complete chunk", 502, "drive_chunk_failed");
      offset += length;
      continue;
    }
    if (!response.ok || offset + length !== head.size) throw apiError("Drive transfer failed", 502, "drive_upload_failed");
    const file = await response.json();
    if (!file.id || Number(file.size) !== head.size) throw apiError("Drive did not confirm original file size", 502, "drive_size_mismatch");
    let receipt = null;
    try { receipt = await saveDriveUploadReceipt(env, uid, { id: file.id, name: file.name || filename, size: head.size }); }
    catch (error) { console.error("Drive upload receipt could not be saved", error?.code || "storage_error"); }
    return json(request, { success: true, id: file.id, name: file.name || filename, size: head.size, receipt, notificationSaved: Boolean(receipt) });
  }
  throw apiError("Drive transfer incomplete", 502, "drive_upload_incomplete");
}
export async function uploadGalleryOriginalToDrive(request, env, id) {
  const actor = await requireUser(request, env, ["viewer", "uploader", "admin", "super_admin"]);
  const record = await readMediaRecordForProbe(env, safeImageId(id));
  const key = String(record?.r2Key || "");
  if (!/^(approved|pending)\//.test(key)) throw apiError("Original file not found in gallery storage", 404, "original_missing");
  validateObjectKey(key);
  if (key.startsWith("pending/") && key.split("/")[1] !== actor.uid && !["admin", "super_admin"].includes(actor.role)) throw apiError("Permission denied", 403, "permission_denied");
  const head = await env.GALLERY_BUCKET.head(key);
  if (!head || head.customMetadata?.context === "chat") throw apiError("Original file unavailable", 404, "original_missing");
  return uploadOriginalToDrive(request, env, key, head.customMetadata?.originalName || head.customMetadata?.originalname || record.originalName || key.split("/").pop());
}
