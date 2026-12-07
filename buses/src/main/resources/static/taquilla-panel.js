(() => {
  const vistas = {
    venta: { panel: document.getElementById("vistaVenta") },
    pasajes: {
      panel: document.getElementById("vistaPasajes"),
      ruta: "/gestion-pasajes.html"
    },
    encomiendas: {
      panel: document.getElementById("vistaEncomiendas"),
      ruta: "/gestion-encomiendas.html"
    }
  };
  const botones = [...document.querySelectorAll("[data-taquilla-view]")];

  function leerParametros(valor) {
    if (valor instanceof URLSearchParams) return new URLSearchParams(valor);
    return new URLSearchParams(String(valor || "").replace(/^\?/, ""));
  }

  function actualizarDireccion(vista, parametros) {
    const query = new URLSearchParams(parametros);
    query.set("vista", vista);
    const sufijo = query.toString();
    window.history.replaceState(null, "", `${window.location.pathname}${sufijo ? `?${sufijo}` : ""}`);
  }

  function cambiarVistaTaquilla(vista, valoresQuery = "") {
    const seleccion = vistas[vista] ? vista : "venta";
    const parametros = leerParametros(valoresQuery);

    botones.forEach(boton => {
      const activo = boton.dataset.taquillaView === seleccion;
      boton.classList.toggle("active", activo);
      boton.setAttribute("aria-selected", String(activo));
    });

    Object.entries(vistas).forEach(([nombre, definicion]) => {
      definicion.panel.hidden = nombre !== seleccion;
    });
    actualizarDireccion(seleccion, parametros);

    const definicion = vistas[seleccion];
    if (definicion.ruta && definicion.panel.dataset.cargado !== "true") {
      const url = new URL(definicion.ruta, window.location.origin);
      url.searchParams.set("embed", "1");
      parametros.forEach((valor, clave) => {
        if (clave !== "vista") url.searchParams.set(clave, valor);
      });
      definicion.panel.src = `${url.pathname}${url.search}`;
      definicion.panel.dataset.cargado = "true";
    }
  }

  window.cambiarVistaTaquilla = cambiarVistaTaquilla;
  window.abrirModificacionDesdeGestion = async id => {
    window.__taquillaVolverGestion = false;
    window.__taquillaDniGestion = "";
    try {
      await window.taquillaInicializacion;
      await window.modificarVenta(Number(id));
    } catch (error) {
      const mensaje = document.getElementById("mensaje");
      mensaje.className = "alert alert-danger";
      mensaje.textContent = error.message || "No se pudo abrir la modificación del pasaje.";
    }
  };

  window.mostrarComprobanteEncomiendaTaquilla = datos => {
    const etiquetas = {
      lblTituloPersona: "Remitente:",
      lblTituloDetalle: "Destinatario:",
      lblTituloRuta: "Viaje:",
      lblTituloFechaHora: "Contenido:",
      lblTituloMetodo: "Estado:",
      lblTituloTotal: "Precio:"
    };
    Object.entries(etiquetas).forEach(([id, texto]) => {
      document.getElementById(id).innerHTML = `<strong>${texto}</strong>`;
    });

    document.getElementById("lblComprobanteCodigo").textContent = `ENC-${datos.id}`;
    document.getElementById("lblComprobanteCliente").textContent = datos.remitente || "-";
    document.getElementById("lblComprobanteDetalle").textContent = datos.destinatario || "-";
    document.getElementById("lblComprobanteRuta").textContent = datos.viaje || "Sin viaje asignado";
    document.getElementById("lblComprobanteFechaHora").textContent = datos.contenido || "Paquete";
    document.getElementById("lblComprobanteMetodo").textContent = datos.estado || "-";
    document.getElementById("lblComprobanteTotal").textContent = datos.precio || "S/ 0.00";
    document.getElementById("modalHeader").className = "modal-header bg-success text-white";
    document.getElementById("lblModalTitulo").innerHTML =
      '<i class="bi bi-box-seam me-1"></i> Comprobante de encomienda';
    bootstrap.Modal.getOrCreateInstance(document.getElementById("modalComprobante")).show();
  };

  window.addEventListener("message", event => {
    if (event.origin !== window.location.origin || !event.data
        || event.data.tipo !== "taquilla-altura") return;
    const frame = Object.values(vistas)
      .map(definicion => definicion.panel)
      .find(panel => panel instanceof HTMLIFrameElement && panel.contentWindow === event.source);
    const altura = Number(event.data.altura);
    if (frame && Number.isFinite(altura) && altura > 0) {
      frame.style.height = `${Math.ceil(altura)}px`;
    }
  });

  botones.forEach(boton => {
    boton.addEventListener("click", () => cambiarVistaTaquilla(boton.dataset.taquillaView));
  });

  const parametrosIniciales = new URLSearchParams(window.location.search);
  const vistaInicial = vistas[parametrosIniciales.get("vista")]
    ? parametrosIniciales.get("vista")
    : "venta";
  parametrosIniciales.delete("vista");

  if (vistaInicial === "venta" && parametrosIniciales.has("modificarVenta")) {
    window.abrirModificacionDesdeGestion(
      Number(parametrosIniciales.get("modificarVenta")),
      parametrosIniciales.get("dni")
    );
  } else {
    cambiarVistaTaquilla(vistaInicial, parametrosIniciales);
  }
})();
