// Uso: node crear_usuario.js <usuario> <contraseña>
const sqlite = require('node:sqlite')
const { hashPassword } = require('./auth')

const [nombreu, ...resto] = process.argv.slice(2)
const password = resto.join(' ')

if (!nombreu || !password) {
    console.error('Uso: node crear_usuario.js <usuario> <contraseña>')
    process.exit(1)
}

const db = new sqlite.DatabaseSync('./healthcenter.sqlite')

const existe = db.prepare('select id from usuario where nombreu = ? collate nocase').get(nombreu)
if (existe) {
    console.error(`El usuario "${nombreu}" ya existe`)
    db.close()
    process.exit(1)
}

try {
    db.prepare('insert into usuario (nombreu, password) values (?, ?)').run(nombreu, hashPassword(password))
    console.log(`Usuario "${nombreu}" creado correctamente`)
} catch (error) {
    if (String(error.message).includes('UNIQUE')) {
        console.error(`El usuario "${nombreu}" ya existe`)
    } else {
        console.error(error)
    }
    process.exitCode = 1
}

db.close()
