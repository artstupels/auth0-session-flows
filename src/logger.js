const logs = []
const listeners = []

const log = (level, ...args) => {
    const entry = {
        time: new Date(),
        level,
        message: args.map(a => typeof a === 'object' ? JSON.stringify(a) : String(a)).join(' ')
    }
    logs.push(entry)
    listeners.forEach(fn => fn(entry))
}

export const logger = {
    info: (...args) => { console.log(...args); log('info', ...args) },
    warn: (...args) => { console.warn(...args); log('warn', ...args) },
    error: (...args) => { console.error(...args); log('error', ...args) },
    success: (...args) => { console.log(...args); log('success', ...args) },
    getLogs: () => [...logs],
    clear: () => { logs.length = 0; listeners.forEach(fn => fn(null)) },
    onLog: (fn) => { listeners.push(fn); return () => { const i = listeners.indexOf(fn); if (i >= 0) listeners.splice(i, 1) } }
}
