const mensajeGestionPasajes = document.getElementById("mensaje");
const resultadosPasajes = document.getElementById("resultadosBuscarPasaje");
const listaPendientes = document.getElementById("confirmacionesPendientes");
let viajesGestionPasajes = [];

function mostrarMensajeGestionPasajes(texto, error = false) {
  mensajeGestionPasajes.className = `alert alert-${error ? "danger" : "success"}`;
  mensajeGestionPasajes.textContent = texto;
}

function escaparGestionPasajes(valor) {
  const elemento = document.createElement("div");
  elemento.textContent = valor == null ? "" : String(valor);
  return elemento.innerHTML;
}

async function csrfGestionPasajes() {
  const respuesta = await fetch("/api/auth/csrf");
  if (!respuesta.ok) throw new Error("No se pudo validar la sesión.");
  return (await respuesta.json()).token;
}

async function mensajeErrorGestionPasajes(respuesta, predeterminado) {
  try {
    const datos = await respuesta.json();
    if (datos.error) return datos.error;
  } catch {
    // Los errores de seguridad pueden llegar sin cuerpo JSON.
  }
  return `${predeterminado} (HTTP ${respuesta.status}).`;
}

async function cargarPendientesGestionPasajes() {
  const respuesta = await fetch("/api/ventas");
  if (!respuesta.ok) throw new Error(await mensajeErrorGestionPasajes(respuesta, "No se pudieron cargar las ventas."));
  const ventas = await respuesta.json();
  const pendientes = ventas.filter(venta => (venta.estado || "").toUpperCase() === "PENDIENTE");
  if (!pendientes.length) {
    listaPendientes.innerHTML = '<div class="list-group-item text-muted">No hay confirmaciones pendientes.</div>';
    return;
  }

  listaPendientes.innerHTML = pendientes.slice().reverse().map(venta => {
    const viaje = viajesGestionPasajes.find(item => String(item.id) === String(venta.idViaje));
    const recorrido = viaje
        ? `${viaje.origen} → ${viaje.destino} · ${viaje.fechaSalida} ${viaje.horaSalida || ""}`
        : `Viaje #${venta.idViaje}`;
    const dni = venta.dniCliente || (venta.nombreCliente || "").match(/\(DNI: (\d{8})\)$/)?.[1] || "—";
    return `<article class="list-group-item">
      <div class="d-flex justify-content-between gap-2">
        <strong>${escaparGestionPasajes(venta.comprobante || `Pasaje #${venta.id}`)}</strong>
        <span class="badge text-bg-warning">PENDIENTE</span>
      </div>
      <div>${escaparGestionPasajes(venta.nombreCliente || "Pasajero")} · DNI: ${escaparGestionPasajes(dni)}</div>
      <div class="small text-muted">${escaparGestionPasajes(recorrido)} · Asiento ${venta.numeroAsiento}</div>
      <div class="d-flex flex-wrap gap-2 mt-2">
        <button class="btn btn-success btn-sm" type="button" data-confirmar-id="${venta.id}">
          <i class="bi bi-check-circle"></i> Confirmar pago
        </button>
        <button class="btn btn-outline-primary btn-sm" type="button" data-modificar-id="${venta.id}" data-dni="${escaparGestionPasajes(dni)}">
          <i class="bi bi-pencil-square"></i> Modificar pasaje
        </button>
      </div>
    </article>`;
  }).join("");

  listaPendientes.querySelectorAll("[data-confirmar-id]").forEach(boton => {
    boton.addEventListener("click", () => confirmarPagoGestionPasajes(Number(boton.dataset.confirmarId)));
  });
  listaPendientes.querySelectorAll("[data-modificar-id]").forEach(boton => {
    boton.addEventListener("click", () => abrirModificacionGestionPasajes(
      Number(boton.dataset.modificarId), boton.dataset.dni));
  });
}

async function confirmarPagoGestionPasajes(id) {
  const boton = listaPendientes.querySelector(`[data-confirmar-id="${id}"]`);
  if (!confirm("¿Confirmar que se recibió el pago de este pasaje?")) return;
  boton.disabled = true;
  try {
    const respuesta = await fetch(`/api/ventas/${id}/pagar`, {
      method: "PATCH",
      headers: { "X-XSRF-TOKEN": await csrfGestionPasajes() }
    });
    if (!respuesta.ok) throw new Error(await mensajeErrorGestionPasajes(respuesta, "No se pudo confirmar el pago."));
    mostrarMensajeGestionPasajes("Pago confirmado correctamente.");
    await cargarPendientesGestionPasajes();
  } catch (error) {
    mostrarMensajeGestionPasajes(error.message || "No se pudo confirmar el pago.", true);
    boton.disabled = false;
  }
}

function abrirModificacionGestionPasajes(id, dni) {
  if (window.parent !== window && typeof window.parent.abrirModificacionDesdeGestion === "function") {
    window.parent.abrirModificacionDesdeGestion(id, dni);
    return;
  }

  const query = new URLSearchParams({
    modificarVenta: String(id),
    desdeGestionPasajes: "1"
  });
  if (/^\d{8}$/.test(dni || "")) query.set("dni", dni);
  window.location.assign(`/taquilla.html?${query}`);
}

async function buscarPasajesPorDni() {
  const input = document.getElementById("dniBuscarPasaje");
  const dni = input.value.trim();
  if (!/^\d{8}$/.test(dni)) {
    resultadosPasajes.innerHTML = '<div class="alert alert-warning mb-0">Ingrese un DNI de 8 dígitos.</div>';
    return;
  }

  resultadosPasajes.innerHTML = '<div class="small text-muted">Buscando pasajes...</div>';
  try {
    const respuesta = await fetch(`/api/ventas/buscar-dni/${encodeURIComponent(dni)}`);
    if (!respuesta.ok) throw new Error(await mensajeErrorGestionPasajes(respuesta, "No se pudo buscar el pasaje."));
    const ventas = await respuesta.json();
    if (!ventas.length) {
      resultadosPasajes.innerHTML = '<div class="alert alert-secondary mb-0">No se encontraron pasajes activos con ese DNI.</div>';
      return;
    }

    resultadosPasajes.innerHTML = ventas.map(venta => {
      const viaje = viajesGestionPasajes.find(item => String(item.id) === String(venta.idViaje));
      const recorrido = viaje
          ? `${viaje.origen} → ${viaje.destino} · ${viaje.fechaSalida} ${viaje.horaSalida || ""}`
          : `Viaje #${venta.idViaje}`;
      return `<article class="border rounded p-3 mb-2 bg-white">
        <div class="fw-semibold">${escaparGestionPasajes(venta.nombreCliente || "Pasajero")}</div>
        <div class="small">${escaparGestionPasajes(recorrido)}</div>
        <div class="small text-muted">Asiento ${venta.numeroAsiento} · ${escaparGestionPasajes(venta.estado)} · S/ ${Number(venta.total || 0).toFixed(2)}</div>
        <button class="btn btn-outline-primary btn-sm mt-2" type="button"
                data-modificar-id="${venta.id}" data-dni="${escaparGestionPasajes(dni)}">
          <i class="bi bi-pencil-square"></i> Modificar pasaje
        </button>
      </article>`;
    }).join("");
    resultadosPasajes.querySelectorAll("[data-modificar-id]").forEach(boton => {
      boton.addEventListener("click", () => abrirModificacionGestionPasajes(
        Number(boton.dataset.modificarId), boton.dataset.dni));
    });
  } catch (error) {
    resultadosPasajes.innerHTML = `<div class="alert alert-danger mb-0">${escaparGestionPasajes(error.message || "No se pudo buscar el pasaje.")}</div>`;
  }
}

document.getElementById("dniBuscarPasaje").addEventListener("input", event => {
  event.target.value = event.target.value.replace(/\D/g, "").slice(0, 8);
});
document.getElementById("formBuscarPasajeDni").addEventListener("submit", event => {
  event.preventDefault();
  buscarPasajesPorDni();
});

async function inicializarGestionPasajes() {
  try {
    const respuestaViajes = await fetch("/api/viajes");
    if (!respuestaViajes.ok) throw new Error(await mensajeErrorGestionPasajes(respuestaViajes, "No se pudieron cargar los viajes."));
    viajesGestionPasajes = await respuestaViajes.json();
    await cargarPendientesGestionPasajes();
    const dni = new URLSearchParams(window.location.search).get("dni");
    if (dni) {
      document.getElementById("dniBuscarPasaje").value = dni;
      await buscarPasajesPorDni();
    }
  } catch (error) {
    mostrarMensajeGestionPasajes(error.message || "No se pudo cargar la gestión de pasajes.", true);
    listaPendientes.innerHTML = '<div class="list-group-item text-danger">No se pudieron cargar las confirmaciones pendientes.</div>';
  }
}

inicializarGestionPasajes();
setInterval(() => {
  if (!document.hidden) {
    cargarPendientesGestionPasajes().catch(error =>
      mostrarMensajeGestionPasajes(error.message || "No se pudieron actualizar las confirmaciones.", true));
  }
}, 10000);
