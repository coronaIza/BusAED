const mensaje = document.getElementById("mensaje");
let viajes = [];
let usuarioActual = null;
let busquedaRealizada = false;

let gruposPendientesActuales = {};
let grupoEnPago = null;
let intervaloContador = null;
let ticketsCargados = {};
const MINUTOS_EXPIRACION = 15;

function esc(valor) {
  const d = document.createElement("div");
  d.textContent = valor == null ? "" : String(valor);
  return d.innerHTML;
}

// Temporizador de Alerts
let temporizadorMensaje = null;

function mostrarMensaje(texto, tipo = "info", duracionMs = 4000) {
  if (temporizadorMensaje) clearTimeout(temporizadorMensaje);
  mensaje.className = `alert alert-${tipo}`;
  mensaje.textContent = texto;
  mensaje.classList.remove("d-none");

  if (duracionMs > 0) {
    temporizadorMensaje = setTimeout(() => {
      mensaje.classList.add("d-none");
    }, duracionMs);
  }
}

async function csrf() {
  const respuesta = await fetch("/api/auth/csrf");
  if (!respuesta.ok) throw new Error("No se pudo validar la sesión");
  return (await respuesta.json()).token;
}

async function cargarUsuario() {
  const respuesta = await fetch("/api/auth/me");
  if (respuesta.ok) {
    const usuario = await respuesta.json();
    usuarioActual = usuario;
    document.getElementById("saludo").textContent = `Hola, ${usuario.nombre}`;
  }
}

async function cargarViajes() {
  const respuesta = await fetch("/api/viajes");
  if (!respuesta.ok) throw new Error("No se pudieron cargar los viajes");
  viajes = await respuesta.json();
  llenarSugerenciasCiudades();
  mostrarEstadoInicial();
}

function llenarSugerenciasCiudades() {
  const programados = viajes.filter(v => (v.estado || "").toUpperCase() === "PROGRAMADO");
  const origenes = [...new Set(programados.map(v => v.origen).filter(Boolean))].sort();
  const destinos = [...new Set(programados.map(v => v.destino).filter(Boolean))].sort();

  const dlOrigen = document.getElementById("listaOrigenes");
  const dlDestino = document.getElementById("listaDestinos");
  if (dlOrigen) dlOrigen.innerHTML = origenes.map(c => `<option value="${esc(c)}">`).join("");
  if (dlDestino) dlDestino.innerHTML = destinos.map(c => `<option value="${esc(c)}">`).join("");
}

function mostrarEstadoInicial() {
  document.getElementById("barraFiltrosResultados").classList.add("d-none");
  document.getElementById("tarjetasViajes").innerHTML = `
    <div class="text-center py-5 bg-white rounded-4 border">
      <i class="bi bi-compass text-danger fs-1"></i>
      <h5 class="mt-3 mb-1">¿A dónde viajamos hoy?</h5>
      <p class="text-muted mb-0">Selecciona tu <strong>Origen</strong>, <strong>Destino</strong> y <strong>Fecha de salida</strong> para ver los pasajes disponibles.</p>
    </div>`;
}

function mostrarCargandoBusqueda() {
  document.getElementById("barraFiltrosResultados").classList.add("d-none");
  document.getElementById("tarjetasViajes").innerHTML = `
    <div class="yl-loading-state shadow-sm">
      <div class="yl-loading-scene">
        <svg class="yl-loading-bus" viewBox="0 0 140 60" fill="none" xmlns="http://www.w3.org/2000/svg">
          <rect x="8" y="10" width="120" height="36" rx="10" fill="#1f2937"/>
          <path d="M18 16H116C120 16 123 19 123 23V29H18V16Z" fill="#f8f9fa"/>
          <rect x="8" y="31" width="120" height="7" fill="#dc3545"/>
          <circle cx="34" cy="48" r="8" fill="#111827" stroke="#ffffff" stroke-width="3"/>
          <circle cx="104" cy="48" r="8" fill="#111827" stroke="#ffffff" stroke-width="3"/>
          <rect x="118" y="34" width="10" height="4" rx="2" fill="#ffc107"/>
        </svg>
        <div class="yl-loading-road"></div>
      </div>
      <p class="text-muted fw-semibold mb-0">Por favor espera, esto puede demorar un poco...</p>
    </div>`;
}

async function disponibilidad(id) {
  const respuesta = await fetch(`/api/reservas/viaje/${id}/disponibilidad`);
  return respuesta.ok ? respuesta.json() : { cantidadDisponibles: 0 };
}

async function renderViajes() {
  if (!busquedaRealizada) return;

  const contenedor = document.getElementById("tarjetasViajes");
  const barraFiltros = document.getElementById("barraFiltrosResultados");
  const resumen = document.getElementById("resumenBusqueda");
  const btnBuscar = document.getElementById("btnBuscarViajes");
  const textoBtnOriginal = btnBuscar.innerHTML;

  const origen = document.getElementById("buscarOrigen").value.trim().toLowerCase();
  const destino = document.getElementById("buscarDestino").value.trim().toLowerCase();
  const fecha = document.getElementById("buscarFecha").value;
  const horario = document.getElementById("filtroHorario").value;
  const orden = document.getElementById("filtroPrecio").value;

  btnBuscar.disabled = true;
  btnBuscar.innerHTML = `<span class="spinner-border spinner-border-sm" role="status" aria-hidden="true"></span>`;
  mostrarCargandoBusqueda();

  try {
    let lista = viajes.filter(v =>
      (v.estado || "").toUpperCase() === "PROGRAMADO" &&
      (v.origen || "").toLowerCase().includes(origen) &&
      (v.destino || "").toLowerCase().includes(destino) &&
      v.fechaSalida === fecha
    );

    lista = lista.filter(v => {
      const hora = Number((v.horaSalida || "0:0").split(":")[0]);
      return !horario ||
        (horario === "mañana" && hora < 12) ||
        (horario === "tarde" && hora >= 12 && hora < 18) ||
        (horario === "noche" && hora >= 18);
    });

    if (orden === "hora") {
      lista.sort((a, b) => (a.horaSalida || "").localeCompare(b.horaSalida || ""));
    } else if (orden === "asc") {
      lista.sort((a, b) => Number(a.precio || 0) - Number(b.precio || 0));
    } else if (orden === "desc") {
      lista.sort((a, b) => Number(b.precio || 0) - Number(a.precio || 0));
    } else if (orden === "rapido") {
      lista.sort((a, b) => Number(a.duracionHoras || 999) - Number(b.duracionHoras || 999));
    }

    const [cuposLista] = await Promise.all([
      Promise.all(lista.map(v => disponibilidad(v.id))),
      new Promise(r => setTimeout(r, 350))
    ]);

    contenedor.innerHTML = "";

    if (!lista.length) {
      barraFiltros.classList.add("d-none");
      contenedor.innerHTML = `
        <div class="yl-empty-state shadow-sm">
          <div class="yl-empty-icon"><i class="bi bi-x-circle"></i></div>
          <h5 class="fw-bold text-dark mb-2">¡Lo sentimos!</h5>
          <p class="text-muted mb-2">Este servicio no está disponible en la fecha que seleccionaste. Por favor intenta con otra fecha.</p>
          <button type="button" id="btnExplorarOtrasRutas" class="yl-empty-bubble">¡Intenta explorando otras rutas!</button>
        </div>`;

      document.getElementById("btnExplorarOtrasRutas").addEventListener("click", () => {
        document.getElementById("buscarFecha").value = "";
        document.getElementById("buscarOrigen").focus();
        document.getElementById("formBuscarViajes").scrollIntoView({ behavior: "smooth", block: "center" });
      });
      return;
    }

    barraFiltros.classList.remove("d-none");
    resumen.textContent = `${lista.length} viaje(s) encontrado(s) para el ${fecha}`;

    lista.forEach((viaje, idx) => {
      const cupos = (cuposLista[idx] && cuposLista[idx].cantidadDisponibles) || 0;
      const horaCorta = (viaje.horaSalida || "-").substring(0, 5);

      const card = document.createElement("div");
      card.className = "yl-trip-row shadow-sm";
      card.innerHTML = `
        <div>
          <span class="badge bg-danger-subtle text-danger mb-2">YALEMZ · Servicio Directo</span>
          <h5 class="mb-1 fw-bold">${esc(viaje.origen)} <i class="bi bi-arrow-right text-danger"></i> ${esc(viaje.destino)}</h5>
          <small class="text-muted"><i class="bi bi-people"></i> ${cupos} asientos restantes</small>
        </div>
        <div>
          <div class="text-muted small">Salida</div>
          <div class="fs-5 fw-bold">${esc(horaCorta)} hrs</div>
          <div class="small text-muted">${esc(viaje.fechaSalida)}</div>
        </div>
        <div>
          <div class="text-muted small">Duración aprox.</div>
          <div class="fw-semibold"><i class="bi bi-clock"></i> ${esc(viaje.duracionHoras || "-")} horas</div>
        </div>
        <div class="text-md-end">
          <div class="text-muted small">Desde</div>
          <div class="fs-4 fw-bold text-danger mb-2">S/ ${Number(viaje.precio || 0).toFixed(2)}</div>
          <a class="btn btn-danger px-4 ${cupos === 0 ? "disabled" : ""}" href="/reservas.html?viaje=${viaje.id}">
            ${cupos === 0 ? "Agotado" : "Reservar"}
          </a>
        </div>`;
      contenedor.appendChild(card);
    });
  } finally {
    btnBuscar.disabled = false;
    btnBuscar.innerHTML = textoBtnOriginal;
  }
}

function activarTab(nombre) {
  document.querySelectorAll("[data-tab]").forEach(b => b.classList.toggle("active", b.dataset.tab === nombre));
  ["disponibles", "reservas", "historial", "comprobantes"].forEach(p =>
    document.getElementById(`panel-${p}`).classList.toggle("d-none", p !== nombre)
  );

  if (nombre === "reservas") cargarMisReservasPasajero();
  if (nombre === "historial") cargarHistorialPasajero();
  if (nombre === "comprobantes") cargarComprobantesPasajero();
}

document.querySelectorAll("[data-tab]").forEach(b => b.addEventListener("click", () => activarTab(b.dataset.tab)));

document.getElementById("formBuscarViajes").addEventListener("submit", (e) => {
  e.preventDefault();
  busquedaRealizada = true;
  renderViajes();
});

["filtroHorario", "filtroPrecio"].forEach(id =>
  document.getElementById(id).addEventListener("change", renderViajes)
);

document.getElementById("btnSalir").addEventListener("click", async () => {
  try {
    await fetch("/api/auth/logout", { method: "POST", headers: { "X-XSRF-TOKEN": await csrf() } });
    location.assign("/login.html");
  } catch (error) { mostrarMensaje(error.message, "danger"); }
});

const hoy = new Date();
const fechaMinima = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, "0")}-${String(hoy.getDate()).padStart(2, "0")}`;
const inputFecha = document.getElementById("buscarFecha");
if (inputFecha) inputFecha.min = fechaMinima;

function datosViaje(idViaje) {
  const viaje = viajes.find(v => String(v.id) === String(idViaje));
  return {
    ruta: viaje ? `${viaje.origen} → ${viaje.destino}` : `Viaje #${idViaje}`,
    salida: viaje ? `${viaje.fechaSalida || "-"} · ${(viaje.horaSalida || "-").substring(0, 5)}` : "Por confirmar",
    precio: viaje ? Number(viaje.precio || 0) : 0
  };
}

function agruparCompras(listaVentas) {
  const ordenadas = [...listaVentas].sort((a, b) =>
    String(a.fechaVenta || "").localeCompare(String(b.fechaVenta || ""))
  );
  const grupos = [];

  ordenadas.forEach(v => {
    const t = v.fechaVenta ? new Date(v.fechaVenta).getTime() : 0;
    const ultimo = grupos[grupos.length - 1];
    if (
      ultimo &&
      String(ultimo.idViaje) === String(v.idViaje) &&
      Math.abs(t - ultimo.timestamp) <= 120000
    ) {
      ultimo.items.push(v);
      ultimo.total += Number(v.total || 0);
    } else {
      grupos.push({
        clave: `GRP-${v.id}`,
        idViaje: v.idViaje,
        fechaVenta: v.fechaVenta,
        timestamp: t,
        items: [v],
        total: Number(v.total || 0)
      });
    }
  });
  return grupos.reverse();
}

// =========================================================
// LIBERACIÓN REAL DE ASIENTOS (usa DELETE /api/reservas/{id})
// =========================================================
async function anularVentasDeGrupo(items, token) {
  for (const v of items) {
    const idTarget = v.idReserva || v.id;
    const resp = await fetch(`/api/reservas/${idTarget}`, {
      method: "DELETE",
      headers: { "X-XSRF-TOKEN": token }
    });
    if (!resp.ok && resp.status !== 204 && resp.status !== 404) {
      const err = await resp.json().catch(() => ({}));
      throw new Error(err.error || "No se pudo liberar el asiento");
    }
  }
}

// =========================================================
// PESTAÑA 2: MIS RESERVAS (Agrupadas + Contador 15 min)
// =========================================================
async function cargarMisReservasPasajero() {
  const contenedor = document.getElementById("panel-reservas");
  if (!contenedor) return;
  if (intervaloContador) clearInterval(intervaloContador);

  try {
    contenedor.innerHTML = '<div class="alert alert-info">Cargando tus reservas pendientes...</div>';
    if (!viajes.length) {
      const respV = await fetch("/api/viajes");
      if (respV.ok) viajes = await respV.json();
    }

    const respVentas = await fetch("/api/ventas/mis-comprobantes");
    const ventas = respVentas.ok ? await respVentas.json() : [];
    const pendientes = ventas.filter(v => ["PENDIENTE", "RESERVADO"].includes((v.estado || "").toUpperCase()));

    const ahora = Date.now();
    const vigentes = [];
    const expiradas = [];

    pendientes.forEach(v => {
      const creado = v.fechaVenta ? new Date(v.fechaVenta).getTime() : ahora;
      if (ahora - creado >= MINUTOS_EXPIRACION * 60 * 1000) {
        expiradas.push(v);
      } else {
        vigentes.push(v);
      }
    });

    if (expiradas.length) {
      const token = await csrf();
      await anularVentasDeGrupo(expiradas, token);
    }

    if (!vigentes.length) {
      contenedor.innerHTML = `
        <div class="text-center py-5 bg-white rounded-4 border">
          <i class="bi bi-ticket-detailed text-muted fs-1"></i>
          <h5 class="mt-3 mb-1">No tienes reservas pendientes de pago</h5>
          <p class="text-muted mb-3">Cuando reserves asientos en un bus aparecerán aquí agrupados para que puedas pagarlos.</p>
          <button class="btn btn-danger px-4" onclick="activarTab('disponibles')">Buscar pasajes</button>
        </div>`;
      return;
    }

    const grupos = agruparCompras(vigentes);
    gruposPendientesActuales = {};
    grupos.forEach(g => { gruposPendientesActuales[g.clave] = g; });

    let html = '<div class="row g-4">';
    grupos.forEach(g => {
      const viaje = datosViaje(g.idViaje);
      const expiraEn = g.timestamp + MINUTOS_EXPIRACION * 60 * 1000;

      const filasPasajeros = g.items.map(item => `
        <div class="py-2 border-bottom small">
          <div class="d-flex justify-content-between align-items-center gap-2">
            <span class="text-break"><strong>Pasajero:</strong> ${esc(item.nombreCliente || "Pasajero")}</span>
            <span class="badge bg-dark flex-shrink-0">Asiento #${item.numeroAsiento}</span>
          </div>
          <div class="d-flex justify-content-between text-muted mt-1">
            <span>Viaje: #${g.idViaje}</span>
            <span>Precio asiento: <strong>S/ ${Number(item.total || 0).toFixed(2)}</strong></span>
          </div>
        </div>
      `).join("");

      html += `
        <div class="col-md-6" id="card-${g.clave}">
          <div class="card border-0 shadow-sm h-100 rounded-4 overflow-hidden">
            <div class="card-header bg-warning text-dark d-flex justify-content-between align-items-center py-3">
              <div>
                <div class="fw-bold">${esc(viaje.ruta)}</div>
                <div class="small">${esc(viaje.salida)} hrs</div>
              </div>
              <span class="badge bg-dark text-warning fs-6 font-monospace contador-expira"
                    data-expira="${expiraEn}" data-clave="${g.clave}">15:00</span>
            </div>
            <div class="card-body d-flex flex-column justify-content-between">
              <div>
                <div class="small text-danger fw-semibold mb-2">
                  <i class="bi bi-hourglass-split"></i> Tiempo restante para pagar antes de liberar asientos
                </div>
                ${filasPasajeros}
              </div>
              <div class="mt-3 pt-2">
                <div class="d-flex justify-content-between align-items-center mb-3">
                  <span class="text-muted fw-semibold">Total (${g.items.length} asiento/s):</span>
                  <span class="text-danger fw-bold fs-4">S/ ${g.total.toFixed(2)}</span>
                </div>
                <div class="d-flex gap-2">
                  <button class="btn btn-danger flex-grow-1 fw-bold" onclick="abrirPasarelaPago('${g.clave}')">
                    <i class="bi bi-credit-card me-1"></i> Pagar Ahora
                  </button>
                  <button class="btn btn-outline-secondary" onclick="cancelarGrupoReserva('${g.clave}')" title="Cancelar reserva">
                    <i class="bi bi-trash"></i>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>`;
    });
    html += '</div>';
    contenedor.innerHTML = html;

    iniciarRelojExpiracion();
  } catch (err) {
    contenedor.innerHTML = `<div class="alert alert-danger">Error: ${esc(err.message)}</div>`;
  }
}

function iniciarRelojExpiracion() {
  const actualizar = async () => {
    const badges = document.querySelectorAll(".contador-expira");
    if (!badges.length) {
      clearInterval(intervaloContador);
      return;
    }
    for (const badge of badges) {
      const restanteMs = Number(badge.dataset.expira) - Date.now();
      if (restanteMs <= 0) {
        const clave = badge.dataset.clave;
        const grupo = gruposPendientesActuales[clave];
        if (grupo) {
          delete gruposPendientesActuales[clave];
          try {
            const token = await csrf();
            await anularVentasDeGrupo(grupo.items, token);
          } catch (_) {}
          document.getElementById(`card-${clave}`)?.remove();
          mostrarMensaje("Una reserva expiró por falta de pago y sus asientos fueron liberados.", "warning");
          if (Object.keys(gruposPendientesActuales).length === 0) {
            cargarMisReservasPasajero();
          }
        }
      } else {
        const min = Math.floor(restanteMs / 60000);
        const seg = Math.floor((restanteMs % 60000) / 1000);
        badge.textContent = `${String(min).padStart(2, "0")}:${String(seg).padStart(2, "0")}`;
      }
    }
  };
  actualizar();
  intervaloContador = setInterval(actualizar, 1000);
}

async function cancelarGrupoReserva(clave) {
  const grupo = gruposPendientesActuales[clave];
  if (!grupo || !confirm("¿Deseas cancelar esta reserva y liberar los asientos?")) return;

  try {
    const token = await csrf();
    await anularVentasDeGrupo(grupo.items, token);
    delete gruposPendientesActuales[clave];
    document.getElementById(`card-${clave}`)?.remove();
    mostrarMensaje("Reserva cancelada y asientos liberados correctamente.", "success");
    await cargarMisReservasPasajero();
  } catch (e) {
    mostrarMensaje(e.message || "No se pudo cancelar la reserva.", "danger");
  }
}

function abrirPasarelaPago(clave) {
  const grupo = gruposPendientesActuales[clave];
  if (!grupo) return;
  grupoEnPago = grupo;

  const viaje = datosViaje(grupo.idViaje);
  const asientosTxt = grupo.items.map(i => `#${i.numeroAsiento}`).join(", ");
  document.getElementById("resumenModalPago").innerHTML = `
    <div class="d-flex justify-content-between align-items-center">
      <div>
        <div class="fw-bold text-dark">${esc(viaje.ruta)}</div>
        <div class="small text-muted">${esc(viaje.salida)} hrs · Asientos: <strong>${asientosTxt}</strong></div>
      </div>
      <div class="fs-4 fw-bold text-danger">S/ ${grupo.total.toFixed(2)}</div>
    </div>`;

  const cip = "CIP-" + String(grupo.items[0].id).padStart(8, "0");
  document.getElementById("codigoCipTexto").textContent = cip;
  const datosQr = encodeURIComponent(`YALEMZ|${cip}|S/${grupo.total.toFixed(2)}`);
  document.getElementById("qrPagoEfectivo").src = `https://api.qrserver.com/v1/create-qr-code/?size=150x150&data=${datosQr}`;

  bootstrap.Modal.getOrCreateInstance(document.getElementById("modalPasarelaPago")).show();
}

document.querySelectorAll(".btn-confirmar-pago").forEach(btn => {
  btn.addEventListener("click", async () => {
    if (!grupoEnPago) return;
    const metodo = btn.dataset.metodo;

    if (metodo === "YAPE") {
      const cel = document.getElementById("yapeCelular").value.trim();
      const cod = document.getElementById("yapeCodigo").value.trim();
      if (!/^9\d{8}$/.test(cel)) {
        alert("Ingresa un número de celular Yape válido de 9 dígitos.");
        return;
      }
      if (!/^\d{6}$/.test(cod)) {
        alert("Ingresa el código de aprobación Yape de 6 dígitos.");
        return;
      }
    } else if (metodo === "TARJETA") {
      const num = document.getElementById("tarjetaNumero").value.replace(/\s+/g, "");
      const tit = document.getElementById("tarjetaTitular").value.trim();
      const exp = document.getElementById("tarjetaExp").value.trim();
      const cvv = document.getElementById("tarjetaCvv").value.trim();
      if (num.length < 15 || !tit || exp.length < 4 || cvv.length < 3) {
        alert("Completa todos los datos obligatorios de tu tarjeta.");
        return;
      }
    }

    const textoOriginal = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = `<span class="spinner-border spinner-border-sm me-2"></span>Procesando pago...`;

    try {
      const token = await csrf();
      await new Promise(r => setTimeout(r, 700));

      for (const item of grupoEnPago.items) {
        const resp = await fetch(`/api/ventas/${item.id}/pagar`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json", "X-XSRF-TOKEN": token }
        });
        if (!resp.ok) throw new Error("No se pudo confirmar uno de los asientos.");
      }

      bootstrap.Modal.getInstance(document.getElementById("modalPasarelaPago")).hide();
      mostrarMensaje("¡Asiento(s) reservado(s) y pagado(s) con éxito! Ya puedes ver tus tickets en Comprobantes.", "success");
      await cargarMisReservasPasajero();
    } catch (e) {
      alert(e.message || "Error al procesar el pago.");
    } finally {
      btn.disabled = false;
      btn.innerHTML = textoOriginal;
    }
  });
});

// =========================================================
// PESTAÑA 3: HISTORIAL (Solo viajes PAGADOS + acompañantes)
// =========================================================
async function cargarHistorialPasajero() {
  const contenedor = document.getElementById("panel-historial");
  if (!contenedor) return;
  try {
    contenedor.innerHTML = '<div class="alert alert-info">Cargando historial de viajes...</div>';
    if (!viajes.length) {
      const respV = await fetch("/api/viajes");
      if (respV.ok) viajes = await respV.json();
    }

    const respVentas = await fetch("/api/ventas/mis-comprobantes");
    const ventas = respVentas.ok ? await respVentas.json() : [];
    const pagadas = ventas.filter(v => ["PAGADO", "COMPLETADO"].includes((v.estado || "").toUpperCase()));

    if (!pagadas.length) {
      contenedor.innerHTML = '<div class="alert alert-secondary">Aún no tienes viajes pagados en tu historial.</div>';
      return;
    }

    const grupos = agruparCompras(pagadas);
    let html = '<div class="row g-4">';

    grupos.forEach(g => {
      const viaje = datosViaje(g.idViaje);
      const pasajerosLista = g.items.map(i =>
        `<li class="d-flex justify-content-between small py-1">
          <span><i class="bi bi-person-check text-success me-1"></i>${esc(i.nombreCliente || "Pasajero")}</span>
          <strong>Asiento #${i.numeroAsiento}</strong>
        </li>`
      ).join("");

      html += `
        <div class="col-md-6 col-lg-4">
          <div class="card border-0 shadow-sm h-100 rounded-4 overflow-hidden">
            <div class="card-header bg-dark text-white d-flex justify-content-between align-items-center">
              <span class="fw-bold">${esc(viaje.ruta)}</span>
              <span class="badge bg-success">PAGADO</span>
            </div>
            <div class="card-body d-flex flex-column justify-content-between">
              <div>
                <p class="small text-muted mb-2"><i class="bi bi-calendar3 text-danger me-1"></i>${esc(viaje.salida)} hrs</p>
                <div class="small fw-bold mb-1">Pasajeros (${g.items.length}):</div>
                <ul class="list-unstyled mb-3 border-top pt-2">${pasajerosLista}</ul>
              </div>
              <div class="d-flex justify-content-between align-items-center border-top pt-2">
                <span class="text-muted small">Monto total pagado:</span>
                <span class="text-success fw-bold fs-5">S/ ${g.total.toFixed(2)}</span>
              </div>
            </div>
          </div>
        </div>`;
    });

    html += '</div>';
    contenedor.innerHTML = html;
  } catch (err) {
    contenedor.innerHTML = `<div class="alert alert-danger">Error: ${esc(err.message)}</div>`;
  }
}

// =========================================================
// PESTAÑA 4: COMPROBANTES (Tickets individuales imprimibles)
// =========================================================
async function cargarComprobantesPasajero() {
  const contenedor = document.getElementById("panel-comprobantes");
  if (!contenedor) return;
  try {
    contenedor.innerHTML = '<div class="alert alert-info">Cargando tus tickets...</div>';
    if (!viajes.length) {
      const respV = await fetch("/api/viajes");
      if (respV.ok) viajes = await respV.json();
    }

    const respVentas = await fetch("/api/ventas/mis-comprobantes");
    const ventas = respVentas.ok ? await respVentas.json() : [];
    const pagadas = ventas
      .filter(v => ["PAGADO", "COMPLETADO"].includes((v.estado || "").toUpperCase()))
      .reverse();

    if (!pagadas.length) {
      contenedor.innerHTML = '<div class="alert alert-secondary">Aún no tienes tickets emitidos. Cuando pagues una reserva aparecerán aquí.</div>';
      return;
    }

    ticketsCargados = {};
    let html = '<div class="row g-3">';
    pagadas.forEach(v => {
      ticketsCargados[v.id] = v;
      const viaje = datosViaje(v.idViaje);
      html += `
        <div class="col-md-6 col-lg-4">
          <div class="card border-0 shadow-sm h-100 rounded-4">
            <div class="card-body">
              <div class="d-flex justify-content-between align-items-center mb-2">
                <span class="badge bg-danger-subtle text-danger font-monospace">${esc(v.comprobante || "CB-TICKET")}</span>
                <span class="badge bg-success">BOLETO VÁLIDO</span>
              </div>
              <h6 class="fw-bold mb-1">${esc(viaje.ruta)}</h6>
              <div class="small text-muted mb-2">${esc(viaje.salida)} hrs</div>
              <div class="small mb-1"><strong>Pasajero:</strong> ${esc(v.nombreCliente || "Pasajero")}</div>
              <div class="small mb-3"><strong>Asiento:</strong> #${v.numeroAsiento} · <strong>S/ ${Number(v.total || 0).toFixed(2)}</strong></div>
              <button class="btn btn-outline-dark btn-sm w-100 fw-semibold" onclick="verTicketAbordaje(${v.id})">
                <i class="bi bi-qr-code me-1"></i> Ver Ticket de Abordaje
              </button>
            </div>
          </div>
        </div>`;
    });
    html += '</div>';
    contenedor.innerHTML = html;
  } catch (err) {
    contenedor.innerHTML = `<div class="alert alert-danger">Error: ${esc(err.message)}</div>`;
  }
}

function verTicketAbordaje(idVenta) {
  const v = ticketsCargados[idVenta];
  if (!v) return;
  const viaje = datosViaje(v.idViaje);
  const qrData = encodeURIComponent(`YALEMZ|${v.comprobante}|VIAJE:${v.idViaje}|ASIENTO:${v.numeroAsiento}|${v.nombreCliente}`);

  document.getElementById("contenidoModalTicket").innerHTML = `
    <div class="border rounded-4 p-3 bg-light">
      <div class="d-flex justify-content-between align-items-center border-bottom pb-2 mb-3">
        <strong class="text-danger fs-5">YALEMZ</strong>
        <span class="font-monospace small fw-bold">${esc(v.comprobante)}</span>
      </div>
      <div class="text-center mb-3">
        <div class="fs-5 fw-bold">${esc(viaje.ruta)}</div>
        <div class="text-muted small">${esc(viaje.salida)} hrs</div>
      </div>
      <div class="row g-2 small bg-white p-3 rounded-3 border mb-3">
        <div class="col-8"><strong>Pasajero:</strong><br>${esc(v.nombreCliente || "Pasajero")}</div>
        <div class="col-4 text-end"><strong>Asiento:</strong><br><span class="fs-5 fw-bold text-danger">#${v.numeroAsiento}</span></div>
        <div class="col-6 mt-2"><strong>Viaje:</strong> #${v.idViaje}</div>
        <div class="col-6 mt-2 text-end"><strong>Importe:</strong> S/ ${Number(v.total || 0).toFixed(2)}</div>
      </div>
      <div class="text-center">
        <img src="https://api.qrserver.com/v1/create-qr-code/?size=140x140&data=${qrData}" alt="QR Abordaje" class="bg-white p-2 rounded border">
        <div class="small text-muted mt-1">Presenta este código QR al abordar el bus</div>
      </div>
    </div>`;

  bootstrap.Modal.getOrCreateInstance(document.getElementById("modalTicket")).show();
}

// Carga inicial y activación de pestaña por URL (?tab=reservas)
Promise.all([cargarUsuario(), cargarViajes()])
  .then(() => {
    const tabUrl = new URLSearchParams(location.search).get("tab");
    if (tabUrl && ["disponibles", "reservas", "historial", "comprobantes"].includes(tabUrl)) {
      activarTab(tabUrl);
    } else if (location.hash === "#comprobantes") {
      activarTab("comprobantes");
    }
  })
  .catch(error => mostrarMensaje(error.message, "danger"));