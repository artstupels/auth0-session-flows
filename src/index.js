import {
    configureClient, handleRedirectCallback,
    isAuthenticated, getToken, getUser, getIdToken,
    attemptSilentAuth, getGrantLog
} from './auth0'
import { logger } from './logger'
import { StrategyPicker, LogPanel, ProfilePanel, LoginButton, LogoutButton, TestApiButton, TestApiRetryButton, setCurrentToken } from './ui'

// ——————————————————————————————————————
// STRATEGY PERSISTENCE
// ——————————————————————————————————————

const STRATEGY_KEY = 'auth0_demo_strategy'

const getSavedStrategy = () => localStorage.getItem(STRATEGY_KEY) || 'memory-silent'

const saveStrategy = (strategy) => localStorage.setItem(STRATEGY_KEY, strategy)

// ——————————————————————————————————————
// APP INIT
// ——————————————————————————————————————

const initApp = async () => {
    const strategy = getSavedStrategy()

    const root = document.createElement('div')
    root.id = 'root'
    root.classList.add('min-h-screen', 'bg-zinc-100', 'p-6')

    const grid = document.createElement('div')
    grid.classList.add('max-w-6xl', 'mx-auto', 'grid', 'grid-cols-1', 'lg:grid-cols-3', 'gap-4')

    // Title bar — full width
    const titleBar = document.createElement('div')
    titleBar.classList.add('lg:col-span-3', 'flex', 'items-center', 'justify-between')
    titleBar.innerHTML = `<div class="text-zinc-400 font-bold text-sm">AUTH0 SESSION FLOWS DEMO</div>`
    grid.appendChild(titleBar)

    // Event log — full width at top
    const logCard = LogPanel()
    logCard.classList.add('lg:col-span-3')
    grid.appendChild(logCard)

    // Strategy picker — left column (placeholder, replaced after auth check)
    const strategySlot = document.createElement('div')
    strategySlot.id = 'strategy-slot'
    strategySlot.classList.add('order-last', 'lg:order-none')
    grid.appendChild(strategySlot)

    // Content area — right 2 columns
    const content = document.createElement('div')
    content.id = 'content'
    content.classList.add('lg:col-span-2', 'flex', 'flex-col', 'gap-4')
    grid.appendChild(content)

    root.appendChild(grid)
    document.body.appendChild(root)

    // Initialize Auth0
    try {
        await configureClient(strategy)
    } catch (err) {
        logger.error(`Failed to initialize Auth0: ${err.message}`)
        renderUnauthed(content)
        return
    }

    // Handle redirect callback
    const query = window.location.search
    if (query.includes('code=') && query.includes('state=')) {
        await handleRedirectCallback()
    }

    // Check auth state and render
    const authed = await isAuthenticated()

    if (authed) {
        try {
            const accessToken = await getToken()
            const [user, idToken] = await Promise.all([getUser(), getIdToken()])
            const grants = getGrantLog()
            if (grants.length > 0) {
                logger.info(`Grants used: ${grants.join(' → ')}`)
            } else {
                logger.info('Grant: none — tokens loaded from cache')
            }
            logger.success(`Authenticated: ${user?.email || user?.name}`)
            logger.info(`Access token: ${accessToken.substring(0, 20)}...`)
            renderAuthed(content, { user, accessToken, idToken })
        } catch (err) {
            logger.error(`Session expired: ${err.message}`)
            renderUnauthed(content)
        }
    } else {
        logger.info('---')
        logger.info('Not authenticated — cache is empty.')
        logger.info('Attempting session recovery...')
        logger.info('---')

        const result = await attemptSilentAuth()
        if (result) {
            renderAuthed(content, result)
        } else {
            renderUnauthed(content)
        }
    }
}

// ——————————————————————————————————————
// VIEWS
// ——————————————————————————————————————

const setStrategyPicker = (strategy, readOnly) => {
    const slot = document.querySelector('#strategy-slot')
    slot.innerHTML = ''
    slot.appendChild(StrategyPicker(strategy, onStrategySwitch, { readOnly }))
}

const renderAuthed = (container, tokenData) => {
    container.innerHTML = ''
    setCurrentToken(tokenData.accessToken)
    setStrategyPicker(getSavedStrategy(), true)

    // Actions card
    const actions = document.createElement('div')
    actions.classList.add('bg-white', 'rounded-lg', 'border', 'border-zinc-200', 'p-4', 'flex', 'items-center', 'gap-3', 'flex-wrap')

    const userInfo = document.createElement('div')
    userInfo.classList.add('flex', 'items-center', 'gap-3', 'mr-auto')
    const avatar = document.createElement('img')
    avatar.src = tokenData.user?.picture || ''
    avatar.alt = ''
    avatar.classList.add('w-8', 'h-8', 'rounded-full')
    const name = document.createElement('span')
    name.classList.add('text-sm', 'font-medium', 'text-zinc-700')
    name.textContent = tokenData.user?.name || tokenData.user?.email || ''
    userInfo.appendChild(avatar)
    userInfo.appendChild(name)
    actions.appendChild(userInfo)
    actions.appendChild(TestApiButton())
    actions.appendChild(TestApiRetryButton())
    actions.appendChild(LogoutButton())
    container.appendChild(actions)

    container.appendChild(ProfilePanel(tokenData))
}

const renderUnauthed = (container) => {
    container.innerHTML = ''
    setStrategyPicker(getSavedStrategy(), false)

    const card = document.createElement('div')
    card.classList.add('bg-white', 'rounded-lg', 'border', 'border-zinc-200', 'p-6', 'flex', 'flex-col', 'items-center', 'gap-4')
    card.innerHTML = `
        <div class="text-zinc-500 text-sm">Not authenticated</div>
    `
    card.appendChild(LoginButton())
    container.appendChild(card)
}

// ——————————————————————————————————————
// STRATEGY SWITCH
// ——————————————————————————————————————

const onStrategySwitch = async (newStrategy) => {
    logger.info(`Switching strategy to: ${newStrategy}`)
    saveStrategy(newStrategy)
    window.location.reload()
}

// ——————————————————————————————————————
// BOOT
// ——————————————————————————————————————

window.onload = () => initApp()
