import {
    login, logout, getToken, getUser, getIdToken,
    decodeJwt, getRefreshToken,
    getStrategies
} from './auth0'
import { logger } from './logger'

// ——————————————————————————————————————
// BUTTONS
// ——————————————————————————————————————

const btnClass = (color) => ['rounded', 'py-1.5', 'px-4', 'text-white', 'text-xs', 'cursor-pointer', `bg-${color}-600`, `hover:bg-${color}-500`]

export const LoginButton = () => {
    const btn = document.createElement('button')
    btn.textContent = 'Login'
    btn.classList.add(...btnClass('blue'))
    btn.addEventListener('click', () => login())
    return btn
}

export const LogoutButton = () => {
    const btn = document.createElement('button')
    btn.textContent = 'Logout'
    btn.classList.add(...btnClass('zinc'))
    btn.addEventListener('click', () => logout())
    return btn
}

let _currentToken = null
export const setCurrentToken = (token) => { _currentToken = token }

export const TestApiButton = () => {
    const btn = document.createElement('button')
    btn.textContent = 'Test API'
    btn.classList.add(...btnClass('green'))
    btn.addEventListener('click', async () => {
        try {
            logger.info('Testing API with access token...')
            const res = await fetch('/api/test', {
                headers: { Authorization: `Bearer ${_currentToken}` }
            })
            const data = await res.json()
            if (res.ok) {
                logger.success(`API response: ${res.status} OK — token valid`)
                logger.info(`sub: ${data.sub} | scope: ${data.scope} | exp: ${data.exp}`)
            } else {
                logger.error(`API response: ${res.status} — ${data.error}`)
            }
        } catch (err) {
            logger.error(`API call failed: ${err.message}`)
        }
    })
    return btn
}

const callApi = async (token) => {
    const res = await fetch('/api/test', { headers: { Authorization: `Bearer ${token}` } })
    return { res, data: await res.json() }
}

export const TestApiRetryButton = () => {
    const btn = document.createElement('button')
    btn.textContent = 'Test API (retry)'
    btn.classList.add(...btnClass('amber'))
    btn.addEventListener('click', async () => {
        try {
            // Step 1: try existing token
            logger.info('[1] Calling /api/test with existing token...')
            let { res, data } = await callApi(_currentToken)

            if (res.ok) {
                logger.success(`  → ${res.status} OK — existing token accepted`)
                logger.info(`  sub: ${data.sub} | exp: ${data.exp}`)
                return
            }

            // Step 2: token rejected, force refresh
            logger.warn(`  → ${res.status} — ${data.error}`)
            logger.info('[2] Forcing refresh via getTokenSilently({ cacheMode: "off" })...')
            const newToken = await getToken({ forceRefresh: true })
            const newClaims = decodeJwt(newToken)
            logger.info(`  → New token obtained (iat ${newClaims ? Math.floor(Date.now() / 1000) - newClaims.iat : '?'}s ago)`)

            // Step 3: retry with new token
            logger.info('[3] Retrying /api/test with new token...')
            ;({ res, data } = await callApi(newToken))

            if (res.ok) {
                logger.success(`  → ${res.status} OK — refreshed token accepted`)
                logger.info(`  sub: ${data.sub} | exp: ${data.exp}`)

                // Update in-memory token and profile
                _currentToken = newToken
                const [user, idToken] = await Promise.all([getUser(), getIdToken()])
                const panel = document.querySelector('#profile-panel')
                if (panel) {
                    loadProfileData(panel, { user, accessToken: newToken, idToken })
                }
            } else {
                logger.error(`  → ${res.status} — ${data.error}`)
                logger.error('Session is dead. Please log in again.')
            }
        } catch (err) {
            logger.error(`API call failed: ${err.message}`)
        }
    })
    return btn
}

// ——————————————————————————————————————
// STRATEGY PICKER
// ——————————————————————————————————————

export const StrategyPicker = (currentStrategy, onSwitch, { readOnly = false } = {}) => {
    const strategies = getStrategies()
    const container = document.createElement('div')
    container.classList.add('bg-white', 'rounded-lg', 'border', 'border-zinc-200', 'p-5')
    if (readOnly) container.classList.add('opacity-60')

    container.innerHTML = `
        <h2 class="text-sm font-bold text-zinc-800 mb-1">Strategy</h2>
        <p class="text-xs text-zinc-400 mb-4">${readOnly ? 'Logout to change strategy.' : 'Select how Auth0 keeps the session alive.'}</p>
        <div id="strategy-cards" class="flex flex-col gap-2"></div>
    `

    const cardsContainer = container.querySelector('#strategy-cards')

    Object.entries(strategies).forEach(([key, s]) => {
        const card = document.createElement('label')
        const isActive = key === currentStrategy
        card.classList.add(
            'block', 'border', 'rounded-lg', 'p-3', 'transition-colors',
            isActive ? 'border-blue-500' : 'border-zinc-200',
            isActive ? 'bg-blue-50' : 'bg-zinc-50',
        )
        if (!readOnly) card.classList.add('cursor-pointer', 'hover:border-blue-300')
        card.innerHTML = `
            <div class="flex items-start gap-2">
                <input type="radio" name="strategy" value="${key}" ${isActive ? 'checked' : ''} ${readOnly ? 'disabled' : ''} class="mt-0.5 accent-blue-600" />
                <div>
                    <div class="font-semibold text-xs text-zinc-800">${s.label}</div>
                    <div class="text-xs text-zinc-400 mt-1 leading-relaxed">${s.description}</div>
                    <pre class="mt-2 text-xs font-mono text-zinc-500 bg-zinc-100 rounded p-2 leading-relaxed">cacheLocation: "${s.cacheLocation}"
useRefreshTokens: ${s.useRefreshTokens}
useRefreshTokensFallback: ${s.useRefreshTokensFallback}</pre>
                </div>
            </div>
        `
        if (!readOnly) {
            card.querySelector('input').addEventListener('change', () => {
                if (key !== currentStrategy) onSwitch(key)
            })
        }
        cardsContainer.appendChild(card)
    })

    return container
}

// ——————————————————————————————————————
// LOG PANEL
// ——————————————————————————————————————

export const LogPanel = () => {
    const container = document.createElement('div')
    container.classList.add('bg-zinc-900', 'rounded-lg', 'border', 'border-zinc-700', 'overflow-hidden')
    container.innerHTML = `
        <div class="flex items-center justify-between px-4 py-2 border-b border-zinc-700">
            <h2 class="text-xs font-bold text-zinc-400">Event Log</h2>
            <button id="clear-log" class="text-xs text-zinc-500 hover:text-zinc-300 cursor-pointer">Clear</button>
        </div>
        <div id="log-entries" class="p-4 h-48 overflow-y-auto font-mono text-xs leading-relaxed"></div>
    `

    const logEl = container.querySelector('#log-entries')
    container.querySelector('#clear-log').addEventListener('click', () => {
        logger.clear()
        logEl.innerHTML = ''
    })

    const renderLogs = () => {
        logEl.innerHTML = ''
        logger.getLogs().forEach(entry => {
            const line = document.createElement('div')
            const time = entry.time.toLocaleTimeString('en-US', { hour12: false })
            const colors = {
                info: 'text-zinc-400',
                warn: 'text-amber-400',
                error: 'text-red-400',
                success: 'text-green-400'
            }
            line.className = colors[entry.level] || 'text-zinc-400'
            line.textContent = `[${time}] ${entry.message}`
            logEl.appendChild(line)
        })
        logEl.scrollTop = logEl.scrollHeight
    }

    logger.onLog(() => renderLogs())
    renderLogs()

    return container
}

// ——————————————————————————————————————
// PROFILE PANEL
// ——————————————————————————————————————

let expiryInterval = null

const card = (title, countdownId) => `
    <div class="bg-white rounded-lg border border-zinc-200 overflow-hidden">
        <div class="flex items-center justify-between bg-zinc-50 px-4 py-2 border-b border-zinc-200">
            <h3 class="text-xs font-bold text-zinc-600">${title}</h3>
            ${countdownId ? `<div id="${countdownId}" class="text-xs font-mono text-zinc-500">--</div>` : ''}
        </div>
`

export const ProfilePanel = (tokenData) => {
    const container = document.createElement('div')
    container.id = 'profile-panel'
    container.innerHTML = `
        <div class="text-zinc-900 text-sm">
            <div id="profile-loading" class="text-zinc-400">Loading profile...</div>
            <div id="profile-error" class="text-red-500 hidden"></div>
            <div id="profile-content" class="hidden flex flex-col gap-4">
                ${card('ID Token', 'id-token-countdown')}
                    <div class="p-4 flex flex-col gap-2">
                        <details open>
                            <summary class="text-xs text-zinc-400 cursor-pointer hover:text-zinc-600">Decoded</summary>
                            <pre id="id-token-decoded" class="mt-2 bg-zinc-50 p-3 rounded text-xs whitespace-pre-wrap"></pre>
                        </details>
                        <details>
                            <summary class="text-xs text-zinc-400 cursor-pointer hover:text-zinc-600">Raw JWT</summary>
                            <pre id="raw-id-token" class="mt-2 bg-zinc-50 p-3 rounded text-xs break-all whitespace-pre-wrap"></pre>
                        </details>
                    </div>
                </div>
                ${card('Access Token', 'access-token-countdown')}
                    <div class="p-4 flex flex-col gap-2">
                        <details open>
                            <summary class="text-xs text-zinc-400 cursor-pointer hover:text-zinc-600">Decoded</summary>
                            <pre id="access-token-decoded" class="mt-2 bg-zinc-50 p-3 rounded text-xs whitespace-pre-wrap"></pre>
                        </details>
                        <details>
                            <summary class="text-xs text-zinc-400 cursor-pointer hover:text-zinc-600">Raw JWT</summary>
                            <pre id="raw-access-token" class="mt-2 bg-zinc-50 p-3 rounded text-xs break-all whitespace-pre-wrap"></pre>
                        </details>
                    </div>
                </div>
                ${card('Refresh Token')}
                    <div class="p-4">
                        <details open>
                            <summary class="text-xs text-zinc-400 cursor-pointer hover:text-zinc-600">Raw (opaque)</summary>
                            <pre id="raw-refresh-token" class="mt-2 bg-zinc-50 p-3 rounded text-xs break-all whitespace-pre-wrap text-zinc-500">Not available (check strategy or localStorage)</pre>
                        </details>
                    </div>
                </div>
            </div>
        </div>
    `

    loadProfileData(container, tokenData)
    return container
}

const startCountdown = (idTokenExp, accessTokenExp) => {
    if (expiryInterval) clearInterval(expiryInterval)

    const update = () => {
        const now = Math.floor(Date.now() / 1000)
        const pairs = [
            { remaining: idTokenExp - now, el: document.querySelector('#id-token-countdown') },
            { remaining: accessTokenExp - now, el: document.querySelector('#access-token-countdown') }
        ]
        pairs.forEach(({ remaining, el }) => {
            if (!el) return
            if (remaining <= 0) {
                el.textContent = 'EXPIRED'
                el.className = 'text-xs font-mono text-red-500'
            } else {
                const m = Math.floor(remaining / 60)
                const s = remaining % 60
                el.textContent = `expires in ${m}m ${s.toString().padStart(2, '0')}s`
                el.className = remaining <= 30
                    ? 'text-xs font-mono text-amber-500'
                    : 'text-xs font-mono text-zinc-500'
            }
        })
        if (pairs.every(p => p.remaining <= 0)) clearInterval(expiryInterval)
    }

    update()
    expiryInterval = setInterval(update, 1000)
}

const loadProfileData = (container, tokenData) => {
    const loading = container.querySelector('#profile-loading')
    const error = container.querySelector('#profile-error')
    const content = container.querySelector('#profile-content')

    try {
        const { user, accessToken, idToken: rawIdToken } = tokenData

        if (!user || !accessToken) throw new Error('Not authenticated')

        const accessTokenClaims = decodeJwt(accessToken)
        const idTokenClaims = rawIdToken ? decodeJwt(rawIdToken) : null

        container.querySelector('#id-token-decoded').textContent = JSON.stringify(idTokenClaims || user, null, 2)
        if (accessTokenClaims) {
            container.querySelector('#access-token-decoded').textContent = JSON.stringify(accessTokenClaims, null, 2)
        }

        // Raw tokens
        container.querySelector('#raw-id-token').textContent = rawIdToken || 'Not available'
        container.querySelector('#raw-access-token').textContent = accessToken

        // Refresh token
        const refreshToken = getRefreshToken()
        if (refreshToken) {
            const rtEl = container.querySelector('#raw-refresh-token')
            rtEl.textContent = refreshToken
            rtEl.classList.remove('text-zinc-500')
        }

        // Countdown
        const idTokenExp = idTokenClaims?.exp
        const accessTokenExp = accessTokenClaims?.exp
        if (idTokenExp && accessTokenExp) {
            startCountdown(idTokenExp, accessTokenExp)
        }

        loading.classList.add('hidden')
        content.classList.remove('hidden')
    } catch (err) {
        loading.classList.add('hidden')
        error.textContent = `Failed to load profile: ${err.message}. Please log in.`
        error.classList.remove('hidden')
    }
}
