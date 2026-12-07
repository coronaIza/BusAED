document.addEventListener("DOMContentLoaded", () => {
    const tablaViajes = document.getElementById("tablaViajes");
    const mensajeChofer = document.getElementById("mensajeChofer");
    const seccionHojaRuta = document.getElementById("seccionHojaRuta");
    const tituloSeccion = document.getElementById("tituloSeccion");
    const columnaAccion = document.getElementById("columnaAccion");
    const panelPasajeros = document.getElementById("panelPasajeros");
    const panelEncomiendas = document.getElementById("panelEncomiendas");
    const panelIncidencias = document.getElementById("panelIncidencias");

    let misViajes = [];
    let modoActual = "consultar";
    let paginaActual = 1;
    const POR_PAGINA = 7;
    let timerMensaje = null;

    function esc(valor) {
        const d = document.createElement("div");
        d.textContent = valor == null ? "" : String(valor);
        return d.innerHTML;
    }

    function mostrarMensaje(texto, esError = false) {
        if (timerMensaje) clearTimeout(timerMensaje);
        mensajeChofer.className = `alert ${esError ? "alert-danger" : "alert-success"}`;
        mensajeChofer.textContent = texto;
        mensajeChofer.style.display = "block";
        timerMensaje = setTimeout(() => { mensajeChofer.style.display = "none"; }, 4000);
    }

    async function obtenerCsrf() {
        const respuesta = await fetch("/api/auth/csrf");
        if (!respuesta.ok) throw new Error("No se pudo validar la sesión");
        return (await respuesta.json()).token;
    }

    async function textoDeError(respuesta) {
        try {
            const datos = await respuesta.json();
            return datos.error || "Error " + respuesta.status;
        } catch (e) {
            return "Error " + respuesta.status;
        }
    }

    function cerrarTodosLosPaneles() {
        seccionHojaRuta.style.display = "none";
        panelPasajeros.style.display = "none";
        panelEncomiendas.style.display = "none";
        panelIncidencias.style.display = "none";
    }

    // Todos los botones "Ocultar" cierran el panel activo
    document.querySelectorAll(".btn-cerrar-panel").forEach(btn => {
        btn.addEventListener("click", cerrarTodosLosPaneles);
    });

    document.getElementById("btnConsultarRuta")?.addEventListener("click", () => abrirTablaViajes("consultar"));
    document.getElementById("btnRegistroViaje")?.addEventListener("click", () => abrirTablaViajes("registro"));
    document.getElementById("btnValidarPasajeros")?.addEventListener("click", () => abrirValidarPasajeros());
    document.getElementById("btnEncomiendas")?.addEventListener("click", abrirEncomiendasChofer);
    document.getElementById("btnIncidencia")?.addEventListener("click", abrirReportarIncidencia);
    document.getElementById("guardarIncidencia")?.addEventListener("click", guardarIncidencia);

    document.getElementById("filtroEstadoChofer")?.addEventListener("change", () => {
        paginaActual = 1;
        renderTablaViajes();
    });

    async function inicializarPortal() {
        try {
            const [respUser, respViajes] = await Promise.all([
                fetch("/api/auth/me"),
                fetch("/api/viajes/mi-hoja")
            ]);
            if (respUser.ok) {
                const u = await respUser.json();
                document.getElementById("saludo").textContent = "Hola, " + u.nombre;
            }
            if (respViajes.ok) {
                misViajes = await respViajes.json();
                renderBannerTurnoActivo();
            }
        } catch (e) {
            mostrarMensaje("Error al cargar datos del conductor.", true);
        }
    }

    function renderBannerTurnoActivo() {
        const banner = document.getElementById("bannerTurnoActivo");
        if (!banner) return;

        const enCurso = misViajes.find(v => (v.estado || "").toUpperCase() === "EN CURSO");
        const programados = misViajes
            .filter(v => (v.estado || "").toUpperCase() === "PROGRAMADO")
            .sort((a, b) => `${a.fechaSalida} ${a.horaSalida}`.localeCompare(`${b.fechaSalida} ${b.horaSalida}`));
        const activo = enCurso || programados[0];

        if (!activo) {
            banner.innerHTML = `
                <div class="alert alert-light border shadow-sm d-flex align-items-center justify-content-between rounded-4">
                    <div><i class="bi bi-check-circle text-success me-2"></i><strong>Sin turnos activos pendientes.</strong> Consulta tu Hoja de Ruta para ver tu historial.</div>
                </div>`;
            return;
        }

        const esEnCurso = (activo.estado || "").toUpperCase() === "EN CURSO";
        banner.innerHTML = `
            <div class="card border-0 shadow-sm rounded-4 overflow-hidden">
                <div class="card-body p-3 px-4 d-flex flex-wrap align-items-center justify-content-between gap-3 bg-white">
                    <div>
                        <span class="badge ${esEnCurso ? "bg-primary" : "bg-warning text-dark"} mb-1">
                            ${esEnCurso ? "● EN RUTA AHORA" : "PRÓXIMO TURNO ASIGNADO"}
                        </span>
                        <h5 class="fw-bold mb-0">${esc(activo.origen)} <i class="bi bi-arrow-right text-danger"></i> ${esc(activo.destino)}</h5>
                        <small class="text-muted">
                            <i class="bi bi-calendar3"></i> ${esc(activo.fechaSalida)} · <strong>${esc((activo.horaSalida || "").substring(0, 5))} hrs</strong> ·
                            <i class="bi bi-bus-front"></i> Bus: <strong>${esc(activo.placaBus || "Sin asignar")}</strong>
                        </small>
                    </div>
                    <div class="d-flex gap-2">
                        <button type="button" class="btn btn-sm btn-outline-success fw-semibold" onclick="abrirValidarPasajeros(${activo.id})">
                            <i class="bi bi-person-check"></i> Ver Pasajeros
                        </button>
                        ${esEnCurso
                            ? `<button type="button" class="btn btn-sm btn-success fw-bold" onclick="cambiarEstado(${activo.id}, 'FINALIZADO')"><i class="bi bi-stop-circle"></i> Finalizar Viaje</button>`
                            : `<button type="button" class="btn btn-sm btn-danger fw-bold" onclick="cambiarEstado(${activo.id}, 'EN CURSO')"><i class="bi bi-play-circle"></i> Iniciar Viaje</button>`
                        }
                    </div>
                </div>
            </div>`;
    }

    // =========================================================
    // 1 y 2. HOJA DE RUTA vs REGISTRO DE VIAJE (Orden cronológico + Paginación)
    // =========================================================
    async function abrirTablaViajes(modo) {
        modoActual = modo;
        paginaActual = 1;
        cerrarTodosLosPaneles();
        seccionHojaRuta.style.display = "block";

        const filtroEstadoBox = document.getElementById("contenedorFiltroEstado");
        document.getElementById("filtroEstadoChofer").value = "";

        if (modo === "consultar") {
            tituloSeccion.innerHTML = '<i class="bi bi-map text-danger me-2"></i>Hoja de Ruta (Agenda e Historial)';
            columnaAccion.style.display = "none";
            filtroEstadoBox.style.display = "block";
        } else {
            tituloSeccion.innerHTML = '<i class="bi bi-clock-history text-info me-2"></i>Registro de Inicio / Fin (Turnos Activos)';
            columnaAccion.style.display = "";
            filtroEstadoBox.style.display = "none";
        }

        const resp = await fetch("/api/viajes/mi-hoja");
        if (resp.ok) misViajes = await resp.json();
        renderTablaViajes();
        seccionHojaRuta.scrollIntoView({ behavior: "smooth", block: "start" });
    }

    function ordenarViajesChofer(lista) {
        // Prioridad: EN CURSO -> PROGRAMADO (fechas próximas 7, 8, 9 primero) -> FINALIZADO/CANCELADO (recientes primero)
        const activos = lista
            .filter(v => ["EN CURSO", "PROGRAMADO"].includes((v.estado || "").toUpperCase()))
            .sort((a, b) => {
                const estA = (a.estado || "").toUpperCase() === "EN CURSO" ? 0 : 1;
                const estB = (b.estado || "").toUpperCase() === "EN CURSO" ? 0 : 1;
                if (estA !== estB) return estA - estB;
                return `${a.fechaSalida} ${a.horaSalida}`.localeCompare(`${b.fechaSalida} ${b.horaSalida}`);
            });

        const cerrados = lista
            .filter(v => !["EN CURSO", "PROGRAMADO"].includes((v.estado || "").toUpperCase()))
            .sort((a, b) => `${b.fechaSalida} ${b.horaSalida}`.localeCompare(`${a.fechaSalida} ${a.horaSalida}`));

        return [...activos, ...cerrados];
    }

    function renderTablaViajes() {
        const estadoFiltro = (document.getElementById("filtroEstadoChofer")?.value || "").toUpperCase();
        let lista = [...misViajes];

        if (modoActual === "registro") {
            lista = lista.filter(v => ["PROGRAMADO", "EN CURSO"].includes((v.estado || "").toUpperCase()));
        } else if (estadoFiltro) {
            lista = lista.filter(v => (v.estado || "").toUpperCase() === estadoFiltro);
        }

        lista = ordenarViajesChofer(lista);

        const totalRegistros = lista.length;
        const totalPaginas = Math.max(1, Math.ceil(totalRegistros / POR_PAGINA));
        if (paginaActual > totalPaginas) paginaActual = totalPaginas;

        const inicio = (paginaActual - 1) * POR_PAGINA;
        const paginaItems = lista.slice(inicio, inicio + POR_PAGINA);

        tablaViajes.innerHTML = "";
        const columnas = modoActual === "registro" ? 5 : 4;

        if (!paginaItems.length) {
            tablaViajes.innerHTML = `<tr><td colspan="${columnas}" class="text-muted py-4">No hay viajes en este estado.</td></tr>`;
            document.getElementById("paginacionChofer").innerHTML = "";
            return;
        }

        paginaItems.forEach(viaje => {
            const est = (viaje.estado || "").toUpperCase();
            const badgeColor = est === "EN CURSO" ? "bg-primary"
                : est === "FINALIZADO" ? "bg-success"
                : est === "CANCELADO" ? "bg-danger"
                : "bg-secondary";

            let tdAccion = "";
            if (modoActual === "registro") {
                if (est === "PROGRAMADO") {
                    tdAccion = `<td><button type="button" class="btn btn-sm btn-danger w-100 fw-semibold" onclick="cambiarEstado(${viaje.id}, 'EN CURSO')"><i class="bi bi-play-circle"></i> Iniciar Viaje</button></td>`;
                } else if (est === "EN CURSO") {
                    tdAccion = `<td><button type="button" class="btn btn-sm btn-success w-100 fw-semibold" onclick="cambiarEstado(${viaje.id}, 'FINALIZADO')"><i class="bi bi-stop-circle"></i> Finalizar Viaje</button></td>`;
                }
            }

            tablaViajes.insertAdjacentHTML("beforeend", `
                <tr>
                    <td class="fw-bold">${esc(viaje.origen)} → ${esc(viaje.destino)}</td>
                    <td>${esc(viaje.fechaSalida)}<br><small class="text-muted">${esc((viaje.horaSalida || "").substring(0, 5))} hrs</small></td>
                    <td><span class="badge bg-light text-dark border">${esc(viaje.placaBus || "Sin asignar")}</span></td>
                    <td><span class="badge ${badgeColor} p-2">${esc(est)}</span></td>
                    ${tdAccion}
                </tr>`);
        });

        renderPaginacionChofer(totalPaginas, totalRegistros);
    }

    function renderPaginacionChofer(totalPaginas, totalRegistros) {
        const cont = document.getElementById("paginacionChofer");
        if (totalRegistros <= POR_PAGINA) {
            cont.innerHTML = `<span class="text-muted small">Mostrando ${totalRegistros} registro(s)</span>`;
            return;
        }
        cont.innerHTML = `
            <button type="button" class="btn btn-sm btn-outline-secondary" ${paginaActual <= 1 ? "disabled" : ""} id="btnPagPrev">
                ← Anterior
            </button>
            <span class="small text-muted fw-semibold">Página ${paginaActual} de ${totalPaginas} (${totalRegistros} registros)</span>
            <button type="button" class="btn btn-sm btn-outline-secondary" ${paginaActual >= totalPaginas ? "disabled" : ""} id="btnPagNext">
                Siguiente →
            </button>`;

        document.getElementById("btnPagPrev")?.addEventListener("click", () => {
            if (paginaActual > 1) { paginaActual--; renderTablaViajes(); }
        });
        document.getElementById("btnPagNext")?.addEventListener("click", () => {
            if (paginaActual < totalPaginas) { paginaActual++; renderTablaViajes(); }
        });
    }

    window.cambiarEstado = async function (id, estado) {
        if (!confirm(`¿Confirmas marcar el viaje #${id} como ${estado}?`)) return;
        try {
            const respuesta = await fetch(`/api/viajes/mi-hoja/${id}/estado`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json", "X-XSRF-TOKEN": await obtenerCsrf() },
                body: JSON.stringify({ estado })
            });
            if (!respuesta.ok) {
                mostrarMensaje(await textoDeError(respuesta), true);
                return;
            }
            mostrarMensaje(`Viaje marcado como ${estado} correctamente.`);
            const resp = await fetch("/api/viajes/mi-hoja");
            if (resp.ok) misViajes = await resp.json();
            renderBannerTurnoActivo();
            if (seccionHojaRuta.style.display !== "none") renderTablaViajes();
        } catch (e) {
            mostrarMensaje("Error de conexión con el servidor.", true);
        }
    };

    function obtenerTurnosDeHoyOEnCurso() {
        const hoyObj = new Date();
        const hoyStr = `${hoyObj.getFullYear()}-${String(hoyObj.getMonth() + 1).padStart(2, "0")}-${String(hoyObj.getDate()).padStart(2, "0")}`;

        return ordenarViajesChofer(
            misViajes.filter(v => {
                const est = (v.estado || "").toUpperCase();
                if (est === "EN CURSO") return true;
                return est === "PROGRAMADO" && v.fechaSalida === hoyStr;
            })
        );
    }

    // =========================================================
    // 3. VALIDAR PASAJEROS (Solo turno EN CURSO o turnos de HOY)
    // =========================================================
    window.abrirValidarPasajeros = async function (idPreseleccionado) {
        cerrarTodosLosPaneles();
        panelPasajeros.style.display = "block";

        const turnosHoy = obtenerTurnosDeHoyOEnCurso();
        const contenedor = document.getElementById("listaPasajeros");

        if (!turnosHoy.length) {
            contenedor.innerHTML = '<div class="alert alert-secondary mb-0">No tienes turnos en curso ni programados para el día de hoy.</div>';
            panelPasajeros.scrollIntoView({ behavior: "smooth", block: "start" });
            return;
        }

        contenedor.innerHTML = `
            <div class="mb-3">
                <label class="form-label fw-semibold">Turno de hoy en embarque</label>
                <select class="form-select" id="viajePasajeros"></select>
            </div>
            <div class="alert alert-light border small py-2 mb-3">
                <i class="bi bi-info-circle text-primary me-1"></i> Los asientos de pasajeros marcados como <strong>No abordó</strong> permanecen bloqueados durante el viaje por si abordan en ruta.
            </div>
            <div id="listaPasajerosViaje"></div>`;

        const select = document.getElementById("viajePasajeros");
        turnosHoy.forEach(v => {
            const hora = (v.horaSalida || "").substring(0, 5);
            select.insertAdjacentHTML("beforeend",
                `<option value="${v.id}">Viaje #${v.id} · ${esc(v.origen)} → ${esc(v.destino)} · ${esc(v.fechaSalida)} (${hora} hrs) · Bus ${esc(v.placaBus || "-")}</option>`);
        });

        if (idPreseleccionado && turnosHoy.some(v => String(v.id) === String(idPreseleccionado))) {
            select.value = String(idPreseleccionado);
        }
        select.addEventListener("change", () => cargarListaPasajeros(select.value));
        cargarListaPasajeros(select.value);
        panelPasajeros.scrollIntoView({ behavior: "smooth", block: "start" });
    };

    async function cargarListaPasajeros(idViaje) {
        const contenedor = document.getElementById("listaPasajerosViaje");
        contenedor.innerHTML = '<div class="text-muted small">Cargando manifiesto de pasajeros...</div>';

        const respuesta = await fetch(`/api/viajes/${idViaje}/pasajeros`);
        const pasajeros = respuesta.ok ? await respuesta.json() : [];

        if (!pasajeros.length) {
            contenedor.innerHTML = '<div class="alert alert-secondary mb-0">Aún no hay pasajeros con boleto pagado para este turno.</div>';
            return;
        }

        contenedor.innerHTML = pasajeros.map(p => {
            const abordo = p.estadoAbordaje === "ABORDADO";
            return `
            <div class="d-flex flex-wrap justify-content-between align-items-center border-bottom py-2 gap-2">
                <div>
                    <span class="badge bg-dark me-2">Asiento #${p.numeroAsiento}</span>
                    <strong>${esc(p.nombrePasajero)}</strong>
                    <div class="small text-muted">Ticket: <span class="font-monospace">${esc(p.comprobante)}</span> · Estado: <strong>${esc(p.estadoAbordaje)}</strong></div>
                </div>
                <div class="btn-group btn-group-sm">
                    <button type="button" class="btn ${abordo ? "btn-success" : "btn-outline-success"}" onclick="marcarAbordaje(${p.id}, 'ABORDADO')">
                        <i class="bi bi-check-lg"></i> Abordó
                    </button>
                    <button type="button" class="btn ${!abordo ? "btn-secondary" : "btn-outline-secondary"}" onclick="marcarAbordaje(${p.id}, 'NO ABORDADO')">
                        No abordó
                    </button>
                </div>
            </div>`;
        }).join("");
    }

    window.marcarAbordaje = async function (idReserva, estado) {
        const respuesta = await fetch(`/api/reservas/${idReserva}/abordaje`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json", "X-XSRF-TOKEN": await obtenerCsrf() },
            body: JSON.stringify({ estado })
        });
        if (respuesta.ok) {
            mostrarMensaje(`Pasajero marcado como ${estado}.`);
        }
        const select = document.getElementById("viajePasajeros");
        if (select) cargarListaPasajeros(select.value);
    };

    // =========================================================
    // 4. ENCOMIENDAS EN RUTA
    // =========================================================
    async function abrirEncomiendasChofer() {
        cerrarTodosLosPaneles();
        panelEncomiendas.style.display = "block";
        panelEncomiendas.scrollIntoView({ behavior: "smooth", block: "start" });

        const contenedor = document.getElementById("listaEncomiendasChofer");
        contenedor.innerHTML = '<div class="text-muted small">Cargando encomiendas asignadas...</div>';

        const idsMisViajes = new Set(misViajes.map(v => Number(v.id)));
        const resp = await fetch("/api/encomiendas");
        const todas = resp.ok ? await resp.json() : [];
        const mias = todas.filter(e => e.idViaje && idsMisViajes.has(Number(e.idViaje)));

        if (!mias.length) {
            contenedor.innerHTML = '<div class="alert alert-secondary mb-0">No tienes encomiendas asignadas en tus viajes actualmente.</div>';
            return;
        }

        contenedor.innerHTML = `
            <div class="table-responsive">
                <table class="table table-hover align-middle small">
                    <thead class="table-light">
                        <tr>
                            <th>Código</th>
                            <th>Viaje / Ruta</th>
                            <th>Destinatario</th>
                            <th>Descripción / Peso</th>
                            <th>Estado</th>
                            <th>Acción</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${mias.map(e => {
                            const viaje = misViajes.find(v => Number(v.id) === Number(e.idViaje));
                            const entregado = (e.estado || "").toUpperCase() === "ENTREGADO";
                            return `
                            <tr>
                                <td class="font-monospace fw-bold">ENC-${e.id}</td>
                                <td>${viaje ? `${esc(viaje.origen)} → ${esc(viaje.destino)}<br><small class="text-muted">${esc(viaje.fechaSalida)}</small>` : `Viaje #${e.idViaje}`}</td>
                                <td><strong>${esc(e.destinatario)}</strong><br><small class="text-muted">Tel: ${esc(e.telefonoDestinatario || "-")}</small></td>
                                <td>${esc(e.descripcion || "Paquete")}<br><small class="text-muted">${e.pesoKg} kg</small></td>
                                <td><span class="badge ${entregado ? "bg-success" : "bg-warning text-dark"}">${esc(e.estado)}</span></td>
                                <td>
                                    ${entregado
                                        ? '<span class="text-success fw-semibold"><i class="bi bi-check2-all"></i> Entregado</span>'
                                        : `<button type="button" class="btn btn-sm btn-success" onclick="entregarEncomiendaChofer(${e.id})">Marcar Entregado</button>`}
                                </td>
                            </tr>`;
                        }).join("")}
                    </tbody>
                </table>
            </div>`;
    }

    window.entregarEncomiendaChofer = async function (id) {
        if (!confirm("¿Confirmas la entrega de esta encomienda en destino?")) return;
        const resp = await fetch(`/api/encomiendas/${id}/entregar`, {
            method: "PATCH",
            headers: { "X-XSRF-TOKEN": await obtenerCsrf() }
        });
        if (resp.ok) {
            mostrarMensaje("Encomienda marcada como ENTREGADO.");
            abrirEncomiendasChofer();
        } else {
            mostrarMensaje(await textoDeError(resp), true);
        }
    };

    // =========================================================
    // 5. REPORTAR INCIDENCIA (Solo turno EN CURSO o turnos de HOY)
    // =========================================================
    function abrirReportarIncidencia() {
        cerrarTodosLosPaneles();
        panelIncidencias.style.display = "block";

        const turnosHoy = obtenerTurnosDeHoyOEnCurso();
        const select = document.getElementById("incidenciaViaje");
        select.innerHTML = turnosHoy.length
            ? turnosHoy.map(v => `<option value="${v.id}">Viaje #${v.id} · ${esc(v.origen)} → ${esc(v.destino)} · ${esc(v.fechaSalida)} (${(v.horaSalida || "").substring(0, 5)} hrs) · Bus ${esc(v.placaBus || "-")}</option>`).join("")
            : '<option value="">No tienes turnos en curso o programados para hoy</option>';

        document.getElementById("avisoIncidencia").style.display = "none";
        panelIncidencias.scrollIntoView({ behavior: "smooth", block: "start" });
    }

    async function guardarIncidencia() {
        const aviso = document.getElementById("avisoIncidencia");
        const idViaje = Number(document.getElementById("incidenciaViaje").value);
        const tipo = document.getElementById("tipoIncidencia").value;
        const auxilio = document.getElementById("checkRequiereAuxilio").checked;
        const desc = document.getElementById("descripcionIncidencia").value.trim();

        if (!idViaje || !desc) {
            aviso.className = "alert alert-danger";
            aviso.textContent = "Selecciona un turno activo y describe la incidencia.";
            aviso.style.display = "block";
            return;
        }

        const descripcionFinal = auxilio
            ? `[URGENTE - REQUIERE BUS DE AUXILIO / TRANSBORDO] ${desc}`
            : desc;

        const respuesta = await fetch("/api/incidencias", {
            method: "POST",
            headers: { "Content-Type": "application/json", "X-XSRF-TOKEN": await obtenerCsrf() },
            body: JSON.stringify({ idViaje, tipo, descripcion: descripcionFinal })
        });

        if (respuesta.ok) {
            aviso.className = "alert alert-success";
            aviso.textContent = auxilio
                ? "Reporte enviado con alerta de AUXILIO. Central ha sido notificada para enviar una unidad de transbordo."
                : "Reporte de incidencia registrado correctamente.";
            aviso.style.display = "block";
            document.getElementById("descripcionIncidencia").value = "";
            document.getElementById("checkRequiereAuxilio").checked = false;
        } else {
            aviso.className = "alert alert-danger";
            aviso.textContent = await textoDeError(respuesta);
            aviso.style.display = "block";
        }
    }

    document.getElementById("btnSalir")?.addEventListener("click", async () => {
        try {
            await fetch("/api/auth/logout", { method: "POST", headers: { "X-XSRF-TOKEN": await obtenerCsrf() } });
        } finally {
            window.location.assign("/login.html");
        }
    });

    inicializarPortal();
});