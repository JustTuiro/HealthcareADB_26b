const express = require('express')
const path = require('node:path')
const session = require('express-session')
const { hashPassword, verificarPassword } = require('./auth')
const app = express()

const sqlite = require('node:sqlite')
app.use(express.urlencoded({extended: false})) 
app.set('view engine', 'ejs')
app.use(express.static(path.join(__dirname, 'public')))

// El favicon es público: algunos navegadores lo piden aunque ya esté enlazado en las vistas
app.get('/favicon.ico', (entrada, salida) => salida.redirect('/imagenes/logo.png'))

// Un recurso estático que no existe debe dar 404, no pasar por requiereLogin.
// Si no, el navegador recibe el HTML del login como si fuera CSS/favicon y esa
// ruta queda guardada como destino después de iniciar sesión.
app.use((entrada, salida, siguiente) => {
    if ((entrada.method === 'GET' || entrada.method === 'HEAD') && /\.[a-z0-9]+$/i.test(entrada.path)) {
        return salida.status(404).end()
    }
    siguiente()
})

app.use(session({
    secret: process.env.SESSION_SECRET || 'healthcenter-secreto-de-desarrollo',
    resave: false,
    saveUninitialized: false,
    cookie: {
        httpOnly: true,
        sameSite: 'lax',
        maxAge: 1000 * 60 * 60 * 2 // 2 horas
    }
}))

// Todas las vistas pueden usar <%= usuario %>
app.use((entrada, salida, siguiente) => {
    salida.locals.usuario = entrada.session.usuario || null
    siguiente()
})

let db
try
{
   db = new sqlite.DatabaseSync('./healthcenter.sqlite')
   console.log("Conexion con Base de Datos exitosa")

}
catch (error)
{
    console.log("Base de Datos no encontrada")
}

// Que el botón "Atrás" no vuelva a mostrar el login/registro desde la caché
app.use(['/login', '/registro'], (entrada, salida, siguiente) => {
    salida.set('Cache-Control', 'no-store, no-cache, must-revalidate')
    siguiente()
})

// --- LOGIN ---

app.get('/login', (entrada, salida) => {

    if (entrada.session.usuario) return salida.redirect('/main')

    const exito = entrada.session.registroExito || null
    delete entrada.session.registroExito

    salida.render('login.ejs', {error: null, exito, usuario: ''})
})

app.post('/login', (entrada, salida) => {

    const nombreu = String(entrada.body.nombreu || '').trim()
    const password = entrada.body.password || ''

    const consulta = db.prepare('select * from usuario where nombreu = ?')
    const usuario = consulta.get(nombreu)

    if (!usuario) {
        return salida.status(401).render('login.ejs', {
            error: 'Usuario incorrecto',
            exito: null,
            usuario: nombreu
        })
    }

    if (!verificarPassword(password, usuario.password)) {
        return salida.status(401).render('login.ejs', {
            error: 'Contraseña incorrecta',
            exito: null,
            usuario: nombreu
        })
    }

    const guardado = entrada.session.returnTo
    const destino = typeof guardado === 'string' && guardado.startsWith('/') && !guardado.startsWith('//')
        ? guardado
        : '/main'

    // Regenerar la sesión evita "session fixation"
    entrada.session.regenerate((error) => {

        if (error) return salida.status(500).send('Error al iniciar sesión')

        entrada.session.usuario = {id: usuario.id, nombreu: usuario.nombreu}
        salida.redirect(destino)
    })
})

app.post('/logout', (entrada, salida) => {

    entrada.session.destroy(() => salida.redirect('/login'))
})

// --- REGISTRO ---

app.get('/registro', (entrada, salida) => {

    if (entrada.session.usuario) return salida.redirect('/main')

    salida.render('registro.ejs', {errores: [], usuario: ''})
})

app.post('/registro', (entrada, salida) => {

    const nombreu = String(entrada.body.nombreu || '').trim()
    const password = String(entrada.body.password || '')
    const confirmar = String(entrada.body.confirmar || '')

    const errores = []

    if (nombreu.length < 3) errores.push('El usuario debe tener al menos 3 caracteres.')
    if (nombreu.length > 30) errores.push('El usuario no puede superar los 30 caracteres.')
    if (password.length < 6) errores.push('La contraseña debe tener al menos 6 caracteres.')
    if (password !== confirmar) errores.push('Las contraseñas no coinciden.')

    // COLLATE NOCASE coincide con el índice UNIQUE de la BD
    const consulta = db.prepare('select id from usuario where nombreu = ? collate nocase')
    if (consulta.get(nombreu)) errores.push('Ese usuario ya está registrado.')

    if (errores.length) {
        return salida.status(400).render('registro.ejs', {errores, usuario: nombreu})
    }

    try {
        db.prepare('insert into usuario (nombreu, password) values (?, ?)')
          .run(nombreu, hashPassword(password))
    } catch (error) {
        // El índice UNIQUE protege también si dos peticiones llegan al mismo tiempo
        if (String(error.message).includes('UNIQUE')) {
            return salida.status(400).render('registro.ejs', {
                errores: ['Ese usuario ya está registrado.'],
                usuario: nombreu
            })
        }
        throw error
    }

    entrada.session.registroExito = 'Usuario creado correctamente. Inicia sesión.'
    salida.redirect('/login')
})

function requiereLogin(entrada, salida, siguiente) {

    if (entrada.session.usuario) return siguiente()

    // Solo recordar páginas internas: nunca recursos (css, imágenes, favicon)
    // ni URLs externas, para que el login no redirija a una ruta incorrecta.
    const destino = entrada.originalUrl
    if (destino.startsWith('/') && !destino.startsWith('//') && !/\.[a-z0-9]+$/i.test(destino.split('?')[0])) {
        entrada.session.returnTo = destino
    }

    salida.redirect('/login')
}

// Las rutas declaradas arriba (/login, /logout) son públicas; el resto no.
app.use(requiereLogin)

//Navbar
app.get('/', (entrada, salida)=>{ 

   const consulta = db.prepare('select * from medicamentos')
   const resultado = consulta.all()
   salida.render("gestor.ejs",{resultado})

})

app.get('/pacientes', (entrada, salida)=>{ 

   const consulta = db.prepare('select * from paciente')
   const resultado = consulta.all()

   const consultaRec = db.prepare('select * from receta')
   const recetas = consultaRec.all()

   salida.render("pacientes.ejs",{resultado, recetas})

})

app.get('/main', (entrada, salida)=>{ 

   const consulta = db.prepare('select * from receta')
   const resultado = consulta.all()

   const consultaPac = db.prepare('select * from paciente')
   const pacientes = consultaPac.all()

   salida.render("inicio.ejs",{resultado, pacientes})

})

// --- MEDICAMENTOS ----

//Registrar - INSERT
app.get('/med_nuevo', (entrada, salida) => {

    const consulta = db.prepare('select * from medicamentos')
    const resultado = consulta.all()
    salida.render('med_nuevo.ejs', {resultado})
})


app.post('/med_nuevo', (entrada, salida) => {

    const {nombre, proveedor, lote, precio, cantidad, feccad, fecing, clasificacion} = entrada.body

    const agregar = db.prepare('INSERT INTO medicamentos (nombre, proveedor, lote, precio, cantidad, feccad, fecing, clasificacion) VALUES (?,?,?,?,?,?,?,?)')

    agregar.run(nombre, proveedor, lote, Number(precio), Number(cantidad), feccad, fecing, clasificacion)
    salida.redirect('/')
})

//Editar - UPDATE
app.get('/editar/:id', (entrada, salida) => {

    const id = entrada.params.id
    let consulta = db.prepare('select * from medicamentos where id = ?')
    const med = consulta.all(id)[0]

    salida.render('med_editar.ejs', {med})
})

app.post('/editar', (entrada, salida) => {
    const {nombre, proveedor, lote, precio, cantidad, feccad, clasificacion, id} = entrada.body
    const editar = db.prepare('UPDATE medicamentos set nombre=?, proveedor=?, lote=?, precio=?, cantidad=?, feccad=?, clasificacion=? WHERE id = ?')

    editar.run(nombre, proveedor, lote, precio, cantidad, feccad, clasificacion, id)
    salida.redirect('/')
})

//Eliminar - DELETE
app.get('/eliminar/:id', (entrada, salida) => {

    const id = entrada.params.id
    let consulta = db.prepare('delete from medicamentos where id = ?')

    consulta.run(id)
    salida.redirect('/')

})

// --- PACIENTES ----

//Registrar - INSERT
app.get('/pac_nuevo', (entrada, salida) => {

    const consulta = db.prepare('select * from paciente')
    const resultado = consulta.all()
    salida.render('pac_nuevo.ejs', {resultado})
})


app.post('/pac_nuevo', (entrada, salida) => {

    const {nombre, edad, numss, fecnac} = entrada.body

    const agregar = db.prepare('INSERT INTO paciente (nombre, edad, numss, fecnac) VALUES (?,?,?,?)')

    agregar.run(nombre, Number(edad), numss, fecnac)
    salida.redirect('/pacientes')
})

//Editar - UPDATE
app.get('/editarPac/:id', (entrada, salida) => {

    const id = entrada.params.id
    let consulta = db.prepare('select * from paciente where id = ?')
    const pac = consulta.all(id)[0]

    salida.render('pac_editar.ejs', {pac})
})

app.post('/editarPac', (entrada, salida) => {
    const {nombre, edad, numss, fecnac, id} = entrada.body
    const editar = db.prepare('UPDATE paciente set nombre=?, edad=?, numss=?, fecnac=? WHERE id = ?')

    editar.run(nombre, edad, numss, fecnac, id)
    salida.redirect('/pacientes')
})

//Eliminar - DELETE
app.get('/eliminarPac/:id', (entrada, salida) => {

    const id = entrada.params.id
    let consulta = db.prepare('delete from paciente where id = ?')

    consulta.run(id)
    salida.redirect('/pacientes')

})


// --- RECETAS ----

//Registrar - INSERT
app.get('/nuevoRec', (entrada, salida) => {
    salida.redirect('/main')
})


app.post('/nuevoRec', (entrada, salida) => {

    const {folio, feccap, descripcion, fkpaciente} = entrada.body

    const agregar = db.prepare('INSERT INTO receta (folio, feccap, descripcion, fkpaciente) VALUES (?,?,?,?)')

    agregar.run(folio, feccap, descripcion, fkpaciente ? Number(fkpaciente) : null)
    salida.redirect('/main')
})



app.use((error, entrada, salida, siguiente) => {
    console.error(error)
    salida.status(500).send('Error interno del servidor')
})

const puerto = process.env.PORT || 3000
app.listen(puerto, ()=>{
    console.log(`Servidor escuchando; Puerto ${puerto}`)
})