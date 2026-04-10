import { Auth0Client } from '@auth0/auth0-spa-js'
import { logger } from './logger'

let auth0Client = null
let currentStrategy = null
const grantLog = []

// Intercept fetch to log /oauth/token grant types
const _originalFetch = window.fetch
window.fetch = async (...args) => {
    const [url, options] = args
    const urlStr = typeof url === 'string' ? url : url?.url || ''
    if (urlStr.includes('/oauth/token') && options?.body) {
        try {
            const body = typeof options.body === 'string' ? options.body : await options.body
            const params = new URLSearchParams(body)
            const grantType = params.get('grant_type')
            if (grantType) {
                grantLog.push(grantType)
                logger.info(`→ /oauth/token grant_type=${grantType}`)
            }
        } catch {}
    }
    return _originalFetch.apply(window, args)
}

export const getGrantLog = () => {
    const log = [...grantLog]
    grantLog.length = 0
    return log
}

const STRATEGIES = {
    'memory-silent': {
        label: 'Memory + Silent Auth (iframe)',
        cacheLocation: 'memory',
        useRefreshTokens: false,
        useRefreshTokensFallback: false,
        description: 'Tokens stored in memory only. On page reload, the SDK creates a hidden iframe to Auth0\'s /authorize?prompt=none endpoint. If the Auth0 session cookie is valid, new tokens are issued silently. Relies on third-party cookies — fails in Safari (ITP), Firefox (ETP), and Brave.'
    },
    'memory-refresh': {
        label: 'Memory + Refresh Tokens (Rotation)',
        cacheLocation: 'memory',
        useRefreshTokens: true,
        useRefreshTokensFallback: true,
        description: 'Tokens stored in memory, but refresh tokens are used instead of iframes. On page reload, the SDK falls back to iframe-based silent auth to bootstrap a new refresh token (since memory is empty). Best security posture when combined with refresh token rotation, but still subject to third-party cookie limitations for the initial recovery.'
    },
    'localstorage-refresh': {
        label: 'LocalStorage + Refresh Tokens',
        cacheLocation: 'localstorage',
        useRefreshTokens: true,
        useRefreshTokensFallback: true,
        description: 'Tokens and refresh token stored in localStorage. On page reload, the SDK uses the stored refresh token to obtain new access/ID tokens without any iframe or cookie dependency. Works in all browsers. Trade-off: tokens are accessible to XSS attacks via localStorage.'
    }
}

const getStrategyConfig = (strategy) => {
    const s = STRATEGIES[strategy]
    if (!s) throw new Error(`Unknown strategy: ${strategy}`)
    return {
        cacheLocation: s.cacheLocation,
        useRefreshTokens: s.useRefreshTokens,
        useRefreshTokensFallback: s.useRefreshTokensFallback
    }
}

export const configureClient = async (strategy = 'memory-silent') => {
    const response = await fetch('/auth0_config.json')
    if (!response.ok) throw new Error(`Failed to load Auth0 config: ${response.status}`)
    const config = await response.json()

    const strategyConfig = getStrategyConfig(strategy)
    currentStrategy = strategy

    logger.info(`Initializing Auth0 client with strategy: ${STRATEGIES[strategy].label}`)
    logger.info(`  cacheLocation: ${strategyConfig.cacheLocation}`)
    logger.info(`  useRefreshTokens: ${strategyConfig.useRefreshTokens}`)
    logger.info(`  useRefreshTokensFallback: ${strategyConfig.useRefreshTokensFallback}`)

    auth0Client = new Auth0Client({
        domain: config.domain,
        clientId: config.clientId,
        authorizationParams: {
            scope: 'openid email profile offline_access',
            redirect_uri: window.location.origin,
            audience: config.audience
        },
        ...strategyConfig
    })

    logger.success('Auth0 client initialized.')
    return auth0Client
}

export const login = async (targetUrl) => {
    if (!auth0Client) { logger.error('Auth0 client not initialized'); return }
    try {
        const options = { authorizationParams: { redirect_uri: window.location.origin } }
        if (targetUrl) options.appState = { targetUrl }
        logger.info('Redirecting to Auth0 login...')
        await auth0Client.loginWithRedirect(options)
    } catch (err) {
        logger.error('Login failed:', err.message)
    }
}

export const logout = async () => {
    if (!auth0Client) { logger.error('Auth0 client not initialized'); return }
    try {
        logger.info('Logging out...')
        await auth0Client.logout({ logoutParams: { returnTo: window.location.origin } })
    } catch (err) {
        logger.error('Logout failed:', err.message)
    }
}

export const handleRedirectCallback = async () => {
    if (!auth0Client) return
    try {
        logger.info('Parsing redirect callback...')
        await auth0Client.handleRedirectCallback()
        window.history.replaceState({}, document.title, '/')
        logger.success('Redirect callback handled successfully.')
    } catch (err) {
        logger.error('Error parsing redirect:', err.message)
    }
}

export const isAuthenticated = async () => {
    if (!auth0Client) return false
    return auth0Client.isAuthenticated()
}

export const getToken = async ({ forceRefresh = false } = {}) => {
    if (!auth0Client) throw new Error('Auth0 client not initialized')
    return auth0Client.getTokenSilently(forceRefresh ? { cacheMode: 'off' } : undefined)
}

export const getUser = async () => {
    if (!auth0Client) throw new Error('Auth0 client not initialized')
    return auth0Client.getUser()
}

export const getIdToken = async () => {
    if (!auth0Client) throw new Error('Auth0 client not initialized')
    const claims = await auth0Client.getIdTokenClaims()
    return claims?.__raw
}

export const decodeJwt = (token) => {
    try {
        const base64Url = token.split('.')[1]
        const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/')
        const jsonPayload = decodeURIComponent(
            atob(base64)
                .split('')
                .map(c => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
                .join('')
        )
        return JSON.parse(jsonPayload)
    } catch (err) {
        logger.error('Failed to decode JWT:', err.message)
        return null
    }
}


export const getRefreshToken = () => {
    for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i)
        if (key.startsWith('@@auth0spajs@@') && !key.includes('@@user@@')) {
            try {
                const entry = JSON.parse(localStorage.getItem(key))
                if (entry?.body?.refresh_token) return entry.body.refresh_token
            } catch { continue }
        }
    }
    return null
}

export const attemptSilentAuth = async () => {
    if (!auth0Client) return null

    const strategy = STRATEGIES[currentStrategy]
    logger.info('--- Session Recovery ---')
    logger.info(`Strategy: ${strategy.label}`)

    if (currentStrategy === 'memory-silent') {
        logger.info('Attempting silent auth via hidden iframe...')
        logger.info('The SDK will create a hidden <iframe> to /authorize?prompt=none')
        logger.info('This relies on the Auth0 session cookie being accessible.')
    } else if (currentStrategy === 'localstorage-refresh') {
        logger.info('Checking localStorage for cached tokens and refresh token...')
        logger.info('The SDK will use the stored refresh token to get new tokens.')
    } else if (currentStrategy === 'memory-refresh') {
        logger.info('Memory is empty after page reload.')
        logger.info('The SDK will first try iframe-based silent auth to bootstrap a refresh token.')
    }

    try {
        const token = await auth0Client.getTokenSilently()
        const user = await auth0Client.getUser()
        const idToken = (await auth0Client.getIdTokenClaims())?.__raw

        const grants = getGrantLog()
        if (grants.length > 0) {
            logger.info(`Grants used: ${grants.join(' → ')}`)
        }

        logger.success('Session recovered!')
        logger.success(`User: ${user?.email || user?.name || 'unknown'}`)
        logger.info(`Access token: ${token.substring(0, 20)}...`)

        return { user, accessToken: token, idToken }
    } catch (err) {
        logger.warn(`Session recovery failed: ${err.message}`)

        if (err.error === 'login_required') {
            logger.info('Auth0 session cookie is missing or expired. User must log in again.')
        } else if (err.error === 'consent_required') {
            logger.info('User consent required — cannot be obtained silently.')
        } else if (err.message?.includes('Timeout')) {
            logger.warn('iframe request timed out — likely blocked by the browser.')
            logger.info('Third-party cookies are not accessible (Safari ITP, Firefox ETP, Brave).')
        } else {
            logger.info(`Error: ${err.error || err.message}`)
        }

        if (currentStrategy === 'memory-silent' || currentStrategy === 'memory-refresh') {
            logger.warn('Silent auth via iframe is unreliable in modern browsers:')
            logger.warn('  Safari: Blocked (ITP) | Firefox: Blocked (ETP) | Brave: Blocked')
            logger.warn('  Chrome: Works (for now — 3rd party cookies being deprecated)')
        }

        return null
    }
}

export const getStrategies = () => STRATEGIES
