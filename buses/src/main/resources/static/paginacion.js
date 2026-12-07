document.addEventListener("DOMContentLoaded", () => {
    document.querySelectorAll("table[data-paginar]").forEach(iniciarPaginacion);
});

function iniciarPaginacion(tabla) {
    const tbody = tabla.querySelector("tbody");
    if (!tbody) return;

    const filasPorPagina = parseInt(tabla.dataset.paginar, 10) || 7;
    let paginaActual = 1;
    let pendiente = false;

    // Crea la barra de paginación debajo de la tabla (o de .table-responsive)
    const contenedor = tabla.closest(".table-responsive") || tabla;
    const nav = document.createElement("nav");
    nav.className = "d-flex justify-content-between align-items-center mt-3";
    nav.innerHTML = `
        <button type="button" class="btn btn-outline-secondary btn-sm btn-pag-ant">
            <i class="bi bi-chevron-left"></i> Anterior
        </button>
        <span class="small fw-semibold text-muted pag-info">Página 1 de 1</span>
        <button type="button" class="btn btn-outline-secondary btn-sm btn-pag-sig">
            Siguiente <i class="bi bi-chevron-right"></i>
        </button>`;
    contenedor.insertAdjacentElement("afterend", nav);

    const btnAnt = nav.querySelector(".btn-pag-ant");
    const btnSig = nav.querySelector(".btn-pag-sig");
    const info = nav.querySelector(".pag-info");

    function renderizar() {
        const filas = Array.from(tbody.querySelectorAll(":scope > tr"));
        const total = filas.length;
        const totalPaginas = Math.max(1, Math.ceil(total / filasPorPagina));

        if (paginaActual > totalPaginas) paginaActual = totalPaginas;

        const inicio = (paginaActual - 1) * filasPorPagina;
        const fin = inicio + filasPorPagina;

        filas.forEach((fila, i) => {
            fila.style.display = (i >= inicio && i < fin) ? "" : "none";
        });

        nav.classList.toggle("d-none", total === 0);
        info.textContent = `Página ${paginaActual} de ${totalPaginas} (${total} registros)`;
        btnAnt.disabled = paginaActual <= 1;
        btnSig.disabled = paginaActual >= totalPaginas;
    }

    btnAnt.addEventListener("click", () => {
        if (paginaActual > 1) {
            paginaActual--;
            renderizar();
        }
    });

    btnSig.addEventListener("click", () => {
        paginaActual++;
        renderizar();
    });

    // Detecta automáticamente cuando el JS de la página carga o filtra nuevas filas
    const observer = new MutationObserver(() => {
        if (pendiente) return;
        pendiente = true;
        requestAnimationFrame(() => {
            pendiente = false;
            paginaActual = 1;
            renderizar();
        });
    });

    observer.observe(tbody, { childList: true });
    renderizar();
}