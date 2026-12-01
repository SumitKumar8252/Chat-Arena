# Phase 7.2 — Step 1.5: Render Runtime Proxy Verification Report

**Project:** Chat Arena
**Role:** Senior Backend Security Engineer
**Mode:** READ-ONLY / DIAGNOSTIC ONLY
**Scope:** P6-001 Authentication Rate-Limiting Prerequisite
**Date:** 2026-12-01

---

## Execution Status Summary

**Runtime checks on Render were NOT executed from this environment.**

Why runtime data could not be collected directly here:
1. **Read-only constraint:** Application source files cannot be modified to add temporary diagnostic instrumentation.
2. **No deployment/dashboard access:** This workspace has no Render Dashboard access, Render API key, Render CLI, or staging deployment log access (`find` for `*render*` returned none, and no Render plugin is configured).
3. **No diagnostic endpoint in current source:** [index.js](file:///Users/sumit/Projects/fullstack-chat-app/backend/src/index.js) and [auth.route.js](file:///Users/sumit/Projects/fullstack-chat-app/backend/src/routes/auth.route.js) contain no IP/header inspection endpoint, and no secret or runtime header values were fabricated.

---

## 1. Instance Count and Evidence Source

- **Status:** **NOT VERIFIED**
- **Evidence available in repo:** Only indirect code indicators exist — [socket.js](file:///Users/sumit/Projects/fullstack-chat-app/backend/src/lib/socket.js) stores `userSocketMap` in process memory (single-instance pattern), and [README.md](file:///Users/sumit/Projects/fullstack-chat-app/README.md#L13) links `https://chat-arena.onrender.com/`.
- **Required verification:** Open the Render Dashboard → select the Web Service → **Scaling** tab and record the actual running instance count (`1` vs `> 1`).
- **Decision rule:** If `> 1` instance is running, in-memory `express-rate-limit` counters are isolated per instance and a shared store (e.g., Redis) is required.

---

## 2. Observed Socket Address

- **Status:** **NOT OBSERVED** (pending execution of the temporary diagnostic procedure below on Render staging).
- **Expected field:** `req.socket.remoteAddress` (with `trust proxy` disabled).

---

## 3. Observed Forwarded Headers

- **Status:** **NOT OBSERVED** (pending execution on Render staging).
- **Expected headers to inspect (without logging cookies, `Authorization`, bodies, or secrets):**
  - `req.headers["x-forwarded-for"]`
  - `req.headers["cf-connecting-ip"]`
  - `req.headers["true-client-ip"]`
  - `req.ip` (current default with `trust proxy` unset)
  - `req.ips`

---

## 4. Normal Request Results

- **Status:** **NOT EXECUTED**

---

## 5. Spoofed-Header Test Results

- **Status:** **NOT EXECUTED**

---

## Temporary Diagnostic Procedure (For Staging / Controlled Render Run)

Run this **only** on a staging Render Web Service (or during a controlled maintenance window) with Render Logs open, then **revert immediately**.

### Step A — Temporary server-log-only instrumentation (do NOT expose publicly in HTTP responses)

In a temporary staging branch, add the following middleware in [index.js](file:///Users/sumit/Projects/fullstack-chat-app/backend/src/index.js) **only for a dedicated non-auth path gated by an ephemeral header**, logging solely to Render stdout/stderr (never returning headers/IPs in the HTTP body, and never logging `cookie`, `authorization`, `req.body`, or env vars):

```js
// TEMPORARY DIAGNOSTIC ONLY — REMOVE IMMEDIATELY AFTER RUNNING
app.get("/_diag-ip-check", (req, res) => {
  if (req.get("x-diag-token") !== process.env.DIAG_TOKEN || !process.env.DIAG_TOKEN) {
    return res.sendStatus(404);
  }
  console.log("[IP-DIAG]", JSON.stringify({
    socketRemoteAddress: req.socket.remoteAddress,
    xForwardedFor: req.get("x-forwarded-for") || null,
    cfConnectingIp: req.get("cf-connecting-ip") || null,
    trueClientIp: req.get("true-client-ip") || null,
    reqIp: req.ip,
    reqIps: req.ips,
  }));
  res.sendStatus(204);
});
```

> [!CAUTION]
> Guard with an ephemeral `DIAG_TOKEN` env var (fail closed with `404` when absent/mismatched), return `204 No Content` with no body so diagnostic data is never exposed publicly, and revert the commit + delete `DIAG_TOKEN` immediately after collecting the two log lines.

### Step B — Run the two test requests

Replace `<STAGING_URL>` and `<EPHEMERAL_TOKEN>`, and compare against your known public IP (`curl -s https://api.ipify.org`):

1. **Normal request:**
   ```shell
   curl -i -H "X-Diag-Token: <EPHEMERAL_TOKEN>" https://<STAGING_URL>/_diag-ip-check
   ```
2. **Spoofed `X-Forwarded-For` request:**
   ```shell
   curl -i -H "X-Diag-Token: <EPHEMERAL_TOKEN>" -H "X-Forwarded-For: 203.0.113.99" https://<STAGING_URL>/_diag-ip-check
   ```

### Step C — Interpretation Matrix

Let `<CLIENT_IP>` be your actual public IP from `api.ipify.org`:

| Normal `xForwardedFor` | Spoofed `xForwardedFor` | Meaning | Safe `trust proxy` |
|---|---|---|---|
| `"<CLIENT_IP>"` | `"203.0.113.99, <CLIENT_IP>"` | Platform appends 1 IP (`<CLIENT_IP>`) before Render LB socket | `app.set("trust proxy", 1)` |
| `"<CLIENT_IP>, <CF_IP>"` | `"203.0.113.99, <CLIENT_IP>, <CF_IP>"` | Cloudflare appends `<CLIENT_IP>`, Render LB appends `<CF_IP>` (2 hops) | `app.set("trust proxy", 2)` |
| `"<CLIENT_IP>"` | `"<CLIENT_IP>"` | Edge overwrites client-supplied `X-Forwarded-For` (1 hop after client) | `app.set("trust proxy", 1)` |
| `"<CLIENT_IP>, <CF_IP>"` | `"<CLIENT_IP>, <CF_IP>"` | Edge overwrites `X-Forwarded-For` and adds 1 internal hop | `app.set("trust proxy", 2)` |
| Spoofed `203.0.113.99` is indistinguishable or hop count varies across requests | Any ambiguity | `X-Forwarded-For` hop count is unreliable | Do NOT rely on numeric `trust proxy` blindly |

### Step D — Cleanup

Immediately revert the temporary route/branch, redeploy staging, and delete `DIAG_TOKEN` from Render environment variables.

---

## 6. Whether the Client IP Can Be Reliably Identified

- **Status:** **UNCONFIRMED WITHOUT RUNTIME LOGS**
- Statically, Render's documentation simultaneously notes Cloudflare + Render load balancers **and** shows `app.set("trust proxy", 1)`. Until the two-request test confirms whether `X-Forwarded-For` carries 1 hop or 2 hops before `req.socket.remoteAddress`, `trust proxy` cannot be safely hardcoded to `1` or `2`.

---

## 7. Recommended Safe Rate-Limit Key Strategy

Once the temporary Render diagnostic run completes:

1. **If Render Dashboard confirms 1 instance AND diagnostic proves constant hop count `N` (`1` or `2`):**
   - Set `app.set("trust proxy", N)` in [index.js](file:///Users/sumit/Projects/fullstack-chat-app/backend/src/index.js) before middleware/routes.
   - Install `express-rate-limit` and apply separate limiters (`20` req / `15` min, `standardHeaders: true`, `legacyHeaders: false`) to `POST /api/auth/login` and `POST /api/auth/signup` using the library's safe default IP key generator (never `trust proxy: true`).
2. **If Render Dashboard shows `> 1` instance:**
   - Do **not** rely on default in-memory `express-rate-limit` counters; require an approved shared store (e.g., Redis) first.
3. **If hop count is inconsistent or `X-Forwarded-For` is spoofable:**
   - Do not guess numeric `trust proxy`. Restrict origin traffic or verify trusted proxy IP ranges/headers before relying on IP-based throttling.

---

## 8. Remaining Uncertainties

- Live Render Web Service instance count (`1` vs `> 1`) from the Render Dashboard.
- Actual `req.socket.remoteAddress`, `X-Forwarded-For`, `CF-Connecting-IP`, and `True-Client-IP` values delivered to Express on `.onrender.com` (1 vs 2 hops, and append vs overwrite behavior).
- Whether local dev/staging and production behave identically if staging uses a different Render plan or proxy path.

**STOP — No application files modified, `express-rate-limit` not installed, `trust proxy` unchanged.**
