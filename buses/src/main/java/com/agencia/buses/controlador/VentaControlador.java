package com.agencia.buses.controlador;

import java.math.BigDecimal;
import java.sql.SQLException;
import java.time.LocalDateTime;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

import org.springframework.transaction.annotation.Transactional;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import com.agencia.buses.modelo.Venta;
import com.agencia.buses.dao.VentaRepositorio;
import com.agencia.buses.negocio.IReservaNegocio;
import com.agencia.buses.negocio.IViajeNegocio;
import com.agencia.buses.modelo.Viaje;

@RestController
@RequestMapping("/api/ventas")
public class VentaControlador {
    private final VentaRepositorio ventas;
    private final IReservaNegocio reservas;
    private final IViajeNegocio viajes;
    private final JdbcTemplate jdbc;

    public VentaControlador(VentaRepositorio ventas, IReservaNegocio reservas,
                            IViajeNegocio viajes, JdbcTemplate jdbc) {
        this.ventas = ventas;
        this.reservas = reservas;
        this.viajes = viajes;
        this.jdbc = jdbc;
    }

    public record CambioVentaRequest(Integer idViaje, Integer numeroAsiento, String metodoAjuste) {}

    @GetMapping
    public ResponseEntity<?> listar() {
        return ResponseEntity.ok(ventas.findAll());
    }

    @GetMapping("/mis-comprobantes")
    public ResponseEntity<?> listarMisComprobantes(java.security.Principal principal) {
        if (principal == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        }
        String correo = principal.getName();
        java.util.List<Venta> misVentas = ventas.findAll().stream()
                .filter(v -> v.getCorreoUsuario() != null && v.getCorreoUsuario().equalsIgnoreCase(correo))
                .toList();
        return ResponseEntity.ok(misVentas);
    }

    @GetMapping("/buscar-dni/{dni}")
    public ResponseEntity<?> buscarPorDni(@PathVariable String dni) {
        if (dni == null || !dni.matches("\\d{8}")) {
            return ResponseEntity.badRequest().body(Map.of("error", "Ingrese un DNI válido de 8 dígitos"));
        }
        return ResponseEntity.ok(ventas.buscarActivasPorDni(
                dni, "%(DNI: " + dni + ")%", "ANULADO"));
    }

    @PostMapping
    public ResponseEntity<?> registrar(@RequestBody Venta venta) {
        if (venta.getIdViaje() == null || venta.getNumeroAsiento() == null || venta.getTotal() == null) {
            return ResponseEntity.badRequest().body(Map.of("error", "Viaje, asiento y total son obligatorios"));
        }
        if (venta.getEstado() == null || venta.getEstado().isEmpty()) {
            venta.setEstado("PAGADO");
        }
        venta.setFechaVenta(LocalDateTime.now());
        venta.setTotal(venta.getTotal().compareTo(BigDecimal.ZERO) <= 0 ? null : venta.getTotal());
        if (venta.getTotal() == null) {
            return ResponseEntity.badRequest().body(Map.of("error", "El total debe ser mayor que cero"));
        }
        Integer idViaje = venta.getIdViaje();
        Integer numeroAsiento = venta.getNumeroAsiento();
        boolean ocupado = ventas.findByIdViajeAndEstadoNot(idViaje, "ANULADO").stream()
                .anyMatch(v -> numeroAsiento.equals(v.getNumeroAsiento()));
        if (ocupado) {
            return ResponseEntity.badRequest().body(Map.of("error", "El asiento ya está ocupado"));
        }
        venta.setComprobante("CB-" + System.currentTimeMillis());
        venta = ventas.save(venta);
        venta.setComprobante("CB-" + venta.getFechaVenta().toLocalDate().toString().replace("-", "")
                + "-" + String.format("%06d", venta.getId()));
        ventas.save(venta);
        return ResponseEntity.status(HttpStatus.CREATED).body(venta);
    }

    @PostMapping("/lote")
    @Transactional
    public ResponseEntity<?> registrarLote(@RequestBody List<Venta> lote) throws SQLException {
        if (lote == null || lote.isEmpty() || lote.size() > 4) {
            return ResponseEntity.badRequest().body(Map.of("error", "Seleccione entre 1 y 4 asientos"));
        }

        if (lote.get(0) == null || lote.get(0).getIdViaje() == null) {
            return ResponseEntity.badRequest().body(Map.of("error", "El viaje es obligatorio"));
        }
        Integer idViaje = lote.get(0).getIdViaje();
        Set<Integer> asientos = new HashSet<>();
        for (Venta venta : lote) {
            if (venta == null || venta.getIdViaje() == null || !venta.getIdViaje().equals(idViaje)
                    || venta.getNumeroAsiento() == null || venta.getTotal() == null
                    || venta.getTotal().compareTo(BigDecimal.ZERO) <= 0) {
                return ResponseEntity.badRequest()
                        .body(Map.of("error", "Cada pasajero debe tener viaje, asiento y total válidos"));
            }
            if (!asientos.add(venta.getNumeroAsiento())) {
                return ResponseEntity.badRequest().body(Map.of("error", "No se puede repetir un asiento"));
            }
            String dni = venta.getDniCliente();
            if (dni == null || !dni.matches("\\d{8}")) {
                return ResponseEntity.badRequest()
                        .body(Map.of("error", "Cada pasajero debe tener un DNI válido de 8 dígitos"));
            }
            String nombreCompleto = normalizarNombre(venta.getNombreCliente());
            if (nombreCompleto.length() < 5 || nombreCompleto.length() > 150
                    || !nombreCompleto.matches("[\\p{L}]+(?:\\s+[\\p{L}]+)+")) {
                return ResponseEntity.badRequest()
                        .body(Map.of("error", "Ingrese nombres y apellidos válidos, usando solo letras"));
            }
            venta.setDniCliente(dni);
            venta.setNombreCliente(nombreCompleto);
        }

        Object disponibles = reservas.consultarDisponibilidad(idViaje).get("disponibles");
        if (!(disponibles instanceof List<?> listaDisponibles) || !listaDisponibles.containsAll(asientos)) {
            return ResponseEntity.badRequest().body(Map.of("error", "Uno de los asientos ya está ocupado"));
        }

        for (Venta venta : lote) {
            if (venta.getEstado() == null || venta.getEstado().isBlank()) {
                venta.setEstado("PAGADO");
            }
            venta.setFechaVenta(LocalDateTime.now());
            venta.setComprobante("CB-" + System.nanoTime() + "-" + venta.getNumeroAsiento());
        }
        List<Venta> registradas = ventas.saveAll(lote);
        for (Venta venta : registradas) {
            venta.setComprobante("CB-" + venta.getFechaVenta().toLocalDate().toString().replace("-", "")
                    + "-" + String.format("%06d", venta.getId()));
        }
        return ResponseEntity.status(HttpStatus.CREATED).body(ventas.saveAll(registradas));
    }

    private String normalizarNombre(String valor) {
        return valor == null ? "" : valor.trim().replaceAll("\\s+", " ");
    }

    @PutMapping("/{id}/reprogramar")
    @Transactional
    public ResponseEntity<?> reprogramar(@PathVariable Integer id, @RequestBody CambioVentaRequest cambios)
            throws SQLException {
        Venta venta = ventas.findById(id).orElse(null);
        if (venta == null) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("error", "Venta no encontrada"));
        }
        if ("ANULADO".equalsIgnoreCase(venta.getEstado())) {
            return ResponseEntity.badRequest().body(Map.of("error", "Una venta anulada no puede modificarse"));
        }
        if (cambios == null || cambios.idViaje() == null || cambios.numeroAsiento() == null
                || cambios.numeroAsiento() <= 0) {
            return ResponseEntity.badRequest().body(Map.of("error", "Seleccione un viaje y un asiento válidos"));
        }

        Viaje nuevoViaje = viajes.obtenerPorId(cambios.idViaje());
        if (!"PROGRAMADO".equalsIgnoreCase(nuevoViaje.getEstado())
                || nuevoViaje.getPrecio() == null || nuevoViaje.getPrecio().compareTo(BigDecimal.ZERO) <= 0) {
            return ResponseEntity.badRequest().body(Map.of("error", "El viaje seleccionado no está disponible"));
        }
        Object disponibles = reservas.consultarDisponibilidad(cambios.idViaje()).get("disponibles");
        boolean esMismoAsiento = venta.getIdViaje().equals(cambios.idViaje())
                && venta.getNumeroAsiento().equals(cambios.numeroAsiento());
        if (!esMismoAsiento && (!(disponibles instanceof List<?> lista) || !lista.contains(cambios.numeroAsiento()))) {
            return ResponseEntity.badRequest().body(Map.of("error", "El asiento seleccionado ya no está disponible"));
        }

        BigDecimal totalAnterior = venta.getTotal();
        BigDecimal nuevoTotal = nuevoViaje.getPrecio();
        BigDecimal diferencia = nuevoTotal.subtract(totalAnterior);
        boolean pendiente = "PENDIENTE".equalsIgnoreCase(venta.getEstado());
        String tipoAjuste = diferencia.signum() > 0 ? "COBRO"
                : diferencia.signum() < 0 ? "REEMBOLSO" : "SIN_DIFERENCIA";
        String metodo = cambios.metodoAjuste() == null ? "" : cambios.metodoAjuste().trim().toUpperCase();

        if (!pendiente && diferencia.signum() != 0
                && !("EFECTIVO".equals(metodo) || "TARJETA".equals(metodo))) {
            return ResponseEntity.badRequest()
                    .body(Map.of("error", "Seleccione el método para cobrar o reembolsar la diferencia"));
        }

        Integer viajeAnterior = venta.getIdViaje();
        Integer asientoAnterior = venta.getNumeroAsiento();
        venta.setIdViaje(cambios.idViaje());
        venta.setNumeroAsiento(cambios.numeroAsiento());
        venta.setTotal(nuevoTotal);
        Venta actualizada = ventas.save(venta);
        reservas.sincronizarReprogramacion(
                actualizada.getIdReserva(), cambios.idViaje(), cambios.numeroAsiento());

        if (!pendiente && diferencia.signum() != 0) {
            jdbc.update("""
                    INSERT INTO ajuste_venta
                        (id_venta, id_viaje_anterior, id_viaje_nuevo, asiento_anterior, asiento_nuevo,
                         tipo_ajuste, monto, metodo_pago, fecha)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """, actualizada.getId(), viajeAnterior, cambios.idViaje(), asientoAnterior,
                    cambios.numeroAsiento(), tipoAjuste, diferencia.abs(), metodo, LocalDateTime.now());
        }

        return ResponseEntity.ok(Map.of(
                "venta", actualizada,
                "tipoAjuste", pendiente && diferencia.signum() != 0 ? "ACTUALIZACION_PENDIENTE" : tipoAjuste,
                "montoAjuste", diferencia.abs(),
                "metodoAjuste", pendiente || diferencia.signum() == 0 ? "" : metodo));
    }

    @PostMapping("/{id}/anular")
    public ResponseEntity<?> anular(@PathVariable Integer id) {
        Venta venta = ventas.findById(id).orElse(null);
        if (venta == null) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("error", "Venta no encontrada"));
        }
        venta.setEstado("ANULADO");
        ventas.save(venta);
        return ResponseEntity.ok(venta);
    }

    @PutMapping("/{id}")
    public ResponseEntity<?> modificar(@PathVariable Integer id, @RequestBody Venta cambios) {
        Venta venta = ventas.findById(id).orElse(null);
        if (venta == null) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("error", "Venta no encontrada"));
        }
        if ("ANULADO".equalsIgnoreCase(venta.getEstado())) {
            return ResponseEntity.badRequest().body(Map.of("error", "Una venta anulada no puede modificarse"));
        }
        if (cambios.getNumeroAsiento() == null) {
            return ResponseEntity.badRequest().body(Map.of("error", "El asiento es obligatorio"));
        }
        boolean ocupado = ventas.findByIdViajeAndEstadoNot(venta.getIdViaje(), "ANULADO").stream()
                .filter(v -> !v.getId().equals(id))
                .anyMatch(v -> cambios.getNumeroAsiento().equals(v.getNumeroAsiento()));
        if (ocupado) {
            return ResponseEntity.badRequest().body(Map.of("error", "El asiento ya está ocupado"));
        }
        venta.setNumeroAsiento(cambios.getNumeroAsiento());
        return ResponseEntity.ok(ventas.save(venta));
    }

    @PatchMapping("/{id}/pagar")
    public ResponseEntity<?> pagar(@PathVariable Integer id,
                                   org.springframework.security.core.Authentication autenticacion) {
        Venta venta = ventas.findById(id).orElse(null);
        if (venta == null) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("error", "Venta no encontrada"));
        }
        // La ruta es "authenticated": sin esta revisión cualquier cliente podía marcar como pagada
        // la venta de otra persona (o revivir una anulada).
        boolean personal = autenticacion.getAuthorities().stream()
                .anyMatch(rol -> "ROLE_TAQUILLERO".equals(rol.getAuthority()) || "ROLE_ADMIN".equals(rol.getAuthority()));
        boolean esSuya = venta.getCorreoUsuario() != null
                && venta.getCorreoUsuario().equalsIgnoreCase(autenticacion.getName());
        if (!personal && !esSuya) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of("error", "Esta venta no te pertenece"));
        }
        if ("ANULADO".equalsIgnoreCase(venta.getEstado())) {
            return ResponseEntity.badRequest().body(Map.of("error", "Una venta anulada no puede pagarse"));
        }
        venta.setEstado("PAGADO");
        ventas.save(venta);
        return ResponseEntity.ok(venta);
    }

}
