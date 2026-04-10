# Auth0 Session Flows Demo

A minimal test app that demonstrates three different Auth0 SPA session persistence strategies side by side. Log in, reload the page, and watch the Event Log to see exactly how the Auth0 SDK recovers (or fails to recover) your session.

> **This is not an official Auth0 example.** For production-ready samples and best practices, see [auth0-samples](https://github.com/auth0-samples).
>
> This app is a testing/learning tool only. It has not been audited for security and should not be used as a basis for production applications. 

## Strategies

| Strategy | Cache | Refresh Tokens | Fallback | Notes |
|----------|-------|---------------|----------|-------|
| Memory + Silent Auth (iframe) | `memory` | `false` | `false` | Relies on Auth0 session cookie via hidden iframe. |
| Memory + Refresh Tokens (Rotation) | `memory` | `true` | `true` | Refresh tokens in memory, iframe fallback to bootstrap after reload. Best security with rotation enabled. |
| LocalStorage + Refresh Tokens | `localstorage` | `true` | `true` | Tokens persisted in localStorage. Works in all browsers. Trade-off: vulnerable to XSS. |

## Setup

### 1. Clone and install

```bash
git clone https://github.com/your-org/auth0-session-flows.git
cd auth0-session-flows
npm install
```

### 2. Configure Auth0

Copy the example config:

```bash
cp auth0_config.example.json auth0_config.json
```

Edit `auth0_config.json` with your Auth0 tenant details:

```json
{
    "clientId": "your-spa-client-id",
    "domain": "yourtenant.us.auth0.com",
    "audience": "https://your-api-identifier"
}
```

### 3. Auth0 Dashboard — SPA Application

1. Go to **Applications > Applications > Create Application**
2. Choose **Single Page Application**
3. In the **Settings** tab, configure:
   - **Allowed Callback URLs**: `http://localhost:8080`
   - **Allowed Logout URLs**: `http://localhost:8080`
   - **Allowed Web Origins**: `http://localhost:8080`
4. Under **Advanced Settings > Grant Types**, ensure these are enabled:
   - Authorization Code
   - Refresh Token
5. Under **Advanced Settings > OAuth**, enable **Refresh Token Rotation** 
6. Copy the **Client ID** and **Domain** into `auth0_config.json`

### 4. Auth0 Dashboard — API

1. Go to **Applications > APIs > Create API**
2. Set a name (e.g. `Session Flows Test API`) and an identifier (e.g. `https://your-api-identifier`)
3. Copy the **Identifier** into `auth0_config.json` as the `audience` value
4. Under **Settings**, ensure the **Token Expiration** is short enough to test expiry behavior (e.g. 30 seconds)

### 5. Run

```bash
npm start
```

Open [http://localhost:8080](http://localhost:8080)

## How to test

1. **Select a strategy** from the sidebar
2. **Click Login** — you'll be redirected to Auth0
3. After login, the **Profile** panel shows your decoded ID token, access token, and refresh token
4. **Reload the page** — watch the Event Log to see how the session is recovered
5. **Wait for token expiry** — the countdown on each token card shows time remaining
6. **Click Test API** — calls `/api/test` with the current access token (validates JWT signature, audience, issuer, and expiry using `jose`)
7. **Click Test API (retry)** — tries the existing token first; on 401, forces a refresh via `getTokenSilently({ cacheMode: "off" })` and retries with the new token

### Things to try

- Switch between strategies and compare the Event Log output after reload
- Let the access token expire, then click **Test API** vs **Test API (retry)** to see the difference
- Revoke the refresh token in the Auth0 Dashboard, then reload to see the iframe fallback
- Test in Safari/Firefox to observe third-party cookie blocking with iframe-based strategies
- Open DevTools Network tab to see the actual `/oauth/token` requests and their `grant_type`

## Architecture

```
index.html          → Loads Tailwind (CDN) + bundled main.js
src/index.js        → App init, layout, auth state routing
src/auth0.js        → Auth0 SDK wrapper, strategies, fetch interceptor for grant logging
src/ui.js           → UI components (buttons, strategy picker, log panel, profile panel)
src/logger.js       → In-memory log bus powering the Event Log
server.js           → Express server: static files + /api/test (JWT validation via jose)
```
