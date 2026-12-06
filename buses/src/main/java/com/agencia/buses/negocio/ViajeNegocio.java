package com.agencia.buses.negocio;

import com.agencia.buses.dao.IBusDAO;
import com.agencia.buses.dao.IChoferDAO;
import com.agencia.buses.dao.IRutaDAO;
import com.agencia.buses.dao.IViajeDAO;
import com.agencia.buses.modelo.Bus;
import com.agencia.buses.modelo.Chofer;
import com.agencia.buses.modelo.Viaje;
import org.springframework.stereotype.Service;

import java.sql.SQLException;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.NoSuchElementException;

import com.agencia.buses.modelo.Ruta;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.PriorityQueue;

// Reglas de negocio de los VIAJES (una salida concreta de una ruta).
//
// Un viaje DEPENDE de otras tres entidades, por eso este Negocio usa 4 DAOs:
//   ruta  -> ¿existe la ruta?
//   bus   -> ¿existe y está ACTIVO?
//   chofer-> ¿existe?
//   viaje -> guardar y detectar choques de horario
//
// Ciclo de vida del estado:
//   PROGRAMADO --> EN CURSO --> FINALIZADO
//        |
//        +-------> CANCELADO
@Service
public class ViajeNegocio implements IViajeNegocio {

    private static final String PROGRAMADO = "PROGRAMADO";
    private static final String EN_CURSO = "EN CURSO";
    private static final String FINALIZADO = "FINALIZADO";
    private static final String CANCELADO = "CANCELADO";

    // Para comparar "fecha y hora de salida" contra "ahora" usando la hora de Perú.
    private static final ZoneId ZONA = ZoneId.of("America/Lima");

    private final IViajeDAO viajeDAO;
    private final IRutaDAO rutaDAO;
    private final IBusDAO busDAO;
    private final IChoferDAO choferDAO;

    public ViajeNegocio(IViajeDAO viajeDAO, IRutaDAO rutaDAO, IBusDAO busDAO, IChoferDAO choferDAO) {
        this.viajeDAO = viajeDAO;
        this.rutaDAO = rutaDAO;
        this.busDAO = busDAO;
        this.choferDAO = choferDAO;
    }

    @Override
    public ArrayList<Viaje> listar() throws SQLException {
        return viajeDAO.listar();
    }

    @Override
    public ArrayList<Viaje> listarPorChofer(Integer idChofer) throws SQLException {
        if (choferDAO.buscarPorId(idChofer) == null) {
            throw new NoSuchElementException("No existe el chofer con id " + idChofer);
        }
        return viajeDAO.listarPorChofer(idChofer);
    }

    @Override
    public Viaje obtenerPorId(Integer id) throws SQLException {
        Viaje viaje = viajeDAO.buscarPorId(id);
        if (viaje == null) {
            throw new NoSuchElementException("No existe el viaje con id " + id);
        }
        return viaje;
    }

    @Override
    public Viaje registrar(Viaje viaje) throws SQLException {
        validarDatos(viaje, null);

        // Todo viaje nuevo nace PROGRAMADO, aunque el cliente envíe otro estado.
        viaje.setEstado(PROGRAMADO);
        Viaje guardado = viajeDAO.insertar(viaje);

        // Lo volvemos a leer para devolverlo con origen, destino, placa y chofer.
        return viajeDAO.buscarPorId(guardado.getId());
    }

    @Override
    public Viaje actualizar(Integer id, Viaje viaje) throws SQLException {
        Viaje actual = obtenerPorId(id);

        // Un viaje que ya salió, terminó o se canceló no se modifica.
        if (!PROGRAMADO.equals(actual.getEstado())) {
            throw new IllegalArgumentException("Solo se puede modificar un viaje en estado PROGRAMADO");
        }

        // Pasamos el id para que el choque de horarios ignore al propio viaje.
        validarDatos(viaje, id);

        viaje.setId(id);
        viajeDAO.actualizar(viaje);
        return viajeDAO.buscarPorId(id);
    }

    @Override
    public Viaje cambiarEstado(Integer id, String nuevoEstado) throws SQLException {
        Viaje actual = obtenerPorId(id);

        if (nuevoEstado == null || nuevoEstado.isBlank()) {
            throw new IllegalArgumentException("El estado no puede estar vacío");
        }
        String nuevo = nuevoEstado.trim().toUpperCase();

        if (!nuevo.equals(PROGRAMADO) && !nuevo.equals(EN_CURSO)
                && !nuevo.equals(FINALIZADO) && !nuevo.equals(CANCELADO)) {
            throw new IllegalArgumentException("El estado debe ser PROGRAMADO, EN CURSO, FINALIZADO o CANCELADO");
        }

        // Solo se permiten las transiciones del ciclo de vida.
        boolean permitido = switch (actual.getEstado()) {
            case PROGRAMADO -> nuevo.equals(EN_CURSO) || nuevo.equals(CANCELADO);
            case EN_CURSO -> nuevo.equals(FINALIZADO);
            default -> false; // FINALIZADO y CANCELADO son estados finales
        };
        if (!permitido) {
            throw new IllegalArgumentException(
                    "No se puede pasar de " + actual.getEstado() + " a " + nuevo);
        }

        viajeDAO.actualizarEstado(id, nuevo);
        if (nuevo.equals(EN_CURSO)) {
            actual.setHoraInicioReal(LocalDateTime.now());
        } else if (nuevo.equals(FINALIZADO)) {
            actual.setHoraFinReal(LocalDateTime.now());
        }
        return viajeDAO.buscarPorId(id);
    }

    @Override
    public void eliminar(Integer id) throws SQLException {
        Viaje actual = obtenerPorId(id);

        // Un viaje en curso o finalizado se conserva como historial.
        if (!PROGRAMADO.equals(actual.getEstado()) && !CANCELADO.equals(actual.getEstado())) {
            throw new IllegalArgumentException("Solo se puede eliminar un viaje PROGRAMADO o CANCELADO");
        }
        try {
            viajeDAO.eliminar(id);
        } catch (SQLException e) {
            // 23503 = llave foránea: el viaje ya tiene reservas o encomiendas.
            if ("23503".equals(e.getSQLState())) {
                throw new IllegalArgumentException(
                        "No se puede eliminar el viaje porque tiene reservas o encomiendas; cancélalo en su lugar");
            }
            throw e;
        }
    }

    // ================= FUNCIONES DEL CHOFER =================

    @Override
    public ArrayList<Viaje> listarMiHoja(String correo) throws SQLException {
        return viajeDAO.listarPorChofer(choferDeUsuario(correo).getId());
    }

    @Override
    public Viaje cambiarEstadoMiViaje(String correo, Integer idViaje, String nuevoEstado) throws SQLException {
        Chofer chofer = choferDeUsuario(correo);
        Viaje viaje = obtenerPorId(idViaje);

        // El chofer solo toca SUS viajes. Si es de otro, respondemos "no existe"
        // para no revelar que ese viaje existe.
        if (!chofer.getId().equals(viaje.getIdChofer())) {
            throw new NoSuchElementException("No existe el viaje con id " + idViaje);
        }

        // Cancelar o volver a PROGRAMADO es decisión del administrador.
        String nuevo = nuevoEstado == null ? "" : nuevoEstado.trim().toUpperCase();
        if (!nuevo.equals(EN_CURSO) && !nuevo.equals(FINALIZADO)) {
            throw new IllegalArgumentException("El chofer solo puede iniciar (EN CURSO) o finalizar (FINALIZADO) un viaje");
        }

        // Reutiliza las reglas del ciclo de vida (PROGRAMADO -> EN CURSO -> FINALIZADO).
        return cambiarEstado(idViaje, nuevo);
    }

    // Busca al chofer vinculado al usuario que inició sesión.
    private Chofer choferDeUsuario(String correo) throws SQLException {
        Chofer chofer = choferDAO.buscarPorCorreo(correo);
        if (chofer == null) {
            throw new NoSuchElementException("Tu usuario no está vinculado a ningún chofer");
        }
        return chofer;
    }

    // Validaciones comunes de registrar y actualizar.
    // excluirId = id del viaje que se está editando (null si es nuevo).
    private void validarDatos(Viaje viaje, Integer excluirId) throws SQLException {
        if (viaje == null) {
            throw new IllegalArgumentException("Debe enviar los datos del viaje");
        }
        if (viaje.getIdRuta() == null || viaje.getIdBus() == null || viaje.getIdChofer() == null) {
            throw new IllegalArgumentException("idRuta, idBus e idChofer son obligatorios");
        }
        if (viaje.getFechaSalida() == null || viaje.getHoraSalida() == null) {
            throw new IllegalArgumentException("La fecha y la hora de salida son obligatorias");
        }

        // 1. Las tres entidades relacionadas deben existir.
        if (rutaDAO.buscarPorId(viaje.getIdRuta()) == null) {
            throw new NoSuchElementException("No existe la ruta con id " + viaje.getIdRuta());
        }
        Bus bus = busDAO.buscarPorId(viaje.getIdBus());
        if (bus == null) {
            throw new NoSuchElementException("No existe el bus con id " + viaje.getIdBus());
        }
        if (choferDAO.buscarPorId(viaje.getIdChofer()) == null) {
            throw new NoSuchElementException("No existe el chofer con id " + viaje.getIdChofer());
        }

        // 2. Un bus en MANTENIMIENTO o INACTIVO no puede salir de viaje.
        if (!"ACTIVO".equalsIgnoreCase(bus.getEstado())) {
            throw new IllegalArgumentException("El bus " + bus.getPlaca() + " no está ACTIVO");
        }

        // 3. No se programan viajes en el pasado.
        LocalDateTime salida = LocalDateTime.of(viaje.getFechaSalida(), viaje.getHoraSalida());
        if (salida.isBefore(LocalDateTime.now(ZONA))) {
            throw new IllegalArgumentException("La fecha y hora de salida ya pasaron");
        }

        // 4. Un bus o un chofer no pueden estar en dos viajes a la misma fecha y hora.
        if (viajeDAO.busOcupado(viaje.getIdBus(), viaje.getFechaSalida(), viaje.getHoraSalida(), excluirId)) {
            throw new IllegalArgumentException("El bus ya tiene un viaje a esa fecha y hora");
        }
        if (viajeDAO.choferOcupado(viaje.getIdChofer(), viaje.getFechaSalida(), viaje.getHoraSalida(), excluirId)) {
            throw new IllegalArgumentException("El chofer ya tiene un viaje a esa fecha y hora");
        }
    }

    // Nodo para la Cola de Prioridad (Min-Heap): ordena por menor carga de viajes y hora en que queda libre
    private static class RecursoDisponible {
        final Integer id;
        LocalDateTime libreDesde;
        int viajesAsignados;

        RecursoDisponible(Integer id, LocalDateTime libreDesde, int viajesAsignados) {
            this.id = id;
            this.libreDesde = libreDesde;
            this.viajesAsignados = viajesAsignados;
        }
    }

    @Override
    public Map<String, Object> programarAutomatico(Integer idRuta, LocalDate fechaInicio, LocalDate fechaFin,
                                                   List<String> horarios, int margenDescansoHoras) throws SQLException {
        if (idRuta == null || fechaInicio == null || fechaFin == null || horarios == null || horarios.isEmpty()) {
            throw new IllegalArgumentException("Completa la ruta, el rango de fechas y al menos un horario.");
        }
        if (fechaFin.isBefore(fechaInicio)) {
            throw new IllegalArgumentException("La fecha fin no puede ser anterior a la fecha inicio.");
        }
        if (fechaInicio.isBefore(LocalDate.now(ZONA))) {
            throw new IllegalArgumentException("No se pueden programar viajes en fechas pasadas.");
        }

        Ruta ruta = rutaDAO.buscarPorId(idRuta);
        if (ruta == null) {
            throw new NoSuchElementException("No existe la ruta con id " + idRuta);
        }

        // Duración de la ruta en minutos + margen de descanso/limpieza
        long minutosRuta = ruta.getDuracionEstimada() != null
                ? Math.round(ruta.getDuracionEstimada().doubleValue() * 60)
                : 240L;
        long minutosBloqueo = minutosRuta + (Math.max(1, margenDescansoHoras) * 60L);

        // 1. Cargar flota operativa (buses ACTIVOS) y choferes disponibles
        List<Bus> busesActivos = busDAO.listar().stream()
                .filter(b -> "ACTIVO".equalsIgnoreCase(b.getEstado()))
                .toList();
        List<Chofer> choferes = choferDAO.listar();

        if (busesActivos.isEmpty() || choferes.isEmpty()) {
            throw new IllegalArgumentException("Se necesita al menos un bus ACTIVO y un chofer registrado.");
        }

        // 2. HashMap: indexar intervalos ocupados existentes en O(1) por idBus e idChofer
        Map<Integer, List<LocalDateTime[]>> ocupadosBus = new HashMap<>();
        Map<Integer, List<LocalDateTime[]>> ocupadosChofer = new HashMap<>();

        for (Viaje v : viajeDAO.listar()) {
            if (CANCELADO.equalsIgnoreCase(v.getEstado()) || FINALIZADO.equalsIgnoreCase(v.getEstado())) {
                continue;
            }
            if (v.getFechaSalida() == null || v.getHoraSalida() == null) continue;

            LocalDateTime ini = LocalDateTime.of(v.getFechaSalida(), v.getHoraSalida());
            long durMin = v.getDuracionHoras() != null
                    ? Math.round(v.getDuracionHoras().doubleValue() * 60) + (Math.max(1, margenDescansoHoras) * 60L)
                    : minutosBloqueo;
            LocalDateTime fin = ini.plusMinutes(durMin);

            ocupadosBus.computeIfAbsent(v.getIdBus(), k -> new ArrayList<>()).add(new LocalDateTime[]{ini, fin});
            ocupadosChofer.computeIfAbsent(v.getIdChofer(), k -> new ArrayList<>()).add(new LocalDateTime[]{ini, fin});
        }

        // 3. PriorityQueue (Min-Heap): siempre prioriza el recurso con menos viajes y que se desocupa antes
        Comparator<RecursoDisponible> comparador = Comparator
                .comparingInt((RecursoDisponible r) -> r.viajesAsignados)
                .thenComparing(r -> r.libreDesde);

        PriorityQueue<RecursoDisponible> colaBuses = new PriorityQueue<>(comparador);
        for (Bus b : busesActivos) {
            int carga = ocupadosBus.getOrDefault(b.getId(), List.of()).size();
            colaBuses.add(new RecursoDisponible(b.getId(), LocalDateTime.MIN, carga));
        }

        PriorityQueue<RecursoDisponible> colaChoferes = new PriorityQueue<>(comparador);
        for (Chofer c : choferes) {
            int carga = ocupadosChofer.getOrDefault(c.getId(), List.of()).size();
            colaChoferes.add(new RecursoDisponible(c.getId(), LocalDateTime.MIN, carga));
        }

        // 4. Ordenar los horarios diarios cronológicamente
        List<LocalTime> horasOrdenadas = horarios.stream()
                .map(String::trim)
                .filter(s -> !s.isEmpty())
                .map(LocalTime::parse)
                .distinct()
                .sorted()
                .toList();

        int creados = 0;
        List<String> omitidos = new ArrayList<>();
        LocalDateTime ahora = LocalDateTime.now(ZONA);
        List<Viaje> viajesPorGuardar = new ArrayList<>();

        // 5. Algoritmo Voraz: recorrer día por día y hora por hora asignando sin solapamientos
        for (LocalDate fecha = fechaInicio; !fecha.isAfter(fechaFin); fecha = fecha.plusDays(1)) {
            for (LocalTime hora : horasOrdenadas) {
                LocalDateTime inicio = LocalDateTime.of(fecha, hora);
                if (inicio.isBefore(ahora)) {
                    omitidos.add(fecha + " " + hora + " (hora ya pasada)");
                    continue;
                }
                LocalDateTime fin = inicio.plusMinutes(minutosBloqueo);

                RecursoDisponible busElegido = extraerSinConflicto(colaBuses, ocupadosBus, inicio, fin);
                RecursoDisponible choferElegido = extraerSinConflicto(colaChoferes, ocupadosChofer, inicio, fin);

                if (busElegido == null || choferElegido == null) {
                    if (busElegido != null) colaBuses.add(busElegido);
                    if (choferElegido != null) colaChoferes.add(choferElegido);
                    omitidos.add(fecha + " " + hora + " (sin bus o chofer libre)");
                    continue;
                }

                // Guardar el viaje en PostgreSQL
                Viaje nuevo = new Viaje();
                nuevo.setIdRuta(idRuta);
                nuevo.setIdBus(busElegido.id);
                nuevo.setIdChofer(choferElegido.id);
                nuevo.setFechaSalida(fecha);
                nuevo.setHoraSalida(hora);
                nuevo.setEstado(PROGRAMADO);
                viajesPorGuardar.add(nuevo);
                creados++;

                // Registrar el nuevo intervalo ocupado y devolver recursos a sus PriorityQueues
                ocupadosBus.computeIfAbsent(busElegido.id, k -> new ArrayList<>()).add(new LocalDateTime[]{inicio, fin});
                ocupadosChofer.computeIfAbsent(choferElegido.id, k -> new ArrayList<>()).add(new LocalDateTime[]{inicio, fin});

                busElegido.viajesAsignados++;
                busElegido.libreDesde = fin;
                colaBuses.add(busElegido);

                choferElegido.viajesAsignados++;
                choferElegido.libreDesde = fin;
                colaChoferes.add(choferElegido);
            }
        }

        if (!viajesPorGuardar.isEmpty()) {
            viajeDAO.insertarLote(viajesPorGuardar);
        }
        Map<String, Object> resumen = new LinkedHashMap<>();
        resumen.put("creados", creados);
        resumen.put("omitidos", omitidos.size());
        resumen.put("detalleOmitidos", omitidos);
        return resumen;
    }

    // Extrae de la PriorityQueue el primer recurso cuyo intervalo NO se solape con [inicio, fin]
    private RecursoDisponible extraerSinConflicto(PriorityQueue<RecursoDisponible> cola,
                                                  Map<Integer, List<LocalDateTime[]>> ocupados,
                                                  LocalDateTime inicio, LocalDateTime fin) {
        List<RecursoDisponible> descartados = new ArrayList<>();
        RecursoDisponible elegido = null;

        while (!cola.isEmpty()) {
            RecursoDisponible candidato = cola.poll();
            if (!tieneSolapamiento(ocupados.get(candidato.id), inicio, fin)) {
                elegido = candidato;
                break;
            }
            descartados.add(candidato);
        }
        cola.addAll(descartados);
        return elegido;
    }

    // Validación matemática de intervalos: dos bloques [A1, A2] y [B1, B2] chocan si A1 < B2 && B1 < A2
    private boolean tieneSolapamiento(List<LocalDateTime[]> intervalos, LocalDateTime inicio, LocalDateTime fin) {
        if (intervalos == null) return false;
        for (LocalDateTime[] bloque : intervalos) {
            if (inicio.isBefore(bloque[1]) && bloque[0].isBefore(fin)) {
                return true;
            }
        }
        return false;
    }
}
