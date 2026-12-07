const mensaje = document.getElementById("mensaje");
let viajesProgramados = [];
let todosViajes = [];
let asientosSeleccionados = [];
let datosPasajeros = {};
let ventaEnModificacion = null;
let asientoCambioSeleccionado = null;
const MAX_ASIENTOS = 4;

function mostrar(texto, error = false) {
  mensaje.className = `alert alert-${error ? "danger" : "success"}`;
  mensaje.textContent = texto;
}

function escaparHtml(valor) {
  const elemento = document.createElement("div");
  elemento.textContent = valor == null ? "" : String(valor);
  return elemento.innerHTML;
}

function restaurarEtiquetasComprobanteVenta() {
  const etiquetas = {
    lblTituloPersona: "Cliente:",
    lblTituloDetalle: "Asiento Asignado:",
    lblTituloRuta: "Ruta (Origen → Destino):",
    lblTituloFechaHora: "Fecha y Hora:",
    lblTituloMetodo: "Método de Pago:",
    lblTituloTotal: "Monto Total:"
  };
  Object.entries(etiquetas).forEach(([id, texto]) => {
    document.getElementById(id).innerHTML = `<strong>${texto}</strong>`;
  });
}

async function csrf() {
  const r = await fetch("/api/auth/csrf");
  if (!r.ok) throw new Error("No se pudo validar la sesión");
  return (await r.json()).token;
}

async function cargarViajes() {
  const respuesta = await fetch("/api/viajes");
  if (!respuesta.ok) {
    mostrar(await mensajeRespuesta(respuesta, "No se pudieron cargar los viajes"), true);
    return;
  }
  todosViajes = await respuesta.json();
  viajesProgramados = todosViajes.filter(v => (v.estado || "").toUpperCase() === "PROGRAMADO");
  const origenes = [...new Set(viajesProgramados.map(v => v.origen).filter(Boolean))]
      .sort((a, b) => a.localeCompare(b));
  const origen = document.getElementById("origenViaje");
  origenes.forEach(ciudad => {
    const opcion = document.createElement("option");
    opcion.value = ciudad;
    opcion.textContent = ciudad;
    origen.appendChild(opcion);
  });
  actualizarDestinos();
}

function actualizarDestinos() {
  const origen = document.getElementById("origenViaje").value.toLocaleLowerCase();
  const destino = document.getElementById("destinoViaje");
  destino.innerHTML = '<option value="">Seleccione destino</option>';
  [...new Set(viajesProgramados
      .filter(v => !origen || (v.origen || "").toLocaleLowerCase() === origen)
      .map(v => v.destino).filter(Boolean))]
      .sort((a, b) => a.localeCompare(b))
      .forEach(ciudad => {
        const opcion = document.createElement("option");
        opcion.value = ciudad;
        opcion.textContent = ciudad;
        destino.appendChild(opcion);
      });
}

function reiniciarBusquedaViaje() {
  limpiarSeleccionAsientos();
  document.getElementById("mapaAsientos").innerHTML = "";
  const select = document.getElementById("viaje");
  select.innerHTML = "";
  select.add(new Option("Busque un viaje por origen, destino y fecha", ""));
  select.disabled = true;
  document.getElementById("disponibilidad").textContent = "Seleccione un viaje.";
}

function limpiarSeleccionAsientos() {
  asientosSeleccionados = [];
  datosPasajeros = {};
  actualizarFormularioPasajeros();
  document.getElementById("total").value = "";
}

function buscarViajes() {
  limpiarSeleccionAsientos();
  document.getElementById("mapaAsientos").innerHTML = "";
  const select = document.getElementById("viaje");
  select.innerHTML = "";
  const origen = document.getElementById("origenViaje").value.toLocaleLowerCase();
  const destino = document.getElementById("destinoViaje").value.toLocaleLowerCase();
  const fecha = document.getElementById("fechaViaje").value;
  document.getElementById("disponibilidad").textContent = "Seleccione un viaje.";

  if (!origen || !destino || !fecha) {
    select.disabled = true;
    select.add(new Option("Complete origen, destino y fecha", ""));
    mostrar("Seleccione el origen, destino y fecha de viaje.", true);
    return;
  }

  const coincidencias = viajesProgramados.filter(v =>
    (v.origen || "").toLocaleLowerCase() === origen &&
    (v.destino || "").toLocaleLowerCase() === destino &&
    v.fechaSalida === fecha
  );
  if (!coincidencias.length) {
    select.disabled = true;
    select.add(new Option("No hay viajes programados", ""));
    mostrar("No hay un viaje programado para el origen, destino y fecha seleccionados.", true);
    return;
  }

  select.disabled = false;
  select.add(new Option("Seleccione un horario", ""));
  coincidencias.forEach(v => {
    const opcion = new Option(
        `${v.origen} → ${v.destino} · ${v.fechaSalida} ${v.horaSalida || ""}`,
        v.id
    );
    opcion.dataset.precio = v.precio || 0;
    opcion.dataset.origen = v.origen || "";
    opcion.dataset.destino = v.destino || "";
    opcion.dataset.fecha = v.fechaSalida || "";
    opcion.dataset.hora = v.horaSalida || "";
    select.add(opcion);
  });
  mostrar(`Se encontraron ${coincidencias.length} viaje(s) programado(s).`);
}

async function mensajeRespuesta(respuesta, predeterminado) {
  try {
    const datos = await respuesta.json();
    if (datos.error) return datos.error;
  } catch {
    // Security errors may have an empty or non-JSON body.
  }
  if (respuesta.status === 401) {
    return "La sesión expiró o no está autenticada. Inicie sesión nuevamente.";
  }
  if (respuesta.status === 403) {
    return "Su usuario no tiene permisos para consultar los viajes.";
  }
  return `${predeterminado} (HTTP ${respuesta.status}).`;
}

function renderizarAsientos(contenedor, datos, seleccionados, alSeleccionar) {
  const capacidad = Number(datos.capacidad || 0);
  const disponibles = new Set((datos.disponibles || []).map(Number));
  contenedor.innerHTML = "";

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
      boton.setAttribute("aria-pressed", seleccionados.has(numero) ? "true" : "false");
      if (seleccionados.has(numero)) boton.classList.add("seleccionado");
      if (!disponibles.has(numero) && !seleccionados.has(numero)) {
        boton.classList.add("ocupado");
        boton.disabled = true;
        boton.title = "Asiento ocupado";
      } else {
        boton.title = "Clic para seleccionar";
        boton.addEventListener("click", () => alSeleccionar(numero, boton));
      }

      if (offset < 2) parSuperior.appendChild(boton);
      else parInferior.appendChild(boton);
    }

    columna.appendChild(parSuperior);
    columna.appendChild(parInferior);
    contenedor.appendChild(columna);
  }
  return disponibles.size;
}

async function cargarDisponibilidad() {
  const id = document.getElementById("viaje").value;
  limpiarSeleccionAsientos();
  const mapa = document.getElementById("mapaAsientos");
  mapa.innerHTML = "";
  if (!id) {
    document.getElementById("disponibilidad").textContent = "Seleccione un viaje.";
    return;
  }
  const respuesta = await fetch(`/api/reservas/viaje/${id}/disponibilidad`);
  if (!respuesta.ok) {
    mostrar(await mensajeRespuesta(respuesta, "No se pudo consultar disponibilidad."), true);
    return;
  }
  const datos = await respuesta.json();
  const disponibles = renderizarAsientos(mapa, datos, new Set(), (numero, boton) => {
    const indice = asientosSeleccionados.indexOf(numero);
    if (indice !== -1) {
      asientosSeleccionados.splice(indice, 1);
      delete datosPasajeros[numero];
      boton.classList.remove("seleccionado");
      boton.setAttribute("aria-pressed", "false");
    } else {
      if (asientosSeleccionados.length >= MAX_ASIENTOS) {
        mostrar(`Puede seleccionar un máximo de ${MAX_ASIENTOS} asientos.`, true);
        return;
      }
      asientosSeleccionados.push(numero);
      asientosSeleccionados.sort((a, b) => a - b);
      datosPasajeros[numero] = { dni: "", nombre: "" };
      boton.classList.add("seleccionado");
      boton.setAttribute("aria-pressed", "true");
    }
    actualizarFormularioPasajeros();
  });
  document.getElementById("disponibilidad").innerHTML =
      `<strong>${disponibles}</strong> asientos disponibles de ${datos.capacidad}`;
  document.getElementById("total").value = document.querySelector(`#viaje option[value="${id}"]`).dataset.precio || "";
}

function actualizarFormularioPasajeros() {
  const tarjeta = document.getElementById("cardPasajerosTaquilla");
  const lista = document.getElementById("listaPasajerosTaquilla");
  tarjeta.classList.toggle("d-none", asientosSeleccionados.length === 0);
  lista.innerHTML = asientosSeleccionados.map(numero => {
    const info = datosPasajeros[numero] || { dni: "", nombre: "" };
    return `<div class="dato-pasajero-row border rounded-3 p-3 mb-2 bg-light">
      <div><span class="badge bg-primary">Asiento ${numero}</span></div>
      <div><label class="form-label small mb-1" for="dni-${numero}">DNI</label>
        <input id="dni-${numero}" type="text" inputmode="numeric" maxlength="8" pattern="[0-9]{8}" class="form-control dato-dni" data-asiento="${numero}" value="${escaparHtml(info.dni)}" required></div>
      <div><label class="form-label small mb-1" for="nombre-${numero}">Nombres y apellidos</label>
        <input id="nombre-${numero}" type="text" maxlength="150" class="form-control dato-nombre solo-letras" data-asiento="${numero}" value="${escaparHtml(info.nombre)}" placeholder="Nombres y apellidos completos" required></div>
    </div>`;
  }).join("");

  lista.querySelectorAll(".dato-dni").forEach(input => input.addEventListener("input", () => {
    input.value = input.value.replace(/\D/g, "").slice(0, 8);
    datosPasajeros[input.dataset.asiento].dni = input.value;
  }));
  lista.querySelectorAll(".dato-nombre").forEach(input => input.addEventListener("input", () => {
    input.value = input.value.replace(/[^\p{L}\s]/gu, "");
    datosPasajeros[input.dataset.asiento].nombre = input.value;
  }));
  const opcion = document.getElementById("viaje").selectedOptions[0];
  const precio = Number(opcion && opcion.dataset.precio || 0);
  document.getElementById("total").value = asientosSeleccionados.length
      ? (precio * asientosSeleccionados.length).toFixed(2) : "";
}

async function cargarVentas() {
  await cargarOperacionesRecientes();
}

document.getElementById("origenViaje").addEventListener("change", () => {
  actualizarDestinos();
  reiniciarBusquedaViaje();
});
document.getElementById("destinoViaje").addEventListener("change", reiniciarBusquedaViaje);
document.getElementById("fechaViaje").addEventListener("change", reiniciarBusquedaViaje);
document.getElementById("btnBuscarViaje").addEventListener("click", buscarViajes);
document.getElementById("viaje").addEventListener("change", cargarDisponibilidad);

// Mostrar u ocultar correo en PASAJES
document.getElementById("metodoPago").addEventListener("change", (e) => {
  const grupoCorreo = document.getElementById("grupoCorreo");
  if (grupoCorreo) {
    if (e.target.value === "PENDIENTE") {
      grupoCorreo.classList.remove("d-none");
    } else {
      grupoCorreo.classList.add("d-none");
      const inputCorreo = document.getElementById("correoCliente");
      if (inputCorreo) inputCorreo.value = "";
    }
  }
});

// Lógica de Venta de Pasajes
document.getElementById("btnVender").addEventListener("click", async () => {
  const selectViaje = document.getElementById("viaje");
  const viajeId = selectViaje.value;
  const optionViaje = selectViaje.options[selectViaje.selectedIndex];
  const metodoPago = document.getElementById("metodoPago").value;

  const inputCorreo = document.getElementById("correoCliente");
  const correoCliente = inputCorreo ? inputCorreo.value : "";

  if (metodoPago === "PENDIENTE" && !correoCliente) {
    mostrar("Para pagos pendientes por app, el correo electrónico es obligatorio.", true);
    return;
  }

  const estadoVenta = (metodoPago === "PENDIENTE") ? "PENDIENTE" : "PAGADO";
  if (!viajeId || asientosSeleccionados.length === 0) {
    mostrar("Seleccione un viaje y al menos un asiento.", true);
    return;
  }

  const ventas = [];
  for (const numero of asientosSeleccionados) {
    const pasajero = datosPasajeros[numero];
    if (!pasajero || !/^\d{8}$/.test(pasajero.dni)) {
      mostrar(`Ingrese un DNI válido de 8 dígitos para el asiento ${numero}.`, true);
      return;
    }
    const nombreCompleto = pasajero.nombre.trim().replace(/\s+/g, " ");
    if (nombreCompleto.length < 5 || !/^[\p{L}]+(?:\s+[\p{L}]+)+$/u.test(nombreCompleto)) {
      mostrar(`Ingrese nombres y apellidos válidos, usando solo letras, para el asiento ${numero}.`, true);
      return;
    }
    ventas.push({
      idViaje: Number(viajeId),
      numeroAsiento: numero,
      dniCliente: pasajero.dni,
      nombreCliente: nombreCompleto,
      total: Number(optionViaje.dataset.precio),
      correoUsuario: metodoPago === "PENDIENTE" ? correoCliente : null,
      metodoPago,
      estado: estadoVenta
    });
  }

  let r;
  try {
    r = await fetch("/api/ventas/lote", {
      method: "POST",
      headers: {"Content-Type":"application/json", "X-XSRF-TOKEN": await csrf()},
      body: JSON.stringify(ventas)
    });
  } catch (error) {
    mostrar(error.message || "No se pudo registrar la venta.", true);
    return;
  }
  if (!r.ok) {
    mostrar(await mensajeRespuesta(r, "No se pudo registrar la venta."), true);
    return;
  }

  const registradas = await r.json();
  const totalVenta = registradas.reduce((suma, venta) => suma + Number(venta.total || 0), 0);
  restaurarEtiquetasComprobanteVenta();
  document.getElementById("lblComprobanteCodigo").textContent =
      registradas.map(venta => venta.comprobante || "CB-GENERADO").join(", ");
  document.getElementById("lblComprobanteCliente").textContent =
      registradas.map(venta => venta.nombreCliente).join("; ");

  document.getElementById("lblComprobanteRuta").textContent = optionViaje.text.split("·")[0];
  document.getElementById("lblComprobanteFechaHora").textContent = optionViaje.dataset.fecha + " " + optionViaje.dataset.hora;
  document.getElementById("lblComprobanteDetalle").textContent =
      "Asientos #" + registradas.map(venta => venta.numeroAsiento).join(", ");
  document.getElementById("lblComprobanteMetodo").textContent = metodoPago === "PENDIENTE" ? "Pendiente / App" : metodoPago;
  document.getElementById("lblComprobanteTotal").textContent = "S/ " + totalVenta.toFixed(2);

  const modalHeader = document.getElementById("modalHeader");
  const lblModalTitulo = document.getElementById("lblModalTitulo");

  if (metodoPago === "PENDIENTE") {
    modalHeader.className = "modal-header bg-warning text-dark";
    lblModalTitulo.innerHTML = `<i class="bi bi-clock-history"></i> ¡Venta Pendiente - Enviado al App!`;
  } else {
    modalHeader.className = "modal-header bg-success text-white";
    lblModalTitulo.innerHTML = `<i class="bi bi-check-circle-fill"></i> ¡Venta Registrada con Éxito!`;
  }

  const modalComprobante = new bootstrap.Modal(document.getElementById('modalComprobante'));
  modalComprobante.show();

  if (inputCorreo) inputCorreo.value = "";
  limpiarSeleccionAsientos();
  document.getElementById("metodoPago").selectedIndex = 0;

  const grupoCorreo = document.getElementById("grupoCorreo");
  if (grupoCorreo) grupoCorreo.classList.add("d-none");

  await cargarDisponibilidad();
  await cargarVentas();

  const mensajeEstado = metodoPago === "PENDIENTE"
      ? "Ventas registradas como pendientes de pago para la App."
      : `Venta registrada. Comprobantes ${registradas.map(venta => venta.comprobante).join(", ")}`;
  mostrar(mensajeEstado);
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

async function anularVenta(id) {
  if (!confirm("¿Cancelar esta venta presencial?")) return;
  const respuesta = await fetch(`/api/ventas/${id}/anular`, {
    method: "POST", headers: {"X-XSRF-TOKEN": await csrf()}
  });
  if (!respuesta.ok) return mostrar(await mensajeRespuesta(respuesta, "No se pudo cancelar la venta."), true);
  mostrar("Venta cancelada.");
  await cargarDisponibilidad();
  await cargarVentas();
}

function mostrarErrorModificar(texto) {
  const error = document.getElementById("errorModificarVenta");
  error.textContent = texto;
  error.classList.remove("d-none");
}

function actualizarDestinosModificar(destinoPreferido = "") {
  const origen = document.getElementById("origenModificar").value.toLocaleLowerCase();
  const destino = document.getElementById("destinoModificar");
  destino.innerHTML = '<option value="">Seleccione destino</option>';
  const destinos = [...new Set(viajesProgramados
      .filter(viaje => (viaje.origen || "").toLocaleLowerCase() === origen)
      .map(viaje => viaje.destino).filter(Boolean))]
      .sort((a, b) => a.localeCompare(b));
  destinos.forEach(ciudad => destino.add(new Option(ciudad, ciudad)));
  if (destinos.includes(destinoPreferido)) destino.value = destinoPreferido;
}

function reiniciarBusquedaModificar() {
  const select = document.getElementById("viajeModificar");
  select.innerHTML = "";
  select.add(new Option("Busque por origen, destino y fecha", ""));
  select.disabled = true;
  document.getElementById("mapaAsientosModificar").innerHTML = "";
  document.getElementById("disponibilidadModificar").textContent =
      "Busque un viaje para ver asientos.";
  asientoCambioSeleccionado = null;
  const error = document.getElementById("errorModificarVenta");
  error.textContent = "";
  error.classList.add("d-none");
  actualizarResumenDiferencia();
}

async function buscarViajesModificar() {
  reiniciarBusquedaModificar();
  const origen = document.getElementById("origenModificar").value.toLocaleLowerCase();
  const destino = document.getElementById("destinoModificar").value.toLocaleLowerCase();
  const fecha = document.getElementById("fechaModificar").value;
  const select = document.getElementById("viajeModificar");
  if (!origen || !destino || !fecha) {
    mostrarErrorModificar("Seleccione origen, destino y fecha para buscar viajes.");
    return;
  }

  const coincidencias = viajesProgramados.filter(viaje =>
    (viaje.origen || "").toLocaleLowerCase() === origen &&
    (viaje.destino || "").toLocaleLowerCase() === destino &&
    viaje.fechaSalida === fecha
  );
  if (!coincidencias.length) {
    select.innerHTML = "";
    select.add(new Option("No hay viajes programados", ""));
    mostrarErrorModificar("No hay viajes programados para ese origen, destino y fecha.");
    return;
  }

  select.innerHTML = "";
  select.add(new Option("Seleccione un horario", ""));
  coincidencias.forEach(viaje => select.add(new Option(
      `${viaje.origen} → ${viaje.destino} · ${viaje.fechaSalida} ${viaje.horaSalida || ""} · S/ ${Number(viaje.precio || 0).toFixed(2)}`,
      viaje.id
  )));
  select.disabled = false;
  const viajePreferido = coincidencias.find(viaje =>
    ventaEnModificacion && String(viaje.id) === String(ventaEnModificacion.idViaje)
  );
  select.value = String((viajePreferido || coincidencias[0]).id);
  await cargarAsientosCambio();
}

function actualizarResumenDiferencia() {
  if (!ventaEnModificacion) return;
  const viaje = viajesProgramados.find(v =>
    String(v.id) === document.getElementById("viajeModificar").value
  );
  const resumen = document.getElementById("resumenDiferencia");
  const grupoMetodo = document.getElementById("grupoMetodoAjuste");
  const metodo = document.getElementById("metodoAjuste");
  if (!viaje) {
    resumen.className = "alert alert-warning mb-3";
    resumen.textContent = "Seleccione un viaje programado.";
    grupoMetodo.classList.add("d-none");
    return;
  }

  const anterior = Math.round(Number(ventaEnModificacion.total || 0) * 100);
  const nuevo = Math.round(Number(viaje.precio || 0) * 100);
  const diferencia = nuevo - anterior;
  if (diferencia === 0) {
    resumen.className = "alert alert-success mb-3";
    resumen.textContent = `El precio no cambia. Nuevo total: S/ ${(nuevo / 100).toFixed(2)}.`;
    grupoMetodo.classList.add("d-none");
  } else if (ventaEnModificacion.estado === "PENDIENTE") {
    resumen.className = "alert alert-info mb-3";
    resumen.textContent = `El monto pendiente se actualizará a S/ ${(nuevo / 100).toFixed(2)}.`;
    grupoMetodo.classList.add("d-none");
  } else {
    const monto = (Math.abs(diferencia) / 100).toFixed(2);
    resumen.className = `alert ${diferencia > 0 ? "alert-warning" : "alert-success"} mb-3`;
    resumen.textContent = diferencia > 0
        ? `Se cobrará S/ ${monto} adicional. Nuevo total: S/ ${(nuevo / 100).toFixed(2)}.`
        : `Se reembolsará S/ ${monto}. Nuevo total: S/ ${(nuevo / 100).toFixed(2)}.`;
    grupoMetodo.classList.remove("d-none");
  }
}

async function cargarAsientosCambio() {
  const selectViaje = document.getElementById("viajeModificar");
  const idViaje = selectViaje.value;
  const mapa = document.getElementById("mapaAsientosModificar");
  asientoCambioSeleccionado = null;
  mapa.innerHTML = "";
  actualizarResumenDiferencia();
  if (!idViaje) return;

  try {
    const respuesta = await fetch(`/api/reservas/viaje/${idViaje}/disponibilidad`);
    if (!respuesta.ok) {
      mostrarErrorModificar(await mensajeRespuesta(respuesta, "No se pudo consultar la disponibilidad."));
      return;
    }
    const datos = await respuesta.json();
    const disponibles = new Set((datos.disponibles || []).map(Number));
    const esViajeActual = String(ventaEnModificacion.idViaje) === String(idViaje);

    if (esViajeActual) asientoCambioSeleccionado = Number(ventaEnModificacion.numeroAsiento);
    function renderMapa() {
      const cantidadDisponibles = renderizarAsientos(
        mapa,
        {...datos, disponibles: [...disponibles]},
        asientoCambioSeleccionado == null ? new Set() : new Set([asientoCambioSeleccionado]),
        numero => {
          asientoCambioSeleccionado = numero;
          renderMapa();
          actualizarResumenDiferencia();
        }
      );
      document.getElementById("disponibilidadModificar").textContent =
          `${cantidadDisponibles} asientos disponibles de ${datos.capacidad}. Elija uno en el mapa.`;
    }
    renderMapa();
  } catch (errorCarga) {
    mostrarErrorModificar(errorCarga.message || "No se pudo consultar la disponibilidad.");
  }
}

async function modificarVenta(id) {
  const error = document.getElementById("errorModificarVenta");
  error.classList.add("d-none");
  error.textContent = "";
  asientoCambioSeleccionado = null;
  try {
    const respuesta = await fetch("/api/ventas");
    if (!respuesta.ok) throw new Error(await mensajeRespuesta(respuesta, "No se pudieron cargar las ventas."));
    const ventas = await respuesta.json();
    ventaEnModificacion = ventas.find(venta => venta.id === id);
    if (!ventaEnModificacion) throw new Error("No se encontró la venta.");
    if (ventaEnModificacion.estado === "ANULADO") throw new Error("Una venta anulada no puede modificarse.");

    const viajeActual = todosViajes.find(viaje =>
      String(viaje.id) === String(ventaEnModificacion.idViaje)
    );
    if (!viajeActual || !viajesProgramados.some(viaje =>
      String(viaje.id) === String(ventaEnModificacion.idViaje)
    )) {
      throw new Error("El viaje de esta venta ya no está programado y no se puede modificar.");
    }

    const origen = document.getElementById("origenModificar");
    origen.innerHTML = '<option value="">Seleccione origen</option>';
    [...new Set(viajesProgramados.map(viaje => viaje.origen).filter(Boolean))]
        .sort((a, b) => a.localeCompare(b))
        .forEach(ciudad => origen.add(new Option(ciudad, ciudad)));
    origen.value = viajeActual.origen;
    actualizarDestinosModificar(viajeActual.destino);
    document.getElementById("fechaModificar").value = viajeActual.fechaSalida;
    document.getElementById("resumenVentaModificar").textContent =
        `${ventaEnModificacion.nombreCliente || "Pasajero"} · DNI ${ventaEnModificacion.dniCliente || "—"} · Asiento ${ventaEnModificacion.numeroAsiento} · Total actual S/ ${Number(ventaEnModificacion.total || 0).toFixed(2)}`;
    document.getElementById("metodoAjuste").value = "";
    bootstrap.Modal.getOrCreateInstance(document.getElementById("modalModificarVenta")).show();
    await buscarViajesModificar();
  } catch (errorCarga) {
    mostrar(errorCarga.message || "No se pudo abrir la modificación del pasaje.", true);
  }
}

document.getElementById("origenModificar").addEventListener("change", () => {
  actualizarDestinosModificar();
  reiniciarBusquedaModificar();
});
document.getElementById("destinoModificar").addEventListener("change", reiniciarBusquedaModificar);
document.getElementById("fechaModificar").addEventListener("change", reiniciarBusquedaModificar);
document.getElementById("btnBuscarViajeModificar").addEventListener("click", buscarViajesModificar);
document.getElementById("viajeModificar").addEventListener("change", cargarAsientosCambio);
document.getElementById("formModificarVenta").addEventListener("submit", async event => {
  event.preventDefault();
  const error = document.getElementById("errorModificarVenta");
  error.classList.add("d-none");
  error.textContent = "";
  if (!ventaEnModificacion || asientoCambioSeleccionado == null) {
    mostrarErrorModificar("Seleccione un asiento disponible en el mapa.");
    return;
  }
  const viaje = viajesProgramados.find(v =>
    String(v.id) === document.getElementById("viajeModificar").value
  );
  if (!viaje) {
    mostrarErrorModificar("Seleccione un viaje programado.");
    return;
  }
  const diferencia = Math.round((Number(viaje.precio) - Number(ventaEnModificacion.total)) * 100);
  const metodo = document.getElementById("metodoAjuste").value;
  if (diferencia !== 0 && ventaEnModificacion.estado !== "PENDIENTE" && !metodo) {
    mostrarErrorModificar("Seleccione cómo cobrar o reembolsar la diferencia.");
    return;
  }

  const boton = document.getElementById("btnConfirmarModificar");
  boton.disabled = true;
  try {
    const respuesta = await fetch(`/api/ventas/${ventaEnModificacion.id}/reprogramar`, {
      method: "PUT",
      headers: {"Content-Type": "application/json", "X-XSRF-TOKEN": await csrf()},
      body: JSON.stringify({
        idViaje: Number(viaje.id),
        numeroAsiento: asientoCambioSeleccionado,
        metodoAjuste: metodo || null
      })
    });
    if (!respuesta.ok) throw new Error(await mensajeRespuesta(respuesta, "No se pudo modificar la venta."));
    const resultado = await respuesta.json();
    bootstrap.Modal.getOrCreateInstance(document.getElementById("modalModificarVenta")).hide();
    const monto = Number(resultado.montoAjuste || 0).toFixed(2);
    if (resultado.tipoAjuste === "COBRO") {
      mostrar(`Pasaje modificado. Se cobró S/ ${monto} adicional por ${resultado.metodoAjuste}.`);
    } else if (resultado.tipoAjuste === "REEMBOLSO") {
      mostrar(`Pasaje modificado. Se reembolsó S/ ${monto} por ${resultado.metodoAjuste}.`);
    } else if (resultado.tipoAjuste === "ACTUALIZACION_PENDIENTE") {
      mostrar(`Pasaje modificado. El monto pendiente ahora es S/ ${Number(resultado.venta.total).toFixed(2)}.`);
    } else {
      mostrar("Pasaje modificado sin diferencia de precio.");
    }
    await cargarDisponibilidad();
    await cargarVentas();
  } catch (errorCambio) {
    mostrarErrorModificar(errorCambio.message || "No se pudo modificar la venta.");
  } finally {
    boton.disabled = false;
  }
});

// Funciones para ver comprobantes históricos desde operaciones recientes
async function verComprobanteVenta(idVenta) {
  const ventas = await (await fetch("/api/ventas")).json().catch(() => []);
  const v = ventas.find(item => item.id === idVenta);
  if (!v) return mostrar("No se encontró la venta.", true);

  const viaje = todosViajes.find(item => String(item.id) === String(v.idViaje));

  restaurarEtiquetasComprobanteVenta();
  document.getElementById("lblComprobanteCodigo").textContent = v.comprobante || "CB-GENERADO";
  document.getElementById("lblComprobanteCliente").textContent = v.nombreCliente || "Cliente";

  document.getElementById("lblComprobanteRuta").textContent = viaje
      ? `${viaje.origen} → ${viaje.destino}` : `Viaje #${v.idViaje}`;
  document.getElementById("lblComprobanteFechaHora").textContent = viaje
      ? `${viaje.fechaSalida} ${viaje.horaSalida || ""}` : "-";
  document.getElementById("lblComprobanteDetalle").textContent = "Asiento #" + v.numeroAsiento;
  document.getElementById("lblComprobanteMetodo").textContent = v.metodoPago === "PENDIENTE" ? "Pendiente / App" : (v.metodoPago || "EFECTIVO");
  document.getElementById("lblComprobanteTotal").textContent = "S/ " + Number(v.total || 0).toFixed(2);

  const modalHeader = document.getElementById("modalHeader");
  const lblModalTitulo = document.getElementById("lblModalTitulo");

  if (v.estado === "PENDIENTE") {
    modalHeader.className = "modal-header bg-warning text-dark";
    lblModalTitulo.innerHTML = `<i class="bi bi-clock-history"></i> Venta Pendiente (App)`;
  } else {
    modalHeader.className = "modal-header bg-success text-white";
    lblModalTitulo.innerHTML = `<i class="bi bi-check-circle-fill"></i> Comprobante de Venta`;
  }

  const modalComprobante = new bootstrap.Modal(document.getElementById('modalComprobante'));
  modalComprobante.show();
}

async function cargarOperacionesRecientes() {
  const respuesta = await fetch("/api/ventas");
  if (!respuesta.ok) {
    throw new Error(await mensajeRespuesta(respuesta, "No se pudieron cargar las ventas recientes."));
  }
  const ventas = await respuesta.json();
  const ventasHtml = ventas.filter(v => v.estado !== "ANULADO").slice(-5).reverse().map(v => {
    const viaje = todosViajes.find(item => String(item.id) === String(v.idViaje));
    const recorrido = viaje
        ? `${viaje.origen || "-"} → ${viaje.destino || "-"}`
        : `Viaje #${v.idViaje}`;
    const fechaHora = viaje
        ? `${viaje.fechaSalida || ""} ${viaje.horaSalida || ""}`.trim()
        : "";
    const estado = (v.estado || "").toUpperCase();
    const claseEstado = estado === "PAGADO"
        ? "text-bg-success"
        : estado === "PENDIENTE"
            ? "text-bg-warning"
            : ["ANULADO", "CANCELADO"].includes(estado)
                ? "text-bg-danger"
                : "text-bg-secondary";
    return `<div class="list-group-item">
      <div class="d-flex justify-content-between gap-2">
        <strong>${escaparHtml(v.comprobante || `Pasaje #${v.id}`)}</strong>
        <span class="badge ${claseEstado}">${escaparHtml(v.estado || "SIN ESTADO")}</span>
      </div>
      <div>${escaparHtml(recorrido)}</div>
      <div><small>${escaparHtml(fechaHora)}</small></div>
      <div>${escaparHtml(v.nombreCliente || "Cliente")}${v.dniCliente ? ` · DNI: ${escaparHtml(v.dniCliente)}` : ""} · Asiento ${v.numeroAsiento}</div>
      <div class="mt-2 d-flex flex-wrap gap-2">
        <button class="btn btn-outline-secondary btn-sm" type="button" onclick="verComprobanteVenta(${v.id})"><i class="bi bi-eye"></i> Ver comprobante</button>
        <button class="btn btn-outline-primary btn-sm" type="button" onclick="modificarVenta(${v.id})">Modificar</button>
        <button class="btn btn-outline-danger btn-sm" type="button" onclick="anularVenta(${v.id})">Cancelar venta</button>
      </div>
    </div>`;
  }).join("");

  document.getElementById("operacionesRecientes").innerHTML =
      ventasHtml || '<div class="list-group-item text-muted">Sin operaciones recientes.</div>';
}

const parametrosPagina = new URLSearchParams(window.location.search);
document.getElementById("modalModificarVenta").addEventListener("hidden.bs.modal", () => {
  const desdeGestion = window.__taquillaVolverGestion
      || parametrosPagina.get("desdeGestionPasajes") === "1";
  if (!desdeGestion) return;

  const dni = window.__taquillaDniGestion || parametrosPagina.get("dni");
  window.__taquillaVolverGestion = false;
  window.__taquillaDniGestion = "";
  const query = new URLSearchParams();
  if (/^\d{8}$/.test(dni || "")) query.set("dni", dni);

  if (typeof window.cambiarVistaTaquilla === "function") {
    window.cambiarVistaTaquilla("pasajes", query);
  } else {
    const cadenaQuery = query.toString();
    window.location.replace(`/gestion-pasajes.html${cadenaQuery ? `?${cadenaQuery}` : ""}`);
  }
});

window.taquillaInicializacion = cargarViajes().then(async () => {
  await cargarVentas();
}).catch(error => mostrar(error.message || "No se pudieron cargar los viajes.", true));

const hoy = new Date();
document.getElementById("fechaViaje").min =
    `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, "0")}-${String(hoy.getDate()).padStart(2, "0")}`;

// Actualiza las ventas recientes para incluir pagos recibidos desde la cuenta del cliente.
setInterval(() => {
  if (!document.hidden) cargarVentas().catch(error => mostrar(error.message || "No se pudieron actualizar las ventas.", true));
}, 10000);