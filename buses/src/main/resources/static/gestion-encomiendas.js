const mensajeEncomiendas = document.getElementById("mensaje");
const formularioEncomienda = document.getElementById("formEncomienda");
const selectorViajeEncomienda = document.getElementById("viajeEncomienda");
let viajesEncomiendas = [];
let todosViajesEncomiendas = [];
let encomiendasRegistradas = [];

function mostrarMensajeEncomiendas(texto, error = false) {
  mensajeEncomiendas.className = `alert alert-${error ? "danger" : "success"}`;
  mensajeEncomiendas.textContent = texto;
}

function escaparEncomiendas(valor) {
  const elemento = document.createElement("div");
  elemento.textContent = valor == null ? "" : String(valor);
  return elemento.innerHTML;
}

async function csrfEncomiendas() {
  const respuesta = await fetch("/api/auth/csrf");
  if (!respuesta.ok) throw new Error("No se pudo validar la sesión.");
  return (await respuesta.json()).token;
}

async function mensajeErrorEncomiendas(respuesta, predeterminado) {
  try {
    const datos = await respuesta.json();
    if (datos.error) return datos.error;
  } catch {
    // Las respuestas de seguridad pueden no contener JSON.
  }
  return `${predeterminado} (HTTP ${respuesta.status}).`;
}

async function cargarViajesEncomiendas() {
  const respuesta = await fetch("/api/viajes");
  if (!respuesta.ok) throw new Error(await mensajeErrorEncomiendas(respuesta, "No se pudieron cargar los viajes."));
  todosViajesEncomiendas = await respuesta.json();
  viajesEncomiendas = todosViajesEncomiendas
    .filter(viaje => (viaje.estado || "").toUpperCase() === "PROGRAMADO")
    .sort((a, b) => `${a.fechaSalida} ${a.horaSalida}`.localeCompare(`${b.fechaSalida} ${b.horaSalida}`));

  selectorViajeEncomienda.innerHTML = "";
  selectorViajeEncomienda.add(new Option(
    viajesEncomiendas.length ? "Seleccione el viaje asignado" : "No hay viajes programados disponibles",
    ""
  ));
  viajesEncomiendas.forEach(viaje => {
    const option = new Option(
      `${viaje.origen} → ${viaje.destino} · ${viaje.fechaSalida} ${(viaje.horaSalida || "").slice(0, 5)} · ${viaje.nombreChofer || "Sin chofer"}`,
      viaje.id
    );
    selectorViajeEncomienda.add(option);
  });
  selectorViajeEncomienda.disabled = viajesEncomiendas.length === 0;
  document.getElementById("btnRegistrarEncomienda").disabled = viajesEncomiendas.length === 0;
}

selectorViajeEncomienda.addEventListener("change", () => {
  const viaje = viajesEncomiendas.find(item => String(item.id) === selectorViajeEncomienda.value);
  document.getElementById("origenEncomienda").value = viaje ? viaje.origen : "";
  document.getElementById("destinoEncomienda").value = viaje ? viaje.destino : "";
});

document.getElementById("metodoPagoEncomienda").addEventListener("change", event => {
  const correo = document.getElementById("correoEncomienda");
  const grupo = document.getElementById("grupoCorreoEncomienda");
  const requiereCorreo = event.target.value === "PENDIENTE";
  grupo.classList.toggle("d-none", !requiereCorreo);
  correo.required = requiereCorreo;
  if (!requiereCorreo) correo.value = "";
});

document.querySelectorAll(".solo-letras").forEach(input => {
  input.addEventListener("input", () => {
    input.value = input.value.replace(/[^\p{L}\s]/gu, "");
  });
});
document.querySelectorAll(".solo-enteros").forEach(input => {
  input.addEventListener("input", () => {
    input.value = input.value.replace(/\D/g, "");
  });
});

formularioEncomienda.addEventListener("submit", async event => {
  event.preventDefault();
  const idViaje = Number(selectorViajeEncomienda.value);
  const viaje = viajesEncomiendas.find(item => item.id === idViaje);
  const pesoKg = Number(document.getElementById("pesoKg").value);
  const precio = Number(document.getElementById("precio").value);
  const metodoPago = document.getElementById("metodoPagoEncomienda").value;
  const correoRemitente = document.getElementById("correoEncomienda").value.trim();
  const datos = {
    idViaje,
    remitente: document.getElementById("remitente").value.trim(),
    destinatario: document.getElementById("destinatario").value.trim(),
    telefonoDestinatario: document.getElementById("telefono").value.trim(),
    origen: document.getElementById("origenEncomienda").value,
    destino: document.getElementById("destinoEncomienda").value,
    descripcion: document.getElementById("descripcion").value.trim(),
    pesoKg,
    precio,
    metodoPago,
    estado: metodoPago === "PENDIENTE" ? "PENDIENTE" : "PAGADO",
    correoRemitente: metodoPago === "PENDIENTE" ? correoRemitente : null
  };

  if (!viaje) {
    mostrarMensajeEncomiendas("Seleccione un viaje programado para asignar la encomienda.", true);
    return;
  }
  if (metodoPago === "PENDIENTE" && !correoRemitente) {
    mostrarMensajeEncomiendas("El correo es obligatorio para pagos pendientes de la App.", true);
    return;
  }
  if (!datos.remitente || !datos.destinatario || !Number.isFinite(pesoKg) || pesoKg <= 0
      || !Number.isFinite(precio) || precio <= 0) {
    mostrarMensajeEncomiendas("Complete remitente, destinatario, peso y precio con valores válidos.", true);
    return;
  }

  const boton = document.getElementById("btnRegistrarEncomienda");
  boton.disabled = true;
  try {
    const respuesta = await fetch("/api/encomiendas", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-XSRF-TOKEN": await csrfEncomiendas() },
      body: JSON.stringify(datos)
    });
    if (!respuesta.ok) throw new Error(await mensajeErrorEncomiendas(respuesta, "No se pudo registrar la encomienda."));
    const registrada = await respuesta.json();
    formularioEncomienda.reset();
    document.getElementById("origenEncomienda").value = "";
    document.getElementById("destinoEncomienda").value = "";
    document.getElementById("grupoCorreoEncomienda").classList.add("d-none");
    document.getElementById("correoEncomienda").required = false;
    mostrarMensajeEncomiendas(`Encomienda ENC-${registrada.id} registrada y asignada al viaje ${viaje.origen} → ${viaje.destino}.`);
    try {
      await cargarOperacionesEncomiendas();
    } catch (error) {
      mostrarMensajeEncomiendas(`Encomienda registrada, pero no se pudo actualizar la lista: ${error.message}`, true);
    }
  } catch (error) {
    mostrarMensajeEncomiendas(error.message || "No se pudo registrar la encomienda.", true);
  } finally {
    boton.disabled = viajesEncomiendas.length === 0;
  }
});

async function cargarOperacionesEncomiendas() {
  const respuesta = await fetch("/api/encomiendas");
  if (!respuesta.ok) throw new Error(await mensajeErrorEncomiendas(respuesta, "No se pudieron cargar las encomiendas."));
  encomiendasRegistradas = await respuesta.json();
  const contenedor = document.getElementById("operacionesEncomiendas");
  const recientes = encomiendasRegistradas.slice()
    .sort((a, b) => new Date(b.fechaRegistro || 0) - new Date(a.fechaRegistro || 0))
    .slice(0, 10);
  if (!recientes.length) {
    contenedor.innerHTML = '<div class="list-group-item text-muted">Sin operaciones recientes.</div>';
    return;
  }

  contenedor.innerHTML = recientes.map(encomienda => {
    const viaje = todosViajesEncomiendas.find(item => String(item.id) === String(encomienda.idViaje));
    const recorrido = viaje
      ? `${viaje.origen} → ${viaje.destino} · ${viaje.fechaSalida} ${(viaje.horaSalida || "").slice(0, 5)}`
      : encomienda.idViaje ? `Viaje #${encomienda.idViaje}` : "Sin viaje asignado";
    const entregada = (encomienda.estado || "").toUpperCase() === "ENTREGADO";
    const estado = (encomienda.estado || "").toUpperCase();
    const viajesCompatibles = viajesEncomiendas.filter(item =>
      (item.origen || "").trim().toLocaleLowerCase() === (encomienda.origen || "").trim().toLocaleLowerCase()
      && (item.destino || "").trim().toLocaleLowerCase() === (encomienda.destino || "").trim().toLocaleLowerCase()
    );
    const asignacionHtml = !encomienda.idViaje && !entregada
      ? `<div class="input-group input-group-sm mt-2">
          <select class="form-select" data-viaje-asignar="${encomienda.id}">
            <option value="">${viajesCompatibles.length ? "Asignar a un viaje" : "No hay viajes programados para esta ruta"}</option>
            ${viajesCompatibles.map(item => `<option value="${item.id}">${escaparEncomiendas(item.fechaSalida)} ${(item.horaSalida || "").slice(0, 5)} · ${escaparEncomiendas(item.nombreChofer || "Sin chofer")}</option>`).join("")}
          </select>
          <button class="btn btn-outline-primary" type="button" data-asignar-viaje="${encomienda.id}" ${viajesCompatibles.length ? "" : "disabled"}>Asignar</button>
        </div>`
      : "";
    return `<article class="list-group-item">
      <div class="d-flex justify-content-between gap-2">
        <strong>ENC-${encomienda.id}</strong>
        <span class="badge ${entregada ? "text-bg-success" : estado === "PENDIENTE" ? "text-bg-warning" : "text-bg-primary"}">${escaparEncomiendas(encomienda.estado)}</span>
      </div>
      <div>${escaparEncomiendas(encomienda.remitente)} → ${escaparEncomiendas(encomienda.destinatario)}</div>
      <div class="small text-muted">${escaparEncomiendas(recorrido)}</div>
      <div class="small text-muted">${Number(encomienda.pesoKg || 0).toFixed(2)} kg · S/ ${Number(encomienda.precio || 0).toFixed(2)}</div>
      ${asignacionHtml}
      <div class="d-flex flex-wrap gap-2 mt-2">
        <button class="btn btn-outline-secondary btn-sm" type="button" data-comprobante-id="${encomienda.id}">
          <i class="bi bi-eye"></i> Ver comprobante
        </button>
        <button class="btn btn-outline-success btn-sm" type="button" data-entregar-id="${encomienda.id}" ${entregada ? "disabled" : ""}>
          <i class="bi bi-check2-circle"></i> Registrar retiro
        </button>
      </div>
    </article>`;
  }).join("");

  contenedor.querySelectorAll("[data-comprobante-id]").forEach(boton => {
    boton.addEventListener("click", () => verComprobanteEncomienda(Number(boton.dataset.comprobanteId)));
  });
  contenedor.querySelectorAll("[data-entregar-id]").forEach(boton => {
    boton.addEventListener("click", () => entregarEncomienda(Number(boton.dataset.entregarId)));
  });
  contenedor.querySelectorAll("[data-asignar-viaje]").forEach(boton => {
    boton.addEventListener("click", () => asignarViajeEncomienda(Number(boton.dataset.asignarViaje)));
  });
}

function verComprobanteEncomienda(id) {
  const encomienda = encomiendasRegistradas.find(item => Number(item.id) === id);
  if (!encomienda) {
    mostrarMensajeEncomiendas("No se encontró la encomienda.", true);
    return;
  }
  const viaje = todosViajesEncomiendas.find(item => String(item.id) === String(encomienda.idViaje));
  const comprobante = {
    id: encomienda.id,
    remitente: encomienda.remitente || "-",
    destinatario: encomienda.destinatario || "-",
    viaje: viaje
      ? `${viaje.origen} → ${viaje.destino} · ${viaje.fechaSalida} ${(viaje.horaSalida || "").slice(0, 5)}`
      : encomienda.idViaje ? `Viaje #${encomienda.idViaje}` : "Sin viaje asignado",
    contenido: `${encomienda.descripcion || "Paquete"} · ${Number(encomienda.pesoKg || 0).toFixed(2)} kg`,
    estado: encomienda.estado || "-",
    precio: `S/ ${Number(encomienda.precio || 0).toFixed(2)}`
  };
  if (window.parent !== window && typeof window.parent.mostrarComprobanteEncomiendaTaquilla === "function") {
    window.parent.mostrarComprobanteEncomiendaTaquilla(comprobante);
    return;
  }

  document.getElementById("comprobanteCodigo").textContent = `ENC-${encomienda.id}`;
  document.getElementById("comprobanteRemitente").textContent = encomienda.remitente || "-";
  document.getElementById("comprobanteDestinatario").textContent = encomienda.destinatario || "-";
  document.getElementById("comprobanteViaje").textContent = comprobante.viaje;
  document.getElementById("comprobanteContenido").textContent = comprobante.contenido;
  document.getElementById("comprobanteEstado").textContent = comprobante.estado;
  document.getElementById("comprobantePrecio").textContent = comprobante.precio;
  bootstrap.Modal.getOrCreateInstance(document.getElementById("modalComprobanteEncomienda")).show();
}

async function entregarEncomienda(id) {
  if (!confirm("¿Confirmar el retiro de la encomienda?")) return;
  try {
    const respuesta = await fetch(`/api/encomiendas/${id}/entregar`, {
      method: "PATCH",
      headers: { "X-XSRF-TOKEN": await csrfEncomiendas() }
    });
    if (!respuesta.ok) throw new Error(await mensajeErrorEncomiendas(respuesta, "No se pudo registrar el retiro."));
    mostrarMensajeEncomiendas("Retiro registrado.");
    try {
      await cargarOperacionesEncomiendas();
    } catch (error) {
      mostrarMensajeEncomiendas(`Retiro registrado, pero no se pudo actualizar la lista: ${error.message}`, true);
    }
  } catch (error) {
    mostrarMensajeEncomiendas(error.message || "No se pudo registrar el retiro.", true);
  }
}

async function asignarViajeEncomienda(id) {
  const selector = document.querySelector(`[data-viaje-asignar="${id}"]`);
  const idViaje = Number(selector && selector.value);
  if (!idViaje) {
    mostrarMensajeEncomiendas("Seleccione un viaje para asignar la encomienda.", true);
    return;
  }
  try {
    const respuesta = await fetch(`/api/encomiendas/${id}/viaje`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", "X-XSRF-TOKEN": await csrfEncomiendas() },
      body: JSON.stringify({ idViaje })
    });
    if (!respuesta.ok) throw new Error(await mensajeErrorEncomiendas(respuesta, "No se pudo asignar el viaje."));
    mostrarMensajeEncomiendas(`La encomienda ENC-${id} fue asignada al viaje.`);
    try {
      await cargarOperacionesEncomiendas();
    } catch (error) {
      mostrarMensajeEncomiendas(`Encomienda asignada, pero no se pudo actualizar la lista: ${error.message}`, true);
    }
  } catch (error) {
    mostrarMensajeEncomiendas(error.message || "No se pudo asignar el viaje.", true);
  }
}

async function inicializarGestionEncomiendas() {
  try {
    await cargarViajesEncomiendas();
    await cargarOperacionesEncomiendas();
  } catch (error) {
    mostrarMensajeEncomiendas(error.message || "No se pudo cargar la gestión de encomiendas.", true);
    document.getElementById("operacionesEncomiendas").innerHTML =
      '<div class="list-group-item text-danger">No se pudieron cargar las operaciones recientes.</div>';
  }
}

inicializarGestionEncomiendas();
setInterval(() => {
  if (!document.hidden) {
    cargarOperacionesEncomiendas().catch(error =>
      mostrarMensajeEncomiendas(error.message || "No se pudieron actualizar las encomiendas.", true));
  }
}, 10000);
