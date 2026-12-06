const mensaje = document.getElementById("mensaje");
let viajes = [];
let usuarioActual = null;

// [CAMBIO 1] Bandera para controlar que NO se muestren viajes hasta que el usuario presione "Buscar"
let busquedaRealizada = false;

// Escapa texto de usuarios (nombres, destinatarios...) antes de ponerlo dentro de innerHTML.
function esc(valor) {
  const d = document.createElement("div");
  d.textContent = valor == null ? "" : String(valor);
  return d.innerHTML;
}

function mostrarMensaje(texto, tipo = "info") {
  mensaje.className = `alert alert-${tipo}`;
  mensaje.textContent = texto;
  mensaje.classList.remove("d-none");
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

  // [CAMBIO 2] En lugar de llamar a renderViajes() al cargar la página,
  // llenamos el autocompletado de ciudades y mostramos el mensaje inicial de bienvenida.
  llenarSugerenciasCiudades();
  mostrarEstadoInicial();
}

// [CAMBIO 3] Nueva función: llena los <datalist> de Origen y Destino solo con viajes PROGRAMADOS
function llenarSugerenciasCiudades() {
  const programados = viajes.filter(v => (v.estado || "").toUpperCase() === "PROGRAMADO");
  const origenes = [...new Set(programados.map(v => v.origen).filter(Boolean))].sort();
  const destinos = [...new Set(programados.map(v => v.destino).filter(Boolean))].sort();

  const dlOrigen = document.getElementById("listaOrigenes");
  const dlDestino = document.getElementById("listaDestinos");
  if (dlOrigen) dlOrigen.innerHTML = origenes.map(c => `<option value="${esc(c)}">`).join("");
  if (dlDestino) dlDestino.innerHTML = destinos.map(c => `<option value="${esc(c)}">`).join("");
}

// [CAMBIO 4] Nueva función: oculta la barra de filtros secundarios y muestra el estado inicial vacío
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

  // Activar estado de carga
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

    // Consultamos la disponibilidad en paralelo y aseguramos un mínimo de 350ms para que la animación no parpadee
    const [cuposLista] = await Promise.all([
      Promise.all(lista.map(v => disponibilidad(v.id))),
      new Promise(r => setTimeout(r, 350))
    ]);

    contenedor.innerHTML = "";

    if (!lista.length) {
      barraFiltros.classList.add("d-none");
      contenedor.innerHTML = `
        <div class="yl-empty-state shadow-sm">
          <div class="yl-empty-icon">
            <i class="bi bi-x-circle"></i>
          </div>
          <h5 class="fw-bold text-dark mb-2">¡Lo sentimos!</h5>
          <p class="text-muted mb-2">
            Este servicio no está disponible en la fecha que seleccionaste. Por favor intenta con otra fecha.
          </p>
          <button type="button" id="btnExplorarOtrasRutas" class="yl-empty-bubble">
            ¡Intenta explorando otras rutas!
          </button>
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
      document.getElementById(`panel-${p}`).classList.toggle("d-none", p !== nombre));

  if (nombre === "reservas") cargarMisReservasPasajero();
  if (nombre === "historial") cargarHistorialPasajero();
  if (nombre === "comprobantes") cargarComprobantesPasajero();
}

document.querySelectorAll("[data-tab]").forEach(b => b.addEventListener("click", () => activarTab(b.dataset.tab)));

// [CAMBIO 11] La búsqueda ahora se dispara únicamente al enviar el formulario (botón "Buscar")
// en lugar de filtrar en cada tecla que se escribe.
document.getElementById("formBuscarViajes").addEventListener("submit", (e) => {
  e.preventDefault();
  busquedaRealizada = true;
  renderViajes();
});

// [CAMBIO 12] Los filtros secundarios (horario y orden) actualizan los resultados ya buscados
["filtroHorario", "filtroPrecio"].forEach(id =>
  document.getElementById(id).addEventListener("change", renderViajes)
);

document.getElementById("btnSalir").addEventListener("click", async () => {
  try {
    await fetch("/api/auth/logout", { method: "POST", headers: { "X-XSRF-TOKEN": await csrf() } });
    location.assign("/login.html");
  } catch (error) { mostrarMensaje(error.message, "danger"); }
});

// Bloquear fechas anteriores al día de hoy en el calendario de búsqueda
const hoy = new Date();
const fechaMinima = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, "0")}-${String(hoy.getDate()).padStart(2, "0")}`;
const inputFecha = document.getElementById("buscarFecha");
if (inputFecha) {
  inputFecha.min = fechaMinima;
}

Promise.all([cargarUsuario(), cargarViajes()]).catch(error => mostrarMensaje(error.message, "danger"));

// Datos del viaje de una reserva o venta: ruta y fecha/hora de salida.
function datosViaje(idViaje) {
  const viaje = viajes.find(v => String(v.id) === String(idViaje));
  return {
    ruta: viaje ? `${viaje.origen} → ${viaje.destino}` : `Viaje #${idViaje}`,
    salida: viaje ? `${viaje.fechaSalida || "-"} · ${(viaje.horaSalida || "-").substring(0, 5)}` : "Por confirmar",
    precio: viaje ? Number(viaje.precio || 0) : 0
  };
}

// Tarjeta de una reserva hecha en la pantalla "Reserva de pasajes".
function tarjetaReserva(r) {
  const estado = (r.estado || "RESERVADO").toUpperCase();
  const cancelada = estado.startsWith("CANCELAD");
  const pagada = estado === "PAGADO" || estado === "COMPLETADO";
  const cabecera = cancelada ? "bg-danger text-white" : pagada ? "bg-success text-white" : "bg-warning text-dark";
  const viaje = datosViaje(r.idViaje);
  const nombre = r.nombrePasajero && r.nombrePasajero !== r.correoCliente
    ? r.nombrePasajero
    : (usuarioActual && usuarioActual.nombre) || r.correoCliente || "Pasajero";
  const etiquetaMonto = cancelada ? "Monto:" : pagada ? "Total pagado:" : "Monto a pagar:";
  const colorMonto = cancelada ? "text-secondary" : pagada ? "text-success" : "text-dark";
  const vence = !cancelada && !pagada && r.fechaVencimiento
    ? `<p class="mb-2 text-danger small"><i class="bi bi-hourglass-split"></i> Pagar antes del <strong>${esc(r.fechaVencimiento.substring(0, 16).replace("T", " "))}</strong></p>`
    : "";
  return `
    <div class="col-md-6 col-lg-4">
      <div class="card border-0 shadow-sm h-100">
        <div class="card-header ${cabecera} d-flex justify-content-between align-items-center">
          <span class="fw-bold font-monospace">RES-${String(r.id).padStart(6, "0")}</span>
          <span class="badge bg-light text-dark">${esc(estado)}</span>
        </div>
        <div class="card-body">
          <h5 class="card-title text-dark mb-3"><i class="bi bi-ticket-perforated"></i> Reserva de Viaje</h5>
          <p class="mb-2"><strong>Pasajero:</strong> ${esc(nombre)}</p>
          <p class="mb-2"><strong>Ruta:</strong> ${esc(viaje.ruta)}</p>
          <p class="mb-2"><strong>Salida:</strong> ${esc(viaje.salida)}</p>
          <p class="mb-2"><strong>Asiento:</strong> #${r.numeroAsiento}</p>
          ${vence}
          <div class="d-flex justify-content-between align-items-center mt-3 pt-3 border-top">
            <span class="text-muted small">${etiquetaMonto}</span>
            <span class="${colorMonto} fw-bold fs-4">S/ ${viaje.precio.toFixed(2)}</span>
          </div>
        </div>
      </div>
    </div>`;
}

async function cargarComprobantesPasajero() {
  const contenedor = document.getElementById("panel-comprobantes");
  if (!contenedor) return;
  try {
    contenedor.innerHTML = '<div class="alert alert-info">Cargando comprobantes...</div>';

    // Los viajes dan la ruta, la fecha/hora de salida y el precio de cada reserva.
    if (!viajes.length) {
      const respViajes = await fetch("/api/viajes");
      if (respViajes.ok) viajes = await respViajes.json();
    }

    const [respReservas, respVentas, respEncomiendas] = await Promise.all([
      fetch("/api/reservas/mis-reservas"),
      fetch("/api/ventas/mis-comprobantes"),
      fetch("/api/encomiendas/mis-encomiendas")
    ]);

    const reservas = respReservas.ok ? await respReservas.json() : [];
    const ventas = respVentas.ok ? await respVentas.json() : [];
    const encomiendas = respEncomiendas.ok ? await respEncomiendas.json() : [];

    reservas.sort((a, b) => String(b.fechaReserva || "").localeCompare(String(a.fechaReserva || "")));

    const pagadasV = ventas.filter(v => {
      const est = (v.estado || "").toUpperCase();
      return est === "PAGADO" || est === "COMPLETADO";
    });

    const pagadasE = encomiendas.filter(e => {
      const est = (e.estado || "").toUpperCase();
      return est === "ENTREGADO" || est === "PAGADO" || est === "COMPLETADO";
    });

    if (!pagadasV.length && !pagadasE.length) {
      contenedor.innerHTML = '<div class="alert alert-secondary">Aún no tienes comprobantes. Cuando pagues una reserva aparecerá aquí.</div>';
      return;
    }

    let html = '<div class="row g-4">';
    // Las reservas pendientes ya no se muestran aquí: se pagan desde "Mis reservas"
    // y, una vez pagadas, aparecen abajo como comprobante.

    pagadasV.forEach(v => {
      const viaje = datosViaje(v.idViaje || v.id_viaje);
      html += `
        <div class="col-md-6 col-lg-4">
          <div class="card border-0 shadow-sm h-100">
            <div class="card-header bg-success text-white d-flex justify-content-between align-items-center">
              <span class="fw-bold font-monospace">${esc(v.comprobante || "CB-GENERADO")}</span>
              <span class="badge bg-light text-dark">PAGADO</span>
            </div>
            <div class="card-body">
              <h5 class="card-title text-dark mb-3"><i class="bi bi-receipt"></i> Comprobante de Viaje</h5>
              <p class="mb-2"><strong>Pasajero:</strong> ${esc(v.nombreCliente || "Cliente")}</p>
              <p class="mb-2"><strong>Ruta:</strong> ${esc(viaje.ruta)}</p>
              <p class="mb-2"><strong>Salida:</strong> ${esc(viaje.salida)}</p>
              <p class="mb-2"><strong>Asiento:</strong> #${v.numeroAsiento || v.id_asiento}</p>
              <div class="d-flex justify-content-between align-items-center mt-3 pt-3 border-top">
                <span class="text-muted small">Total pagado:</span>
                <span class="text-success fw-bold fs-4">S/ ${Number(v.total || v.precio || 0).toFixed(2)}</span>
              </div>
            </div>
          </div>
        </div>`;
    });

    pagadasE.forEach(e => {
      html += `
        <div class="col-md-6 col-lg-4">
          <div class="card border-0 shadow-sm h-100">
            <div class="card-header bg-success text-white d-flex justify-content-between align-items-center">
              <span class="fw-bold font-monospace">ENC-#${e.id}</span>
              <span class="badge bg-light text-dark">${esc(e.estado)}</span>
            </div>
            <div class="card-body">
              <h5 class="card-title text-dark mb-3"><i class="bi bi-box-seam"></i> Encomienda</h5>
              <p class="mb-2"><strong>Ruta:</strong> ${esc(e.origen)} → ${esc(e.destino)}</p>
              <p class="mb-2"><strong>Destinatario:</strong> ${esc(e.destinatario)}</p>
              <div class="d-flex justify-content-between align-items-center mt-3 pt-3 border-top">
                <span class="text-muted small">Costo:</span>
                <span class="text-success fw-bold fs-4">S/ ${Number(e.precio || 0).toFixed(2)}</span>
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

async function cargarMisReservasPasajero() {
  const contenedor = document.getElementById("panel-reservas");
  if (!contenedor) return;
  try {
    contenedor.innerHTML = '<div class="alert alert-info">Cargando reservas pendientes...</div>';

    const [respVentas, respEncomiendas] = await Promise.all([
      fetch("/api/ventas/mis-comprobantes"),
      fetch("/api/encomiendas/mis-encomiendas")
    ]);

    const ventas = respVentas.ok ? await respVentas.json() : [];
    const encomiendas = respEncomiendas.ok ? await respEncomiendas.json() : [];

    const pendientesV = ventas.filter(v => {
      const est = (v.estado || "").toUpperCase();
      return est === "PENDIENTE" || est === "RESERVADO";
    });

    const pendientesE = encomiendas.filter(e => {
      const est = (e.estado || "").toUpperCase();
      return est === "REGISTRADO" || est === "PENDIENTE" || est === "RESERVADO";
    });

    if (!pendientesV.length && !pendientesE.length) {
      contenedor.innerHTML = '<div class="alert alert-secondary">No tienes reservas ni pagos pendientes.</div>';
      return;
    }

    let html = '<div class="row g-4">';
    pendientesV.forEach(v => {
      html += `
        <div class="col-md-6 col-lg-4">
          <div class="card border-0 shadow-sm h-100">
            <div class="card-header bg-warning text-dark d-flex justify-content-between align-items-center">
              <span class="fw-bold font-monospace">${esc(v.comprobante || "CB-GENERADO")}</span>
              <span class="badge bg-dark text-white">${v.estado || "RESERVADO"}</span>
            </div>
            <div class="card-body d-flex flex-column justify-content-between">
              <div>
                <h5 class="card-title text-dark mb-3"><i class="bi bi-clock-history"></i> Reserva Pendiente</h5>
                <p class="mb-2"><strong>Pasajero:</strong> ${esc(v.nombreCliente || "Cliente")}</p>
                <p class="mb-2"><strong>Viaje:</strong> #${v.idViaje || v.id_viaje}</p>
                <p class="mb-2"><strong>Asiento:</strong> #${v.numeroAsiento || v.id_asiento}</p>
              </div>
              <div>
                <div class="d-flex justify-content-between align-items-center mt-3 pt-3 border-top mb-3">
                  <span class="text-muted small">Total:</span>
                  <span class="text-success fw-bold fs-4">S/ ${Number(v.total || v.precio || 0).toFixed(2)}</span>
                </div>
                <button class="btn btn-warning w-100 fw-bold text-dark shadow-sm" onclick="pagarReservaReal(${v.id})">
                  <i class="bi bi-credit-card"></i> Pagar Ahora
                </button>
              </div>
            </div>
          </div>
        </div>`;
    });

    pendientesE.forEach(e => {
      let fechaPlazo = "N/A";
      if (e.fechaRegistro) {
        const fechaReg = new Date(e.fechaRegistro);
        fechaReg.setHours(fechaReg.getHours() + 48);
        fechaPlazo = fechaReg.toLocaleString();
      }

      html += `
        <div class="col-md-6 col-lg-4">
          <div class="card border-0 shadow-sm h-100">
            <div class="card-header bg-warning text-dark d-flex justify-content-between align-items-center">
              <span class="fw-bold font-monospace">ENC-#${e.id}</span>
              <span class="badge bg-dark text-white">PENDIENTE PAGO</span>
            </div>
            <div class="card-body d-flex flex-column justify-content-between">
              <div>
                <h5 class="card-title text-dark mb-3"><i class="bi bi-box-seam"></i> Encomienda Pendiente</h5>
                <p class="mb-2"><strong>Ruta:</strong> ${esc(e.origen)} → ${esc(e.destino)}</p>
                <p class="mb-2"><strong>Destinatario:</strong> ${esc(e.destinatario)}</p>
                <p class="mb-2 text-danger small"><i class="bi bi-clock"></i> Plazo: <br><strong>${fechaPlazo}</strong></p>
              </div>
              <div>
                <div class="d-flex justify-content-between align-items-center mt-3 pt-3 border-top mb-3">
                  <span class="text-muted small">Costo:</span>
                  <span class="text-primary fw-bold fs-4">S/ ${Number(e.precio || 0).toFixed(2)}</span>
                </div>
                <button class="btn btn-warning w-100 fw-bold text-dark shadow-sm" onclick="pagarEncomiendaReal(${e.id})">
                  <i class="bi bi-credit-card"></i> Pagar Encomienda
                </button>
              </div>
            </div>
          </div>
        </div>`;
    });

    html += '</div>';
    contenedor.innerHTML = html;
  } catch (err) {
    contenedor.innerHTML = `<div class="alert alert-danger">Error: ${err.message}</div>`;
  }
}

async function pagarReservaReal(idVenta) {
  const contenedor = document.getElementById("panel-reservas");
  if (!contenedor) return;

  try {
    contenedor.innerHTML = '<div class="alert alert-info">Cargando detalles para el pago...</div>';

    const resp = await fetch("/api/ventas/mis-comprobantes");
    const ventas = resp.ok ? await resp.json() : [];
    const v = ventas.find(item => item.id === idVenta);

    if (!v) {
      alert("No se encontró la información de la venta.");
      cargarMisReservasPasajero();
      return;
    }

    const viaje = viajes.find(item => String(item.id) === String(v.idViaje || v.id_viaje));
    const rutaTexto = viaje ? `${viaje.origen} → ${viaje.destino}` : `Viaje #${v.idViaje || v.id_viaje}`;
    const fechaTexto = viaje ? `${viaje.fechaSalida || ""} · ${viaje.horaSalida || ""}` : "Fecha por confirmar";
    const duracionTexto = viaje && viaje.duracionHoras ? `${viaje.duracionHoras} h` : "";

    contenedor.innerHTML = `
      <div class="row justify-content-center">
        <div class="col-md-6">
          <div class="card border-0 shadow-sm">
            <div class="card-header bg-dark text-white d-flex align-items-center gap-2 py-3">
              <i class="bi bi-receipt fs-5"></i>
              <h5 class="mb-0 fs-6 fw-semibold">Resumen de reserva</h5>
            </div>
            
            <div class="card-body p-4">
              <p class="fw-bold mb-1 text-dark">${esc(rutaTexto)}</p>
              <p class="text-muted small mb-2">${fechaTexto}</p>
              <p class="text-secondary small mb-3">S/ ${Number(v.total || v.precio || 0).toFixed(2)} ${duracionTexto ? '· ' + duracionTexto : ''}</p>
              
              <hr class="text-muted opacity-25">
              
              <p class="mb-4"><strong>Asiento:</strong> #${v.numeroAsiento || v.id_asiento}</p>
              <p class="mb-4 text-muted small"><strong>Comprobante:</strong> ${esc(v.comprobante || "N/D")}</p>

              <button class="btn btn-primary w-100 py-2 fw-semibold shadow-sm" onclick="ejecutarPagoFinal(${v.id})">
                <i class="bi bi-check2-circle"></i> Pagar ahora
              </button>
              
              <button class="btn btn-outline-secondary w-100 py-2 mt-2 btn-sm" onclick="cargarMisReservasPasajero()">
                ← Volver a mis reservas
              </button>
            </div>
          </div>
        </div>
      </div>
    `;
  } catch (e) {
    contenedor.innerHTML = `<div class="alert alert-danger">Error al cargar el resumen de pago: ${e.message}</div>`;
  }
}

async function ejecutarPagoFinal(idVenta) {
  try {
    const token = await csrf();
    const resp = await fetch(`/api/ventas/${idVenta}/pagar`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        "X-XSRF-TOKEN": token
      }
    });

    if (resp.ok) {
      alert("¡Pago procesado con éxito!");
      location.reload();
    } else {
      const errorData = await resp.json().catch(() => ({}));
      alert("No se pudo procesar el pago: " + (errorData.error || "Error en el servidor"));
    }
  } catch (e) {
    alert("Error de conexión al procesar el pago.");
  }
}

async function pagarEncomiendaReal(idEncomienda) {
  const contenedor = document.getElementById("panel-reservas");
  if (!contenedor) return;

  try {
    contenedor.innerHTML = '<div class="alert alert-info">Cargando detalles de la encomienda...</div>';

    const resp = await fetch("/api/encomiendas/mis-encomiendas");
    const encomiendas = resp.ok ? await resp.json() : [];
    const e = encomiendas.find(item => item.id === idEncomienda);

    if (!e) {
      alert("No se encontró la información de la encomienda.");
      cargarMisReservasPasajero();
      return;
    }

    let fechaPlazo = "N/A";
    if (e.fechaRegistro) {
      const fechaReg = new Date(e.fechaRegistro);
      fechaReg.setHours(fechaReg.getHours() + 48);
      fechaPlazo = fechaReg.toLocaleString();
    }

    contenedor.innerHTML = `
      <div class="row justify-content-center">
        <div class="col-md-6">
          <div class="card border-0 shadow-sm">
            <div class="card-header bg-dark text-white d-flex align-items-center gap-2 py-3">
              <i class="bi bi-box-seam fs-5"></i>
              <h5 class="mb-0 fs-6 fw-semibold">Resumen de encomienda</h5>
            </div>
            
            <div class="card-body p-4">
              <p class="fw-bold mb-1 text-dark">Ruta: ${esc(e.origen)} → ${esc(e.destino)}</p>
              <p class="text-muted small mb-2">Destinatario: ${esc(e.destinatario)} (${esc(e.telefonoDestinatario || "-")})</p>
              <p class="text-secondary small mb-3">Costo: S/ ${Number(e.precio || 0).toFixed(2)}</p>
              
              <hr class="text-muted opacity-25">
              
              <p class="mb-2"><strong>Descripción:</strong> ${esc(e.descripcion || "Sin descripción")}</p>
              <p class="mb-4 text-danger small"><i class="bi bi-clock"></i> Plazo límite: <strong>${fechaPlazo}</strong></p>

              <button class="btn btn-primary w-100 py-2 fw-semibold shadow-sm" onclick="ejecutarPagoEncomiendaFinal(${e.id})">
                <i class="bi bi-check2-circle"></i> Pagar ahora
              </button>
              
              <button class="btn btn-outline-secondary w-100 py-2 mt-2 btn-sm" onclick="cargarMisReservasPasajero()">
                ← Volver a mis reservas
              </button>
            </div>
          </div>
        </div>
      </div>
    `;
  } catch (err) {
    contenedor.innerHTML = `<div class="alert alert-danger">Error al cargar el resumen de la encomienda: ${err.message}</div>`;
  }
}

async function ejecutarPagoEncomiendaFinal(idEncomienda) {
  try {
    const token = await csrf();
    const resp = await fetch(`/api/encomiendas/${idEncomienda}/pagar`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        "X-XSRF-TOKEN": token
      }
    });

    if (resp.ok) {
      alert("¡Pago de encomienda procesado con éxito!");
      location.reload();
    } else {
      const errorData = await resp.json().catch(() => ({}));
      alert("No se pudo procesar el pago: " + (errorData.error || "Error en el servidor"));
    }
  } catch (e) {
    alert("Error de conexión al procesar el pago.");
  }
}

async function cargarHistorialPasajero() {
  const contenedor = document.getElementById("panel-historial");
  if (!contenedor) return;
  try {
    contenedor.innerHTML = '<div class="alert alert-info">Cargando historial completo...</div>';

    const [respVentas, respEncomiendas] = await Promise.all([
      fetch("/api/ventas/mis-comprobantes"),
      fetch("/api/encomiendas/mis-encomiendas")
    ]);

    const ventas = respVentas.ok ? await respVentas.json() : [];
    const encomiendas = respEncomiendas.ok ? await respEncomiendas.json() : [];

    if (!ventas.length && !encomiendas.length) {
      contenedor.innerHTML = '<div class="alert alert-secondary">No hay registros en tu historial.</div>';
      return;
    }

    let html = '<div class="row g-4">';

    ventas.forEach(v => {
      const estado = (v.estado || "PAGADO").toUpperCase();
      let badgeBg = "bg-secondary";
      if (estado === "PAGADO") badgeBg = "bg-success";
      if (estado === "PENDIENTE" || estado === "RESERVADO") badgeBg = "bg-warning text-dark";
      if (estado === "ANULADO") badgeBg = "bg-danger";

      html += `
        <div class="col-md-6 col-lg-4">
          <div class="card border-0 shadow-sm h-100">
            <div class="card-header ${badgeBg} d-flex justify-content-between align-items-center">
              <span class="fw-bold font-monospace">${esc(v.comprobante || "CB-REG")}</span>
              <span class="badge bg-light text-dark">${estado}</span>
            </div>
            <div class="card-body">
              <h5 class="card-title text-dark mb-3">Historial de Pasaje</h5>
              <p class="mb-2"><strong>Viaje:</strong> #${v.idViaje || v.id_viaje} | <strong>Asiento:</strong> #${v.numeroAsiento || v.id_asiento}</p>
              <p class="mb-0 text-success fw-bold">S/ ${Number(v.total || v.precio || 0).toFixed(2)}</p>
            </div>
          </div>
        </div>`;
    });

    encomiendas.forEach(e => {
      html += `
        <div class="col-md-6 col-lg-4">
          <div class="card border-0 shadow-sm h-100">
            <div class="card-header bg-info text-dark d-flex justify-content-between align-items-center">
              <span class="fw-bold font-monospace">ENC-#${e.id}</span>
              <span class="badge bg-light text-dark">${esc(e.estado)}</span>
            </div>
            <div class="card-body">
              <h5 class="card-title text-dark mb-3">Historial de Encomienda</h5>
              <p class="mb-2"><strong>Ruta:</strong> ${esc(e.origen)} → ${esc(e.destino)}</p>
              <p class="mb-0 text-primary fw-bold">S/ ${Number(e.precio || 0).toFixed(2)}</p>
            </div>
          </div>
        </div>`;
    });

    html += '</div>';
    contenedor.innerHTML = html;
  } catch (err) {
    contenedor.innerHTML = `<div class="alert alert-danger">Error: ${err.message}</div>`;
  }
}

if (location.hash === "#comprobantes") activarTab("comprobantes");
