(() => {
  if (window.parent === window || typeof window.parent.cambiarVistaTaquilla !== "function") return;

  document.body.classList.add("taquilla-embedded");
  document.querySelector(".navbar")?.setAttribute("hidden", "");
  document.querySelector(".yl-footer")?.setAttribute("hidden", "");
  document.querySelector("main > .yl-heading")?.setAttribute("hidden", "");
  document.querySelector(".taquilla-return-panel")?.setAttribute("hidden", "");

  const destinos = new Map([
    ["/taquilla.html", "venta"],
    ["/gestion-pasajes.html", "pasajes"],
    ["/gestion-encomiendas.html", "encomiendas"]
  ]);
  document.addEventListener("click", event => {
    const enlace = event.target.closest("a[href]");
    if (!enlace) return;
    const url = new URL(enlace.href, window.location.href);
    if (url.origin !== window.location.origin) return;
    const vista = destinos.get(url.pathname);
    if (!vista) return;

    event.preventDefault();
    url.searchParams.delete("embed");
    window.parent.cambiarVistaTaquilla(vista, url.searchParams);
  }, true);

  let ultimaAltura = 0;
  let pendiente = false;
  const enviarAltura = () => {
    if (pendiente) return;
    pendiente = true;
    requestAnimationFrame(() => {
      pendiente = false;
      const altura = Math.max(
        document.documentElement.scrollHeight,
        document.body.scrollHeight
      );
      if (Math.abs(altura - ultimaAltura) < 4) return;
      ultimaAltura = altura;
      window.parent.postMessage({ tipo: "taquilla-altura", altura }, window.location.origin);
    });
  };

  window.addEventListener("load", enviarAltura);
  window.addEventListener("resize", enviarAltura);
  if (window.ResizeObserver) new ResizeObserver(enviarAltura).observe(document.body);
  new MutationObserver(enviarAltura).observe(document.body, {
    childList: true,
    subtree: true,
    attributes: true
  });
  enviarAltura();
})();
