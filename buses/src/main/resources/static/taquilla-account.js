(() => {
  if (window.parent !== window && typeof window.parent.cambiarVistaTaquilla === "function") return;

  const saludo = document.getElementById("saludoTaquillero");
  const botonSalir = document.getElementById("btnSalir");
  const mensaje = document.getElementById("mensaje");

  function mostrarError(texto) {
    if (!mensaje) return;
    mensaje.className = "alert alert-danger";
    mensaje.textContent = texto;
  }

  async function obtenerCsrf() {
    const respuesta = await fetch("/api/auth/csrf");
    if (!respuesta.ok) throw new Error("No se pudo validar la sesión.");
    return (await respuesta.json()).token;
  }

  fetch("/api/auth/me")
    .then(async respuesta => {
      if (!respuesta.ok) throw new Error("No se pudo cargar el nombre del taquillero.");
      const usuario = await respuesta.json();
      saludo.textContent = `Hola, ${usuario.nombre || usuario.correo}`;
    })
    .catch(error => mostrarError(error.message));

  botonSalir.addEventListener("click", async () => {
    botonSalir.disabled = true;
    try {
      const respuesta = await fetch("/api/auth/logout", {
        method: "POST",
        headers: { "X-XSRF-TOKEN": await obtenerCsrf() }
      });
      if (!respuesta.ok) throw new Error("No se pudo cerrar la sesión.");
      window.location.assign("/login.html");
    } catch (error) {
      botonSalir.disabled = false;
      mostrarError(error.message || "No se pudo cerrar la sesión.");
    }
  });
})();
