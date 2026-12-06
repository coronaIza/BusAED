package com.agencia.buses.controlador;

import java.util.Map;
import java.util.NoSuchElementException;
import java.time.LocalDate;
import java.util.List;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.agencia.buses.modelo.Viaje;
import com.agencia.buses.negocio.IViajeNegocio;
import com.agencia.buses.negocio.IReservaNegocio;
// Se Agrego el import
import com.agencia.buses.dao.VentaRepositorio;

// REEMPLAZA al ViajeControlador anterior (el que devolvía datos de ejemplo).
// Mantiene GET /api/viajes, así que pasajero.js sigue funcionando, ahora con datos reales.
@RestController
@RequestMapping("/api/viajes")
public class ViajeControlador {

    private final IViajeNegocio negocio;
    private final IReservaNegocio reservaNegocio;
    private final VentaRepositorio ventaRepositorio;

    public ViajeControlador(IViajeNegocio negocio, IReservaNegocio reservaNegocio, VentaRepositorio ventaRepositorio) {
        this.negocio = negocio;
        this.reservaNegocio = reservaNegocio;
        this.ventaRepositorio = ventaRepositorio;
    }

    // GET /api/viajes -> horarios disponibles (cliente y admin)
    @GetMapping
    public ResponseEntity<?> listar() {
        try {
            return ResponseEntity.ok(negocio.listar());
        } catch (Exception e) {
            return responderError(e);
        }
    }

    // GET /api/viajes/mi-hoja -> hoja de ruta del chofer que inició sesión (solo CHOFER)
    // "Authentication" lo entrega Spring Security: getName() es el correo del usuario logueado.
    @GetMapping("/mi-hoja")
    public ResponseEntity<?> miHoja(Authentication autenticacion) {
        try {
            return ResponseEntity.ok(negocio.listarMiHoja(autenticacion.getName()));
        } catch (Exception e) {
            return responderError(e);
        }
    }

    // PATCH /api/viajes/mi-hoja/{id}/estado  con  {"estado":"EN CURSO"}  (solo CHOFER, solo sus viajes)
    @PatchMapping("/mi-hoja/{id}/estado")
    public ResponseEntity<?> cambiarMiEstado(@PathVariable Integer id, @RequestBody Map<String, String> cuerpo,
                                             Authentication autenticacion) {
        try {
            return ResponseEntity.ok(negocio.cambiarEstadoMiViaje(
                    autenticacion.getName(), id, cuerpo == null ? null : cuerpo.get("estado")));
        } catch (Exception e) {
            return responderError(e);
        }
    }

    // GET /api/viajes/{id}
    @GetMapping("/{id}")
    public ResponseEntity<?> obtenerPorId(@PathVariable Integer id) {
        try {
            return ResponseEntity.ok(negocio.obtenerPorId(id));
        } catch (Exception e) {
            return responderError(e);
        }
    }

    @GetMapping("/{id}/pasajeros")
    public ResponseEntity<?> pasajeros(@PathVariable Integer id) {
        try {
            var enMemoria = reservaNegocio.listarPorViaje(id);
            var pagadosBd = ventaRepositorio.findByIdViajeAndEstadoNot(id, "ANULADO").stream()
                    .filter(v -> "PAGADO".equalsIgnoreCase(v.getEstado())
                            || "COMPLETADO".equalsIgnoreCase(v.getEstado()))
                    .map(v -> {
                        var estadoAbordaje = enMemoria.stream()
                                .filter(r -> v.getNumeroAsiento().equals(r.getNumeroAsiento()))
                                .map(r -> r.getEstadoAbordaje())
                                .findFirst()
                                .orElse("NO ABORDADO");
                        return Map.<String, Object>of(
                                "id", v.getIdReserva() != null ? v.getIdReserva() : v.getId(),
                                "numeroAsiento", v.getNumeroAsiento(),
                                "nombrePasajero", v.getNombreCliente() != null ? v.getNombreCliente() : "Pasajero",
                                "comprobante", v.getComprobante() != null ? v.getComprobante() : "-",
                                "estadoAbordaje", estadoAbordaje);
                    })
                    .sorted((a, b) -> Integer.compare((Integer) a.get("numeroAsiento"),
                            (Integer) b.get("numeroAsiento")))
                    .toList();
            return ResponseEntity.ok(pagadosBd);
        } catch (Exception e) {
            return responderError(e);
        }
    }
    // GET /api/viajes/chofer/{idChofer} -> hoja de ruta de CUALQUIER chofer (solo ADMIN)
    @GetMapping("/chofer/{idChofer}")
    public ResponseEntity<?> listarPorChofer(@PathVariable Integer idChofer) {
        try {
            return ResponseEntity.ok(negocio.listarPorChofer(idChofer));
        } catch (Exception e) {
            return responderError(e);
        }
    }

    // POST /api/viajes -> programar un viaje (admin)
    @PostMapping
    public ResponseEntity<?> registrar(@RequestBody Viaje viaje) {
        try {
            return ResponseEntity.status(HttpStatus.CREATED).body(negocio.registrar(viaje));
        } catch (Exception e) {
            return responderError(e);
        }
    }

    // Programacion automatica - alogritmo voraz
    public record ProgramacionAutoRequest(
            Integer idRuta,
            LocalDate fechaInicio,
            LocalDate fechaFin,
            List<String> horarios,
            Integer margenDescansoHoras
    ) {}

    // POST /api/viajes/programar-automatico -> genera viajes con PriorityQueue + intervalos (solo ADMIN)
    @PostMapping("/programar-automatico")
    public ResponseEntity<?> programarAutomatico(@RequestBody ProgramacionAutoRequest req) {
        try {
            int margen = (req.margenDescansoHoras() == null || req.margenDescansoHoras() < 1)
                    ? 2 : req.margenDescansoHoras();
            return ResponseEntity.status(HttpStatus.CREATED).body(
                    negocio.programarAutomatico(req.idRuta(), req.fechaInicio(), req.fechaFin(), req.horarios(), margen)
            );
        } catch (Exception e) {
            return responderError(e);
        }
    }

    // PUT /api/viajes/{id} -> reprogramar o cambiar bus/chofer (admin)
    @PutMapping("/{id}")
    public ResponseEntity<?> actualizar(@PathVariable Integer id, @RequestBody Viaje viaje) {
        try {
            return ResponseEntity.ok(negocio.actualizar(id, viaje));
        } catch (Exception e) {
            return responderError(e);
        }
    }

    // PATCH /api/viajes/{id}/estado  con  {"estado":"EN CURSO"}  -> iniciar / finalizar / cancelar
    @PatchMapping("/{id}/estado")
    public ResponseEntity<?> cambiarEstado(@PathVariable Integer id, @RequestBody Map<String, String> cuerpo) {
        try {
            return ResponseEntity.ok(negocio.cambiarEstado(id, cuerpo == null ? null : cuerpo.get("estado")));
        } catch (Exception e) {
            return responderError(e);
        }
    }

    // DELETE /api/viajes/{id}
    @DeleteMapping("/{id}")
    public ResponseEntity<?> eliminar(@PathVariable Integer id) {
        try {
            negocio.eliminar(id);
            return ResponseEntity.noContent().build();
        } catch (Exception e) {
            return responderError(e);
        }
    }

    private ResponseEntity<?> responderError(Exception e) {
        if (e instanceof IllegalArgumentException) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(Map.of("error", e.getMessage()));
        }
        if (e instanceof NoSuchElementException) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("error", e.getMessage()));
        }
        return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                .body(Map.of("error", "Error interno del servidor: " + e.getMessage()));
    }
}
