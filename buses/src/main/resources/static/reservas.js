const grillaAsientos = document.getElementById("grillaAsientos");
const btnReservar = document.getElementById("btnReservar");
const mensaje = document.getElementById("mensaje");
const infoViajeFijo = document.getElementById("infoViajeFijo");
const detalleViaje = document.getElementById("detalleViaje");
const asientosSeleccionadosTexto = document.getElementById("asientosSeleccionadosTexto");
const totalPagar = document.getElementById("totalPagar");
const cardPasajeros = document.getElementById("cardPasajeros");
const listaPasajeros = document.getElementById("listaPasajeros");
const tablaReservas = document.getElementById("tablaReservas");

const MAX_ASIENTOS = 4;
let viajeActual = null;
let viajesCargados = [];
let usuarioActual = null;
let asientosSeleccionados = []; // Array de números de asiento
let datosPasajeros = {};        // { [numAsiento]: { dni, nombre } }
let reservando = false;

async function obtenerCsrf() {
    const respuesta = await fetch("/api/auth/csrf");
    if (!respuesta.ok) throw new Error("No se pudo validar la sesión");
    return (await respuesta.json()).token;
}

function mostrarMensaje(texto, esError) {
    mensaje.textContent = texto;
    mensaje.className = `alert alert-${esError ? "danger" : "success"}`;
    mensaje.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function limpiarMensaje() {
    mensaje.textContent = "";
    mensaje.className = "alert d-none";
}

function horaCorta(hora) {
    return hora ? String(hora).substring(0, 5) + " hrs" : "-";
}

async function cargarUsuario() {
    try {
        const resp = await fetch("/api/auth/me");
        if (resp.ok) usuarioActual = await resp.json();
    } catch (_) {}
}

async function cargarViajeSeleccionado() {
    try {
        const respuesta = await fetch("/api/viajes");
        if (!respuesta.ok) throw new Error("No se pudieron cargar los viajes");
        viajesCargados = await respuesta.json();

        const idSolicitado = new URLSearchParams(location.search).get("viaje");
        viajeActual = viajesCargados.find(
            v => String(v.id) === String(idSolicitado) && v.estado === "PROGRAMADO"
        );

        if (!viajeActual) {
            infoViajeFijo.innerHTML = `<span class="text-danger fw-semibold">No se encontró un viaje seleccionado. Vuelve al buscador para elegir uno.</span>`;
            detalleViaje.textContent = "Sin viaje seleccionado.";
            grillaAsientos.innerHTML = "";
            return;
        }

        const precio = Number(viajeActual.precio || 0).toFixed(2);
        infoViajeFijo.innerHTML = `
            <div class="d-flex flex-wrap align-items-center gap-2">
                <span class="badge bg-danger-subtle text-danger">Viaje #${viajeActual.id}</span>
                <strong class="fs-5">${viajeActual.origen} → ${viajeActual.destino}</strong>
                <span class="text-muted">· ${viajeActual.fechaSalida} · ${horaCorta(viajeActual.horaSalida)}</span>
            </div>`;

        detalleViaje.innerHTML = `
            <div class="fw-bold fs-6 mb-1">${viajeActual.origen} → ${viajeActual.destino}</div>
            <div class="small text-muted"><i class="bi bi-calendar3 me-1"></i>${viajeActual.fechaSalida} · ${horaCorta(viajeActual.horaSalida)}</div>
            <div class="small text-muted"><i class="bi bi-clock me-1"></i>Duración aprox.: ${viajeActual.duracionHoras || "-"} h</div>
            <div class="small text-muted mt-1">Precio por asiento: <strong>S/ ${precio}</strong></div>`;

        await cargarDisponibilidad();
    } catch (error) {
        mostrarMensaje(error.message || "No se pudo cargar el viaje", true);
    }
}

async function cargarDisponibilidad() {
    if (!viajeActual) return;
    try {
        const [respDisp, respVentas] = await Promise.all([
            fetch(`/api/reservas/viaje/${viajeActual.id}/disponibilidad`),
            fetch("/api/ventas")
        ]);
        if (!respDisp.ok) throw new Error("No se pudo consultar la disponibilidad");

        const datos = await respDisp.json();
        const ventas = respVentas.ok ? await respVentas.json() : [];
        const ventasOcupadas = ventas
            .filter(v => String(v.idViaje) === String(viajeActual.id) && v.estado !== "ANULADO")
            .map(v => Number(v.numeroAsiento));

        datos.ocupados = [...new Set([...(datos.ocupados || []), ...ventasOcupadas].map(Number))];
        renderAsientos(datos);
    } catch (error) {
        mostrarMensaje(error.message || "No se pudo consultar la disponibilidad", true);
    }
}

function renderAsientos(datos) {
    grillaAsientos.innerHTML = "";
    const capacidad = Number(datos.capacidad || 0);
    const ocupados = new Set((datos.ocupados || []).map(Number));

    for (let base = 1; base <= capacidad; base += 4) {
        const columna = document.createElement("div");
        columna.className = "bus-columna";

        const parSuperior = document.createElement("div");
        parSuperior.className = "bus-par";

        const parInferior = document.createElement("div");
        parInferior.className = "bus-par";

        for (let offset = 0; offset < 4; offset++) {
            const numero = base + offset;
            if (numero > capacidad) break;

            const boton = document.createElement("button");
            boton.type = "button";
            boton.className = "asiento btn btn-sm";
            boton.textContent = String(numero);

            if (ocupados.has(numero)) {
                boton.disabled = true;
                boton.classList.add("ocupado");
                boton.title = "Asiento ocupado";
            } else {
                boton.title = "Clic para seleccionar o quitar";
                if (asientosSeleccionados.includes(numero)) {
                    boton.classList.add("seleccionado");
                }
                boton.addEventListener("click", () => toggleAsiento(numero, boton));
            }

            // 1 y 2 van arriba; 3 y 4 van abajo (separados por el pasillo)
            if (offset < 2) {
                parSuperior.appendChild(boton);
            } else {
                parInferior.appendChild(boton);
            }
        }

        columna.appendChild(parSuperior);
        columna.appendChild(parInferior);
        grillaAsientos.appendChild(columna);
    }
}

function toggleAsiento(numero, boton) {
    limpiarMensaje();
    const idx = asientosSeleccionados.indexOf(numero);

    if (idx !== -1) {
        // Deseleccionar asiento
        asientosSeleccionados.splice(idx, 1);
        delete datosPasajeros[numero];
        boton.classList.remove("seleccionado");
    } else {
        if (asientosSeleccionados.length >= MAX_ASIENTOS) {
            mostrarMensaje(`Puedes seleccionar un máximo de ${MAX_ASIENTOS} asientos por reserva.`, true);
            return;
        }
        asientosSeleccionados.push(numero);
        asientosSeleccionados.sort((a, b) => a - b);

        // Prellenar el primer asiento con el nombre del usuario logueado si existe
        const esPrimero = asientosSeleccionados.length === 1;
        datosPasajeros[numero] = {
            dni: "",
            nombre: esPrimero && usuarioActual?.nombre ? usuarioActual.nombre : ""
        };
        boton.classList.add("seleccionado");
    }

    actualizarResumenYFormularios();
}

function actualizarResumenYFormularios() {
    const cantidad = asientosSeleccionados.length;
    const precioUnit = Number(viajeActual?.precio || 0);
    const total = cantidad * precioUnit;

    asientosSeleccionadosTexto.textContent = cantidad ? asientosSeleccionados.join(", ") : "Ninguno";
    totalPagar.textContent = `S/ ${total.toFixed(2)}`;
    btnReservar.disabled = cantidad === 0;

    if (cantidad === 0) {
        cardPasajeros.classList.add("d-none");
        listaPasajeros.innerHTML = "";
        return;
    }

    cardPasajeros.classList.remove("d-none");
    listaPasajeros.innerHTML = asientosSeleccionados.map(num => {
        const info = datosPasajeros[num] || { dni: "", nombre: "" };
        return `
        <div class="row g-2 align-items-center border rounded-3 p-2 mb-2 bg-light-subtle">
            <div class="col-auto">
                <span class="badge bg-danger fs-6 px-3 py-2">Asiento ${num}</span>
            </div>
            <div class="col-md-3">
                <label class="form-label small mb-1">DNI</label>
                <input type="text" class="form-control form-control-sm input-dni" data-asiento="${num}"
                       maxlength="8" placeholder="8 dígitos" value="${info.dni}" required>
            </div>
            <div class="col-md">
                <label class="form-label small mb-1">Nombres y apellidos</label>
                <input type="text" class="form-control form-control-sm input-nombre" data-asiento="${num}"
                       placeholder="Nombre completo del pasajero" value="${info.nombre}" required>
            </div>
        </div>`;
    }).join("");

    // Guardar lo que escribe el usuario en memoria para que no se borre al marcar otro asiento
    listaPasajeros.querySelectorAll(".input-dni").forEach(input => {
        input.addEventListener("input", () => {
            input.value = input.value.replace(/\D/g, "");
            datosPasajeros[input.dataset.asiento].dni = input.value;
        });
    });
    listaPasajeros.querySelectorAll(".input-nombre").forEach(input => {
        input.addEventListener("input", () => {
            datosPasajeros[input.dataset.asiento].nombre = input.value;
        });
    });
}

async function reservarAsientos() {
    if (reservando || !viajeActual || asientosSeleccionados.length === 0) return;

    // Validar DNI y nombre de cada asiento seleccionado
    for (const num of asientosSeleccionados) {
        const p = datosPasajeros[num] || {};
        if (!p.dni || p.dni.length !== 8) {
            mostrarMensaje(`Ingresa un DNI válido de 8 dígitos para el asiento ${num}.`, true);
            return;
        }
        if (!p.nombre || p.nombre.trim().length < 3) {
            mostrarMensaje(`Ingresa el nombre y apellidos del pasajero del asiento ${num}.`, true);
            return;
        }
    }

    try {
        reservando = true;
        btnReservar.disabled = true;
        btnReservar.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span>Confirmando...';

        const csrf = await obtenerCsrf();
        const confirmados = [];

        for (const num of asientosSeleccionados) {
            const p = datosPasajeros[num];
            const respuesta = await fetch("/api/reservas", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "X-XSRF-TOKEN": csrf
                },
                body: JSON.stringify({
                    idViaje: viajeActual.id,
                    numeroAsiento: num,
                    nombrePasajero: `${p.nombre.trim()} (DNI: ${p.dni})`
                })
            });

            if (!respuesta.ok) {
                const err = await respuesta.json().catch(() => ({}));
                throw new Error(err.error || `No se pudo reservar el asiento ${num}`);
            }
            confirmados.push(num);
        }

        asientosSeleccionados = [];
        datosPasajeros = {};
        actualizarResumenYFormularios();
        await cargarDisponibilidad();
        await cargarMisReservas();
        mostrarMensaje(`Reserva confirmada para el/los asiento(s): ${confirmados.join(", ")}.`, false);
    } catch (error) {
        mostrarMensaje(error.message || "No se pudo completar la reserva", true);
    } finally {
        reservando = false;
        btnReservar.innerHTML = '<i class="bi bi-check2-circle me-1"></i> Confirmar reserva';
        btnReservar.disabled = asientosSeleccionados.length === 0;
    }
}

async function cargarMisReservas() {
    try {
        const respuesta = await fetch("/api/reservas/mis-reservas");
        if (!respuesta.ok) throw new Error("No se pudieron cargar tus reservas");
        const reservas = await respuesta.json();
        tablaReservas.innerHTML = "";

        if (!reservas.length) {
            tablaReservas.innerHTML = '<div class="col-12"><div class="alert alert-secondary">No tienes reservas confirmadas.</div></div>';
            return;
        }

        reservas.forEach(reserva => {
            const viaje = viajesCargados.find(v => String(v.id) === String(reserva.idViaje));
            const card = document.createElement("div");
            card.className = "col-md-6";
            const claseEstado = /^CANCELAD/.test(reserva.estado) ? "danger"
                : reserva.estado === "PAGADO" ? "success"
                : reserva.estado === "COMPLETADO" ? "dark" : "primary";

            card.innerHTML = `
                <div class="card border-0 shadow-sm h-100">
                    <div class="card-body">
                        <div class="d-flex justify-content-between align-items-center gap-2 mb-2">
                            <strong class="fs-6">${viaje ? `${viaje.origen} → ${viaje.destino}` : `Viaje #${reserva.idViaje}`}</strong>
                            <span class="badge bg-${claseEstado}">${reserva.estado}</span>
                        </div>
                        ${viaje ? `<p class="mb-1 small"><i class="bi bi-calendar3 text-danger me-1"></i>${viaje.fechaSalida || "-"} · ${horaCorta(viaje.horaSalida)}</p>` : ""}
                        <p class="mb-1 small"><i class="bi bi-person-badge text-danger me-1"></i>${reserva.nombrePasajero || "Pasajero registrado"}</p>
                        <p class="mb-1 small"><strong>Asiento ${reserva.numeroAsiento}</strong></p>
                        <p class="mt-2 mb-0 small text-muted">Pago vence: <strong>${reserva.fechaVencimiento ? reserva.fechaVencimiento.substring(0, 16).replace("T", " ") : "-"}</strong></p>
                    </div>
                </div>`;

            if (!/^CANCELAD/.test(reserva.estado) && reserva.estado !== "COMPLETADO") {
                const cancelar = document.createElement("button");
                cancelar.className = "btn btn-outline-danger btn-sm mx-3 mb-3";
                cancelar.textContent = "Cancelar";
                cancelar.addEventListener("click", () => cancelarReserva(reserva.id));
                card.querySelector(".card").appendChild(cancelar);
            }
            tablaReservas.appendChild(card);
        });
    } catch (error) {
        mostrarMensaje(error.message || "No se pudieron cargar las reservas", true);
    }
}

async function cancelarReserva(idReserva) {
    if (!confirm("¿Confirmas que deseas cancelar esta reserva?")) return;
    try {
        const respuesta = await fetch(`/api/reservas/${idReserva}`, {
            method: "DELETE",
            headers: { "X-XSRF-TOKEN": await obtenerCsrf() }
        });
        if (!respuesta.ok) {
            const json = await respuesta.json().catch(() => ({}));
            throw new Error(json.error || "No se pudo cancelar la reserva");
        }
        await cargarDisponibilidad();
        await cargarMisReservas();
        mostrarMensaje("Reserva cancelada correctamente", false);
    } catch (error) {
        mostrarMensaje(error.message || "No se pudo cancelar la reserva", true);
    }
}

document.getElementById("btnSalir").addEventListener("click", async () => {
    try {
        const respuesta = await fetch("/api/auth/logout", {
            method: "POST",
            headers: { "X-XSRF-TOKEN": await obtenerCsrf() }
        });
        if (!respuesta.ok) throw new Error("No se pudo cerrar la sesión");
        window.location.assign("/login.html");
    } catch (error) {
        mostrarMensaje(error.message || "No se pudo cerrar la sesión", true);
    }
});

btnReservar.addEventListener("click", reservarAsientos);

cargarUsuario().then(() => cargarViajeSeleccionado()).then(() => cargarMisReservas());