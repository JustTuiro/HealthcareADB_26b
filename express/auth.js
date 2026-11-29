const crypto = require('node:crypto')

const ESQUEMA = 'scrypt'
const LONGITUD_HASH = 64

// Guarda la contraseña como: scrypt:<salt>:<hash>
function hashPassword(password) {
    const salt = crypto.randomBytes(16).toString('hex')
    const hash = crypto.scryptSync(String(password), salt, LONGITUD_HASH).toString('hex')
    return `${ESQUEMA}:${salt}:${hash}`
}

function verificarPassword(password, guardado) {
    if (typeof guardado !== 'string') return false

    const [esquema, salt, hashHex] = guardado.split(':')
    if (esquema !== ESQUEMA || !salt || !hashHex) return false

    const esperado = Buffer.from(hashHex, 'hex')
    const calculado = crypto.scryptSync(String(password), salt, LONGITUD_HASH)

    return esperado.length === calculado.length && crypto.timingSafeEqual(calculado, esperado)
}

module.exports = { hashPassword, verificarPassword }
