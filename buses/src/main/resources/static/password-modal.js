(() => {
  if (window.parent !== window && typeof window.parent.cambiarVistaTaquilla === "function") return;

  const botonSalir = document.querySelector("#btnSalir, #btnCerrarSesion");
  if (!botonSalir) return;

  const navbar = botonSalir.closest(".navbar");
  const esAdmin = navbar && navbar.classList.contains("bg-dark");
  const colorModal = esAdmin ? "bg-dark" : "bg-primary";
  const listaOpciones = navbar && navbar.querySelector(".navbar-nav");
  if (esAdmin && listaOpciones) {
    const itemOtros = document.createElement("li");
    itemOtros.className = "nav-item dropdown yl-admin-otros";
    itemOtros.innerHTML = `
      <button class="nav-link dropdown-toggle" type="button"
              data-bs-toggle="dropdown" aria-expanded="false">
        <i class="bi bi-three-dots me-1"></i> Otros
      </button>
      <ul class="dropdown-menu">
        <li><button class="dropdown-item" type="button" data-bs-toggle="modal" data-bs-target="#modalCambioClave">
          <i class="bi bi-key me-2"></i>Cambiar contraseña
        </button></li>
        <li><button class="dropdown-item" type="button" data-bs-toggle="modal" data-bs-target="#modalSolicitudesRestablecimiento">
          <i class="bi bi-shield-check me-2"></i>Solicitudes de restablecimiento
        </button></li>
      </ul>`;
    listaOpciones.appendChild(itemOtros);
  } else {
    const menuCuenta = document.createElement("div");
    menuCuenta.className = "dropdown";
    menuCuenta.innerHTML = `
      <button class="btn btn-outline-light btn-sm dropdown-toggle" type="button"
              data-bs-toggle="dropdown" aria-expanded="false">
        <i class="bi bi-person-gear me-1"></i> Cuenta
      </button>
      <ul class="dropdown-menu dropdown-menu-end">
        <li><button class="dropdown-item" type="button" data-bs-toggle="modal" data-bs-target="#modalCambioClave">
          <i class="bi bi-key me-2"></i>Cambiar contraseña
        </button></li>
      </ul>`;
    botonSalir.parentElement.insertBefore(menuCuenta, botonSalir);
  }

  document.body.insertAdjacentHTML("beforeend", `
    <div class="modal fade" id="modalCambioClave" tabindex="-1" aria-hidden="true">
      <div class="modal-dialog modal-dialog-centered">
        <div class="modal-content border-0 shadow">
          <form id="formCambioClave">
            <div class="modal-header ${colorModal} text-white">
              <h5 class="modal-title"><i class="bi bi-shield-lock me-2"></i>Cambiar contraseña</h5>
              <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal" aria-label="Cerrar"></button>
            </div>
            <div class="modal-body">
              <p class="text-muted small">Por seguridad, confirma tu contraseña actual y escribe una nueva de 8 a 72 caracteres.</p>
              <div class="mb-3">
                <label for="claveActual" class="form-label">Contraseña actual</label>
                <input id="claveActual" name="claveActual" type="password" class="form-control"
                       autocomplete="current-password" required>
              </div>
              <div class="mb-3">
                <label for="claveNueva" class="form-label">Nueva contraseña</label>
                <input id="claveNueva" name="claveNueva" type="password" class="form-control"
                       autocomplete="new-password" minlength="8" maxlength="72" required>
              </div>
              <div class="mb-3">
                <label for="confirmacionClave" class="form-label">Confirma la nueva contraseña</label>
                <input id="confirmacionClave" name="confirmacion" type="password" class="form-control"
                       autocomplete="new-password" minlength="8" maxlength="72" required>
              </div>
              <div id="mensajeCambioClave" class="alert d-none mb-0" role="status" aria-live="polite"></div>
            </div>
            <div class="modal-footer">
              <button type="button" class="btn btn-outline-secondary" data-bs-dismiss="modal">Cancelar</button>
              <button id="btnGuardarClave" type="submit" class="btn ${esAdmin ? "btn-dark" : "btn-primary"}">
                Actualizar contraseña
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  `);

  if (esAdmin) {
    document.body.insertAdjacentHTML("beforeend", `
      <div class="modal fade" id="modalSolicitudesRestablecimiento" tabindex="-1" aria-hidden="true">
        <div class="modal-dialog modal-lg modal-dialog-centered modal-dialog-scrollable">
          <div class="modal-content border-0 shadow">
            <div class="modal-header bg-dark text-white">
              <h5 class="modal-title"><i class="bi bi-shield-check me-2"></i>Solicitudes de restablecimiento</h5>
              <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal" aria-label="Cerrar"></button>
            </div>
            <div class="modal-body">
              <p class="small text-muted">Verifica la identidad del solicitante por un canal externo antes de aprobar. El código se mostrará una sola vez y deberás entregarlo personalmente o por un canal seguro.</p>
              <div id="codigoRestablecimientoGenerado" class="alert alert-warning d-none" role="status"></div>
              <div id="listaSolicitudesRestablecimiento">
                <div class="text-muted">Cargando solicitudes...</div>
              </div>
            </div>
            <div class="modal-footer">
              <button type="button" class="btn btn-outline-secondary" data-bs-dismiss="modal">Cerrar</button>
            </div>
          </div>
        </div>
      </div>
    `);
  }

  const formulario = document.getElementById("formCambioClave");
  const mensaje = document.getElementById("mensajeCambioClave");
  const botonGuardar = document.getElementById("btnGuardarClave");

  formulario.addEventListener("submit", async event => {
    event.preventDefault();
    const formData = new FormData(formulario);
    const datos = {
      claveActual: formData.get("claveActual"),
      claveNueva: formData.get("claveNueva"),
      confirmacion: formData.get("confirmacion")
    };

    if (datos.claveNueva !== datos.confirmacion) {
      mensaje.className = "alert alert-danger mb-0";
      mensaje.textContent = "La confirmación no coincide.";
      return;
    }

    botonGuardar.disabled = true;
    mensaje.className = "alert d-none mb-0";
    try {
      const respuestaCsrf = await fetch("/api/auth/csrf");
      if (!respuestaCsrf.ok) throw new Error("No se pudo validar la sesión.");
      const tokenCsrf = (await respuestaCsrf.json()).token;
      const respuesta = await fetch("/api/auth/cambiar-clave", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-XSRF-TOKEN": tokenCsrf
        },
        body: JSON.stringify(datos)
      });
      const resultado = await respuesta.json().catch(() => ({}));
      if (!respuesta.ok) {
        throw new Error(resultado.error || `No se pudo actualizar la contraseña (HTTP ${respuesta.status}).`);
      }

      formulario.reset();
      mensaje.className = "alert alert-success mb-0";
      mensaje.textContent = resultado.mensaje || "Contraseña actualizada correctamente.";
    } catch (error) {
      mensaje.className = "alert alert-danger mb-0";
      mensaje.textContent = error.message || "No se pudo actualizar la contraseña.";
    } finally {
      botonGuardar.disabled = false;
    }
  });

  document.getElementById("modalCambioClave").addEventListener("hidden.bs.modal", () => {
    formulario.reset();
    mensaje.className = "alert d-none mb-0";
    mensaje.textContent = "";
  });

  if (esAdmin) inicializarSolicitudesRestablecimiento();
})();

function escaparTexto(valor) {
  const elemento = document.createElement("div");
  elemento.textContent = valor == null ? "" : String(valor);
  return elemento.innerHTML;
}

function inicializarSolicitudesRestablecimiento() {
  const lista = document.getElementById("listaSolicitudesRestablecimiento");
  const codigoGenerado = document.getElementById("codigoRestablecimientoGenerado");
  const modal = document.getElementById("modalSolicitudesRestablecimiento");

  async function cargarSolicitudes() {
    lista.innerHTML = '<div class="text-muted">Cargando solicitudes...</div>';
    try {
      const respuesta = await fetch("/api/auth/solicitudes-restablecimiento");
      const datos = await respuesta.json().catch(() => ({}));
      if (!respuesta.ok) {
        throw new Error(datos.error || `No se pudieron cargar las solicitudes (HTTP ${respuesta.status}).`);
      }
      if (!datos.length) {
        lista.innerHTML = '<div class="alert alert-light border mb-0">No hay solicitudes pendientes.</div>';
        return;
      }

      lista.innerHTML = datos.map(solicitud => `
        <div class="border rounded-3 p-3 mb-2">
          <div class="fw-semibold">${escaparTexto(solicitud.correo)}</div>
          <div class="small">${escaparTexto(solicitud.nombre || "Nombre no disponible")} · ${escaparTexto(solicitud.rol || "Rol no disponible")}</div>
          <div class="small text-muted">Solicitud #${solicitud.id} · ${escaparTexto(
            solicitud.fechaSolicitud ? new Date(solicitud.fechaSolicitud).toLocaleString("es-PE") : ""
          )}</div>
          <button type="button" class="btn btn-success btn-sm mt-2"
                  data-aprobar-restablecimiento="${solicitud.id}">
            <i class="bi bi-check-circle me-1"></i>Verificar identidad y generar código
          </button>
        </div>
      `).join("");
      lista.querySelectorAll("[data-aprobar-restablecimiento]").forEach(botonAprobar => {
        botonAprobar.addEventListener("click", () =>
          aprobarSolicitud(Number(botonAprobar.dataset.aprobarRestablecimiento), botonAprobar));
      });
    } catch (error) {
      lista.innerHTML = `<div class="alert alert-danger mb-0">${escaparTexto(
        error.message || "No se pudieron cargar las solicitudes."
      )}</div>`;
    }
  }

  async function aprobarSolicitud(id, botonAprobar) {
    if (!confirm("Confirma solo después de verificar la identidad del solicitante por un canal externo. ¿Generar el código?")) {
      return;
    }

    botonAprobar.disabled = true;
    try {
      const respuestaCsrf = await fetch("/api/auth/csrf");
      if (!respuestaCsrf.ok) throw new Error("No se pudo validar la sesión.");
      const tokenCsrf = (await respuestaCsrf.json()).token;
      const respuesta = await fetch(`/api/auth/solicitudes-restablecimiento/${id}/aprobar`, {
        method: "POST",
        headers: {"Content-Type": "application/json", "X-XSRF-TOKEN": tokenCsrf},
        body: JSON.stringify({identidadVerificada: true})
      });
      const resultado = await respuesta.json().catch(() => ({}));
      if (!respuesta.ok) {
        throw new Error(resultado.error || `No se pudo aprobar la solicitud (HTTP ${respuesta.status}).`);
      }

      codigoGenerado.className = "alert alert-warning";
      codigoGenerado.innerHTML = `
        <strong>Código temporal para ${escaparTexto(resultado.correo)}:</strong>
        <span class="font-monospace fs-4 ms-2">${escaparTexto(resultado.codigo)}</span>
        <div class="small mt-1">${escaparTexto(resultado.mensaje)} Expira: ${escaparTexto(
          new Date(resultado.expira).toLocaleString("es-PE")
        )}.</div>
      `;
      await cargarSolicitudes();
    } catch (error) {
      codigoGenerado.className = "alert alert-danger";
      codigoGenerado.textContent = error.message || "No se pudo aprobar la solicitud.";
    } finally {
      botonAprobar.disabled = false;
    }
  }

  modal.addEventListener("shown.bs.modal", cargarSolicitudes);
}
