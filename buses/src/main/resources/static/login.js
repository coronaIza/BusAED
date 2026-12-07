const formularioLogin = document.getElementById("formularioLogin");
const mensajeLogin = document.getElementById("mensaje");
const modalOlvideClave = document.getElementById("modalOlvideClave");

function mostrarMensajeRestablecimiento(id, texto, error = false) {
    const elemento = document.getElementById(id);
    elemento.textContent = texto;
    elemento.style.color = error ? "#a12622" : "#24713b";
}

async function enviarSolicitudConCsrf(url, datos) {
    return fetch(url, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            "X-XSRF-TOKEN": await tokenCsrf()
        },
        body: JSON.stringify(datos)
    });
}

async function tokenCsrf() {
    const respuesta = await fetch("/api/auth/csrf");
    if (!respuesta.ok) {
        throw new Error("No se pudo iniciar la sesión segura");
    }
    return (await respuesta.json()).token;
}

formularioLogin.addEventListener("submit", async function (evento) {
    evento.preventDefault();
    mensajeLogin.textContent = "";
    try {
        const respuesta = await fetch("/api/auth/login", {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "Accept": "application/json",
                "X-XSRF-TOKEN": await tokenCsrf()
            },
            body: JSON.stringify({
                correo: document.getElementById("correo").value,
                clave: document.getElementById("clave").value
            })
        });

        let datos;
        const texto = await respuesta.text();

        // Evitamos el error si el backend no devuelve nada
        try {
            datos = texto ? JSON.parse(texto) : {};
        } catch (e) {
            console.error("Respuesta no es JSON válido:", texto);
            throw new Error("Error inesperado en el servidor (Código " + respuesta.status + ")");
        }

        if (!respuesta.ok) {
            mensajeLogin.textContent = datos.error || "No fue posible iniciar sesión";
            if (respuesta.status === 401) {
                document.getElementById("enlaceOlvideClave").hidden = false;
            }
            return;
        }

        // Redirección condicional según el rol
        const destinos = { ADMIN: "/index.html", CHOFER: "/chofer.html", TAQUILLERO: "/taquilla.html" };
        const rolNormalizado = datos.rol ? datos.rol.toUpperCase() : "";
        window.location.assign(destinos[rolNormalizado] || "/pasajero.html");
    } catch (error) {
        mensajeLogin.textContent = error.message || "No se pudo conectar con el servidor";
    }
});

document.getElementById("abrirOlvideClave").addEventListener("click", event => {
    event.preventDefault();
    const correo = document.getElementById("correo").value.trim();
    document.getElementById("correoCodigo").value = correo;
    modalOlvideClave.hidden = false;
    document.getElementById("correoCodigo").focus();
});

function cerrarModalOlvideClave() {
    modalOlvideClave.hidden = true;
}

modalOlvideClave.addEventListener("click", event => {
    if (event.target === modalOlvideClave) cerrarModalOlvideClave();
});

document.addEventListener("keydown", event => {
    if (event.key === "Escape" && !modalOlvideClave.hidden) cerrarModalOlvideClave();
});

document.getElementById("codigoRestablecimiento").addEventListener("input", event => {
    event.target.value = event.target.value.replace(/\D/g, "").slice(0, 8);
});

document.getElementById("formSolicitarRestablecimiento").addEventListener("submit", async event => {
    event.preventDefault();
    const boton = event.submitter || event.currentTarget.querySelector('button[type="submit"]');
    boton.disabled = true;
    try {
        const respuesta = await enviarSolicitudConCsrf("/api/auth/solicitudes-restablecimiento", {
            correo: document.getElementById("correoCodigo").value.trim()
        });
        const datos = await respuesta.json().catch(() => ({}));
        if (!respuesta.ok) throw new Error(datos.error || "No se pudo enviar la solicitud.");
        mostrarMensajeRestablecimiento(
            "mensajeSolicitudRestablecimiento",
            datos.mensaje || "Si el correo corresponde a una cuenta activa, el administrador revisará la solicitud."
        );
    } catch (error) {
        mostrarMensajeRestablecimiento(
            "mensajeSolicitudRestablecimiento",
            error.message || "No se pudo enviar la solicitud.",
            true
        );
    } finally {
        boton.disabled = false;
    }
});

document.getElementById("formAplicarRestablecimiento").addEventListener("submit", async event => {
    event.preventDefault();
    const boton = event.submitter || event.currentTarget.querySelector('button[type="submit"]');
    const claveNueva = document.getElementById("nuevaClaveRestablecimiento").value;
    const confirmacion = document.getElementById("confirmarClaveRestablecimiento").value;
    if (claveNueva !== confirmacion) {
        mostrarMensajeRestablecimiento("mensajeAplicarRestablecimiento", "La confirmación no coincide.", true);
        return;
    }

    boton.disabled = true;
    try {
        const respuesta = await enviarSolicitudConCsrf("/api/auth/restablecer-clave", {
            correo: document.getElementById("correoCodigo").value.trim(),
            codigo: document.getElementById("codigoRestablecimiento").value,
            claveNueva,
            confirmacion
        });
        const datos = await respuesta.json().catch(() => ({}));
        if (!respuesta.ok) throw new Error(datos.error || "No se pudo restablecer la contraseña.");

        document.getElementById("correo").value = document.getElementById("correoCodigo").value.trim();
        document.getElementById("clave").value = "";
        document.getElementById("formAplicarRestablecimiento").reset();
        document.getElementById("formSolicitarRestablecimiento").reset();
        mostrarMensajeRestablecimiento("mensaje", datos.mensaje || "La contraseña se restableció correctamente.");
        mensajeLogin.style.color = "#24713b";
        cerrarModalOlvideClave();
    } catch (error) {
        mostrarMensajeRestablecimiento(
            "mensajeAplicarRestablecimiento",
            error.message || "No se pudo restablecer la contraseña.",
            true
        );
    } finally {
        boton.disabled = false;
    }
});

if (new URLSearchParams(window.location.search).get("registro") === "ok") {
    mensajeLogin.style.color = "#24713b";
    mensajeLogin.textContent = "Cuenta creada. Inicia sesión con tus datos.";
}