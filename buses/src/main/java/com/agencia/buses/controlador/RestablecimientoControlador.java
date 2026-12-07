package com.agencia.buses.controlador;

import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Pattern;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.agencia.buses.dao.SolicitudRestablecimientoRepositorio;
import com.agencia.buses.dao.UsuarioRepositorio;
import com.agencia.buses.modelo.SolicitudRestablecimiento;
import com.agencia.buses.modelo.Usuario;

@RestController
@RequestMapping("/api/auth")
public class RestablecimientoControlador {
    private static final String PENDIENTE = "PENDIENTE";
    private static final String APROBADO = "APROBADO";
    private static final String EXPIRADO = "EXPIRADO";
    private static final int MAX_INTENTOS_CODIGO = 5;
    private static final int VIGENCIA_CODIGO_MINUTOS = 15;
    private static final SecureRandom RANDOM = new SecureRandom();
    private static final Pattern FORMATO_CORREO = Pattern.compile("^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$");

    private final SolicitudRestablecimientoRepositorio solicitudes;
    private final UsuarioRepositorio usuarios;
    private final PasswordEncoder passwordEncoder;

    public RestablecimientoControlador(SolicitudRestablecimientoRepositorio solicitudes,
                                       UsuarioRepositorio usuarios,
                                       PasswordEncoder passwordEncoder) {
        this.solicitudes = solicitudes;
        this.usuarios = usuarios;
        this.passwordEncoder = passwordEncoder;
    }

    @PostMapping("/solicitudes-restablecimiento")
    public ResponseEntity<?> solicitar(@RequestBody SolicitudRequest datos, HttpServletRequest request) {
        if (datos == null || !correoValido(datos.correo())) {
            return ResponseEntity.badRequest().body(Map.of("error", "Ingrese un correo válido"));
        }

        String correo = normalizarCorreo(datos.correo());
        String ipRemoto = request.getRemoteAddr();
        final String ip = ipRemoto == null || ipRemoto.isBlank() ? "unknown" : ipRemoto;
        LocalDateTime ahora = ahora();
        LocalDateTime limite = ahora.minusHours(1);
        boolean excedeLimite = solicitudes.countByCorreoIgnoreCaseAndFechaSolicitudAfter(correo, limite) >= 3
                || solicitudes.countByIpSolicitanteAndFechaSolicitudAfter(ip, limite) >= 10;

        if (!excedeLimite) {
            usuarios.findByCorreo(correo)
                    .filter(usuario -> !"INACTIVO".equalsIgnoreCase(usuario.getEstado()))
                    .ifPresent(usuario -> {
                        SolicitudRestablecimiento solicitud = new SolicitudRestablecimiento();
                        solicitud.setCorreo(correo);
                        solicitud.setIpSolicitante(ip);
                        solicitud.setFechaSolicitud(ahora);
                        solicitudes.save(solicitud);
                    });
        }

        return ResponseEntity.status(HttpStatus.ACCEPTED).body(Map.of(
                "mensaje", "Si el correo corresponde a una cuenta activa, el administrador revisará la solicitud."));
    }

    @GetMapping("/solicitudes-restablecimiento")
    public ResponseEntity<List<SolicitudAdmin>> listarPendientes() {
        LocalDateTime ahora = ahora();
        List<SolicitudRestablecimiento> pendientes = solicitudes.findByEstadoOrderByFechaSolicitudAsc(PENDIENTE);
        List<SolicitudRestablecimiento> expiradas = pendientes.stream()
                .filter(solicitud -> solicitud.getFechaSolicitud().isBefore(ahora.minusHours(24)))
                .peek(solicitud -> solicitud.setEstado(EXPIRADO))
                .toList();
        if (!expiradas.isEmpty()) solicitudes.saveAll(expiradas);

        List<SolicitudAdmin> respuesta = pendientes.stream()
                .filter(solicitud -> PENDIENTE.equals(solicitud.getEstado()))
                .map(solicitud -> {
                    Usuario usuario = usuarios.findByCorreo(solicitud.getCorreo()).orElse(null);
                    return new SolicitudAdmin(
                            solicitud.getId(),
                            solicitud.getCorreo(),
                            usuario == null ? "" : usuario.getNombre(),
                            usuario == null ? "" : usuario.getRol(),
                            solicitud.getFechaSolicitud());
                })
                .toList();
        return ResponseEntity.ok(respuesta);
    }

    @PostMapping("/solicitudes-restablecimiento/{id}/aprobar")
    @Transactional
    public ResponseEntity<?> aprobar(@PathVariable Integer id, @RequestBody AprobacionRequest datos) {
        if (datos == null || !Boolean.TRUE.equals(datos.identidadVerificada())) {
            return ResponseEntity.badRequest().body(Map.of(
                    "error", "Confirme la verificación de identidad antes de generar el código"));
        }

        SolicitudRestablecimiento solicitud = solicitudes.buscarPorIdParaActualizar(id).orElse(null);
        if (solicitud == null) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("error", "Solicitud no encontrada"));
        }
        LocalDateTime ahora = ahora();
        if (!PENDIENTE.equals(solicitud.getEstado())) {
            return ResponseEntity.badRequest().body(Map.of("error", "La solicitud ya fue atendida"));
        }
        if (solicitud.getFechaSolicitud().isBefore(ahora.minusHours(24))) {
            solicitud.setEstado(EXPIRADO);
            solicitudes.save(solicitud);
            return ResponseEntity.badRequest().body(Map.of("error", "La solicitud expiró; el usuario debe crear otra"));
        }

        Usuario usuario = usuarios.findByCorreo(solicitud.getCorreo()).orElse(null);
        if (usuario == null || "INACTIVO".equalsIgnoreCase(usuario.getEstado())) {
            solicitud.setEstado(EXPIRADO);
            solicitudes.save(solicitud);
            return ResponseEntity.badRequest().body(Map.of("error", "La cuenta ya no está disponible"));
        }

        for (SolicitudRestablecimiento anterior :
                solicitudes.findByCorreoIgnoreCaseAndEstado(solicitud.getCorreo(), APROBADO)) {
            anterior.setEstado(EXPIRADO);
            solicitudes.save(anterior);
        }

        String codigo = String.format(Locale.ROOT, "%08d", RANDOM.nextInt(100_000_000));
        solicitud.setEstado(APROBADO);
        solicitud.setHashCodigo(passwordEncoder.encode(codigo));
        solicitud.setIntentosFallidos(0);
        solicitud.setFechaAprobacion(ahora);
        solicitud.setFechaExpiracion(ahora.plusMinutes(VIGENCIA_CODIGO_MINUTOS));
        solicitudes.save(solicitud);

        return ResponseEntity.ok(new CodigoGenerado(
                solicitud.getCorreo(), codigo, solicitud.getFechaExpiracion(),
                "Código de un solo uso. Entréguelo al usuario por un canal externo."));
    }

    @PostMapping("/restablecer-clave")
    @Transactional
    public ResponseEntity<?> restablecer(@RequestBody RestablecerRequest datos) {
        if (datos == null || !correoValido(datos.correo())
                || datos.codigo() == null || !datos.codigo().matches("\\d{8}")
                || datos.claveNueva() == null || datos.confirmacion() == null
                || datos.claveNueva().length() < 8 || datos.claveNueva().length() > 72
                || datos.claveNueva().getBytes(StandardCharsets.UTF_8).length > 72) {
            return ResponseEntity.badRequest().body(Map.of(
                    "error", "Revise el correo, el código de 8 dígitos y la contraseña (8 a 72 caracteres)"));
        }
        if (!datos.claveNueva().equals(datos.confirmacion())) {
            return ResponseEntity.badRequest().body(Map.of("error", "La confirmación no coincide"));
        }

        String correo = normalizarCorreo(datos.correo());
        List<SolicitudRestablecimiento> aprobadas =
                solicitudes.buscarPorCorreoYEstadoParaActualizar(correo, APROBADO);
        if (aprobadas.isEmpty()) return codigoInvalido();

        LocalDateTime ahora = ahora();
        SolicitudRestablecimiento solicitud = aprobadas.get(0);
        if (solicitud.getFechaExpiracion() == null || !solicitud.getFechaExpiracion().isAfter(ahora)) {
            solicitud.setEstado(EXPIRADO);
            solicitudes.save(solicitud);
            return codigoInvalido();
        }
        if (!passwordEncoder.matches(datos.codigo(), solicitud.getHashCodigo())) {
            int intentos = solicitud.getIntentosFallidos() + 1;
            solicitud.setIntentosFallidos(intentos);
            if (intentos >= MAX_INTENTOS_CODIGO) solicitud.setEstado("BLOQUEADO");
            solicitudes.save(solicitud);
            return codigoInvalido();
        }

        Usuario usuario = usuarios.findByCorreo(correo).orElse(null);
        if (usuario == null || "INACTIVO".equalsIgnoreCase(usuario.getEstado())) {
            solicitud.setEstado(EXPIRADO);
            solicitudes.save(solicitud);
            return codigoInvalido();
        }

        usuario.setClave(passwordEncoder.encode(datos.claveNueva()));
        usuarios.save(usuario);
        solicitud.setEstado("USADO");
        solicitud.setHashCodigo(null);
        solicitud.setFechaUso(ahora);
        solicitudes.save(solicitud);
        return ResponseEntity.ok(Map.of("mensaje", "La contraseña se restableció correctamente"));
    }

    private ResponseEntity<?> codigoInvalido() {
        return ResponseEntity.badRequest().body(Map.of("error", "El código es inválido, expiró o ya fue usado"));
    }

    private boolean correoValido(String correo) {
        return correo != null && correo.length() <= 254 && FORMATO_CORREO.matcher(correo.trim()).matches();
    }

    private String normalizarCorreo(String correo) {
        return correo.trim().toLowerCase(Locale.ROOT);
    }

    private LocalDateTime ahora() {
        return LocalDateTime.now(ZoneId.of("America/Lima"));
    }

    public record SolicitudRequest(String correo) {}
    public record AprobacionRequest(Boolean identidadVerificada) {}
    public record RestablecerRequest(String correo, String codigo, String claveNueva, String confirmacion) {}
    public record SolicitudAdmin(Integer id, String correo, String nombre, String rol,
                                 LocalDateTime fechaSolicitud) {}
    public record CodigoGenerado(String correo, String codigo, LocalDateTime expira, String mensaje) {}
}
