// Frontend del módulo de Viajes.
// Se comunica con la API REST real (/api/viajes) usando fetch. No hay datos de ejemplo.
// Recorrido: formulario -> fetch -> ViajeControlador -> ViajeNegocio -> ViajeDAO -> PostgreSQL -> respuesta -> tabla.
// Las listas desplegables (ruta, bus, chofer) se llenan con /api/rutas, /api/buses y /api/choferes.

const URL_API = "/api/viajes";

const formulario = document.getElementById("formulario");
const campoId = document.getElementById("id");
const campoRuta = document.getElementById("ruta");
const campoBus = document.getElementById("bus");
const campoChofer = document.getElementById("chofer");
const campoFecha = document.getElementById("fecha");
const campoHora = document.getElementById("hora");
const btnGuardar = document.getElementById("btnGuardar");
const btnCancelar = document.getElementById("btnCancelar");
const tabla = document.getElementById("tabla");
const mensaje = document.getElementById("mensaje");
let todosLosViajes = [];
let filtroEstadoActual = "PROGRAMADO";
let paginaActual = 1;
const FILAS_POR_PAGINA = 7;

const infoPaginacion = document.getElementById("infoPaginacion");
const indicadorPagina = document.getElementById("indicadorPagina");
const btnAnterior = document.getElementById("btnAnterior");
const btnSiguiente = document.getElementById("btnSiguiente");

function esc(valor) {
    const d = document.createElement("div");
    d.textContent = valor == null ? "" : String(valor);
    return d.innerHTML;
}

async function tokenCsrf() {
    const respuesta = await fetch("/api/auth/csrf");
    if (!respuesta.ok) {
        throw new Error("No se pudo validar la sesión");
    }
    return (await respuesta.json()).token;
}

function mostrarMensaje(texto, esError) {
    mensaje.textContent = texto;
    mensaje.className = esError ? "error" : "ok";
}

// Si el backend respondió con error, lee el texto {"error": "..."} y lo muestra.
async function textoDeError(respuesta) {
    try {
        const datos = await respuesta.json();
        return datos.error || "Error " + respuesta.status;
    } catch (e) {
        return "Error " + respuesta.status;
    }
}

// Llena un <select> con una opción vacía inicial y una opción por cada elemento.
function llenarSelect(select, elementos, textoDe, textoInicial) {
    select.innerHTML = "";
    const inicial = document.createElement("option");
    inicial.value = "";
    inicial.textContent = textoInicial;
    select.appendChild(inicial);
    elementos.forEach(function (elemento) {
        const opcion = document.createElement("option");
        opcion.value = elemento.id;
        opcion.textContent = textoDe(elemento);
        select.appendChild(opcion);
    });
}

// Carga las 3 listas desplegables. Solo se ofrecen buses ACTIVOS (un bus en mantenimiento no puede viajar).
async function cargarListas() {
    try {
        const [rutasR, busesR, choferesR] = await Promise.all([
            fetch("/api/rutas"),
            fetch("/api/buses"),
            fetch("/api/choferes")
        ]);
        if (!rutasR.ok || !busesR.ok || !choferesR.ok) {
            mostrarMensaje("No se pudieron cargar las rutas, buses o choferes", true);
            return false;
        }
        const rutas = await rutasR.json();
        const buses = await busesR.json();
        const choferes = await choferesR.json();

        llenarSelect(campoRuta, rutas,
            function (r) { return r.origen + " → " + r.destino; }, "Ruta");
        llenarSelect(document.getElementById("autoRuta"), rutas,
            function (r) { return r.origen + " → " + r.destino; }, "Selecciona una ruta");
        llenarSelect(campoBus, buses.filter(function (b) { return (b.estado || "").toUpperCase() === "ACTIVO"; }),
            function (b) { return b.placa + " - " + b.modelo; }, "Bus");
        llenarSelect(campoChofer, choferes,
            function (c) { return c.nombre + " " + (c.apellidos || ""); }, "Chofer");
        return true;
    } catch (e) {
        mostrarMensaje("No se pudo conectar con el servidor", true);
        return false;
    }
}

// GET /api/viajes -> dibuja la tabla con los viajes guardados en PostgreSQL
async function cargarViajes(mensajeExito) {
    try {
        const respuesta = await fetch(URL_API);
        if (!respuesta.ok) {
            const error = await textoDeError(respuesta);
            mostrarMensaje(
                mensajeExito
                    ? mensajeExito + ", pero no se pudo actualizar la tabla: " + error
                    : error,
                true
            );
            return false;
        }

        todosLosViajes = await respuesta.json();
        dibujarTabla();
        await cargarAlertasIncidenciasAdmin();

        if (mensajeExito) {
            mostrarMensaje(mensajeExito, false);
        }
        return true;

    } catch (e) {
        const error = "No se pudo conectar con el servidor";
        mostrarMensaje(
            mensajeExito
                ? mensajeExito + ", pero no se pudo actualizar la tabla: " + error
                : error,
            true
        );
        return false;
    }
}

function crearBoton(texto, claseCss, iconoClase, accion) {
    const boton = document.createElement("button");
    boton.className = "btn btn-sm " + claseCss + " me-1 mb-1 d-inline-flex align-items-center gap-1";
    boton.innerHTML = `<i class="${iconoClase}"></i> ${texto}`;
    boton.onclick = accion;
    return boton;
}

function dibujarTabla() {
    const filtrados = todosLosViajes.filter(
        v => (v.estado || "").toUpperCase() === filtroEstadoActual
    );

    const totalPaginas = Math.max(1, Math.ceil(filtrados.length / FILAS_POR_PAGINA));
    if (paginaActual > totalPaginas) paginaActual = totalPaginas;

    const inicio = (paginaActual - 1) * FILAS_POR_PAGINA;
    const pagina = filtrados.slice(inicio, inicio + FILAS_POR_PAGINA);

    tabla.innerHTML = "";
    if (pagina.length === 0) {
        tabla.innerHTML = `<tr><td colspan="8" class="text-center text-muted py-4">No hay viajes en esta categoría.</td></tr>`;
    } else {
        pagina.forEach(function (viaje) {
            const fila = document.createElement("tr");

            [viaje.id, viaje.origen + " → " + viaje.destino, viaje.fechaSalida,
                (viaje.horaSalida || "").substring(0, 5), viaje.placaBus, viaje.nombreChofer, viaje.estado]
                .forEach(function (valor) {
                    const celda = document.createElement("td");
                    celda.textContent = valor;
                    fila.appendChild(celda);
                });

            const acciones = document.createElement("td");

            if (viaje.estado === "PROGRAMADO") {
                const grupo = document.createElement("div");
                grupo.className = "d-inline-flex align-items-center gap-1";

                grupo.appendChild(crearBoton("Editar", "btn-primary", "bi bi-pencil", function () {
                    prepararEdicion(viaje);
                }));

                const dropdown = document.createElement("div");
                dropdown.className = "dropdown";
                dropdown.innerHTML = `
                    <button class="btn btn-sm btn-outline-secondary dropdown-toggle" type="button" data-bs-toggle="dropdown" aria-expanded="false" title="Más opciones">
                        <i class="bi bi-three-dots-vertical"></i>
                    </button>
                    <ul class="dropdown-menu dropdown-menu-end shadow-sm">
                        <li>
                            <button type="button" class="dropdown-item text-danger btn-cancelar-viaje">
                                <i class="bi bi-x-circle me-2"></i>Cancelar viaje
                            </button>
                        </li>
                    </ul>`;
                dropdown.querySelector(".btn-cancelar-viaje").addEventListener("click", function () {
                    cambiarEstado(viaje.id, "CANCELADO");
                });

                grupo.appendChild(dropdown);
                acciones.appendChild(grupo);
            } else {
                acciones.innerHTML = '<span class="text-muted small">—</span>';
            }

            fila.appendChild(acciones);
            tabla.appendChild(fila);
        });
    }

    infoPaginacion.textContent = `Mostrando ${pagina.length} de ${filtrados.length} viaje(s)`;
    indicadorPagina.textContent = `Página ${paginaActual} de ${totalPaginas}`;
    btnAnterior.disabled = paginaActual <= 1;
    btnSiguiente.disabled = paginaActual >= totalPaginas;
}

// Al enviar el formulario: si hay id es una edición (PUT), si no es un viaje nuevo (POST)
formulario.addEventListener("submit", async function (evento) {
    evento.preventDefault();

    const viaje = {
        idRuta: parseInt(campoRuta.value),
        idBus: parseInt(campoBus.value),
        idChofer: parseInt(campoChofer.value),
        fechaSalida: campoFecha.value,
        horaSalida: campoHora.value
    };

    const editando = campoId.value !== "";
    const url = editando ? URL_API + "/" + campoId.value : URL_API;
    const metodo = editando ? "PUT" : "POST";

    try {
        const respuesta = await fetch(url, {
            method: metodo,
            headers: {
                "Content-Type": "application/json",
                "X-XSRF-TOKEN": await tokenCsrf()
            },
            body: JSON.stringify(viaje)
        });

        if (!respuesta.ok) {
            mostrarMensaje(await textoDeError(respuesta), true);
            return;
        }

        limpiarFormulario();
        await cargarViajes(editando ? "Viaje actualizado" : "Viaje programado");
    } catch (e) {
        mostrarMensaje("No se pudo conectar con el servidor", true);
    }
});

// PATCH /api/viajes/{id}/estado -> actualiza en memoria para respuesta inmediata
async function cambiarEstado(id, estado) {
    if (!confirm("¿Cambiar el viaje " + id + " a " + estado + "?")) {
        return;
    }

    // 1. Actualización visual inmediata (optimista)
    const viajeLocal = todosLosViajes.find(v => v.id === id);
    const estadoAnterior = viajeLocal ? viajeLocal.estado : null;
    if (viajeLocal) {
        viajeLocal.estado = estado;
        dibujarTabla();
    }

    try {
        const respuesta = await fetch(URL_API + "/" + id + "/estado", {
            method: "PATCH",
            headers: {
                "Content-Type": "application/json",
                "X-XSRF-TOKEN": await tokenCsrf()
            },
            body: JSON.stringify({ estado: estado })
        });

        if (!respuesta.ok) {
            if (viajeLocal) {
                viajeLocal.estado = estadoAnterior;
                dibujarTabla();
            }
            mostrarMensaje(await textoDeError(respuesta), true);
            return;
        }

        mostrarMensaje("Viaje " + id + ": " + estado, false);
    } catch (e) {
        if (viajeLocal) {
            viajeLocal.estado = estadoAnterior;
            dibujarTabla();
        }
        mostrarMensaje("No se pudo conectar con el servidor", true);
    }
}

// DELETE /api/viajes/{id}
async function eliminarViaje(id) {
    if (!confirm("¿Eliminar el viaje " + id + "?")) {
        return;
    }
    try {
        const respuesta = await fetch(URL_API + "/" + id, {
            method: "DELETE",
            headers: { "X-XSRF-TOKEN": await tokenCsrf() }
        });
        if (respuesta.status === 204) {
            await cargarViajes("Viaje eliminado");
        } else {
            mostrarMensaje(await textoDeError(respuesta), true);
        }
    } catch (e) {
        mostrarMensaje("No se pudo conectar con el servidor", true);
    }
}

// Pone los datos del viaje en el formulario para editarlos
function prepararEdicion(viaje) {
    campoId.value = viaje.id;
    campoRuta.value = viaje.idRuta;
    campoBus.value = viaje.idBus;
    campoChofer.value = viaje.idChofer;
    campoFecha.value = viaje.fechaSalida;
    campoHora.value = (viaje.horaSalida || "").substring(0, 5);
    btnGuardar.textContent = "Guardar cambios";
    btnCancelar.hidden = false;
    formulario.scrollIntoView({ behavior: "smooth", block: "center" });
}

function limpiarFormulario() {
    formulario.reset();
    campoId.value = "";
    btnGuardar.textContent = "Programar viaje";
    btnCancelar.hidden = true;
}

btnCancelar.addEventListener("click", limpiarFormulario);

// No se pueden programar viajes en fechas pasadas (el backend también lo valida).
campoFecha.min = new Date().toISOString().substring(0, 10);
document.querySelectorAll("[data-filtro-estado]").forEach(btn => {
    btn.addEventListener("click", () => {
        document.querySelectorAll("[data-filtro-estado]").forEach(b => b.classList.remove("active"));
        btn.classList.add("active");
        filtroEstadoActual = btn.dataset.filtroEstado;
        paginaActual = 1;
        dibujarTabla();
    });
});

btnAnterior.addEventListener("click", () => {
    if (paginaActual > 1) {
        paginaActual--;
        dibujarTabla();
    }
});

btnSiguiente.addEventListener("click", () => {
    paginaActual++;
    dibujarTabla();
});

const autoFechaInicio = document.getElementById("autoFechaInicio");
const autoFechaFin = document.getElementById("autoFechaFin");
const hoy = new Date().toISOString().substring(0, 10);
autoFechaInicio.min = hoy;
autoFechaFin.min = hoy;

document.getElementById("formAuto").addEventListener("submit", async function (e) {
    e.preventDefault();

    const btnGenerar = this.querySelector('button[type="submit"]');
    const textoOriginal = btnGenerar.innerHTML;

    const horarios = document.getElementById("autoHorarios").value
        .split(",")
        .map(h => h.trim())
        .filter(Boolean);

    const payload = {
        idRuta: parseInt(document.getElementById("autoRuta").value),
        fechaInicio: autoFechaInicio.value,
        fechaFin: autoFechaFin.value,
        horarios: horarios,
        margenDescansoHoras: parseInt(document.getElementById("autoMargen").value) || 2
    };

    btnGenerar.disabled = true;
    btnGenerar.innerHTML = `<span class="spinner-border spinner-border-sm me-2" role="status" aria-hidden="true"></span>Generando...`;

    try {
        const respuesta = await fetch(URL_API + "/programar-automatico", {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "X-XSRF-TOKEN": await tokenCsrf()
            },
            body: JSON.stringify(payload)
        });

        if (!respuesta.ok) {
            mostrarMensaje(await textoDeError(respuesta), true);
            return;
        }

        const res = await respuesta.json();
        bootstrap.Modal.getInstance(document.getElementById("modalAuto")).hide();
        const texto = `Programación automática lista: ${res.creados} viaje(s) creado(s)` +
            (res.omitidos > 0 ? `, ${res.omitidos} omitido(s) por falta de flota/chofer.` : " sin conflictos.");
        await cargarViajes(texto);
    } catch (err) {
        mostrarMensaje("No se pudo conectar con el servidor", true);
    } finally {
        btnGenerar.disabled = false;
        btnGenerar.innerHTML = textoOriginal;
    }
});

// =========================================================
// ALERTAS DE INCIDENCIAS Y AUXILIO EN RUTA (desde Portal Chofer)
// =========================================================
function reasignarBusDesdeAlerta(idViaje) {
    const viaje = todosLosViajes.find(v => Number(v.id) === Number(idViaje));
    if (viaje) {
        prepararEdicion(viaje);
        campoBus.focus();
    }
}

async function cargarAlertasIncidenciasAdmin() {
    const contenedor = document.getElementById("alertasIncidenciasAdmin");
    if (!contenedor) return;
    try {
        const resp = await fetch("/api/incidencias");
        if (!resp.ok) return;
        const incidencias = await resp.json();

        const urgentes = incidencias
            .filter(i => (i.descripcion || "").includes("REQUIERE BUS DE AUXILIO"))
            .reverse()
            .slice(0, 3);

        if (!urgentes.length) {
            contenedor.innerHTML = "";
            return;
        }

        contenedor.innerHTML = urgentes.map(inc => {
            const viaje = todosLosViajes.find(v => Number(v.id) === Number(inc.idViaje));
            const infoViaje = viaje
                ? `${esc(viaje.origen)} → ${esc(viaje.destino)} (${esc(viaje.fechaSalida)} ${(viaje.horaSalida || "").substring(0, 5)} hrs · Bus actual: ${esc(viaje.placaBus || "-")})`
                : `Viaje #${inc.idViaje}`;

            return `
            <div class="alert alert-danger border-danger shadow-sm d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
                <div>
                    <div class="fw-bold"><i class="bi bi-exclamation-octagon-fill me-1"></i> ALERTA EN RUTA (${esc(inc.tipo)}) — ${infoViaje}</div>
                    <div class="small">${esc(inc.descripcion)}</div>
                </div>
                ${viaje ? `<button type="button" class="btn btn-sm btn-danger fw-bold" onclick="reasignarBusDesdeAlerta(${viaje.id})">
                    <i class="bi bi-bus-front me-1"></i> Reasignar Bus de Auxilio
                </button>` : ""}
            </div>`;
        }).join("");
    } catch (_) {}
}

// Al abrir la página: primero las listas desplegables y luego la tabla de viajes
cargarListas().then(function () { cargarViajes(); });