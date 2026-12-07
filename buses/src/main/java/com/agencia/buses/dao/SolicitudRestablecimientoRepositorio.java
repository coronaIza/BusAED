package com.agencia.buses.dao;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import com.agencia.buses.modelo.SolicitudRestablecimiento;

public interface SolicitudRestablecimientoRepositorio
        extends JpaRepository<SolicitudRestablecimiento, Integer> {
    long countByCorreoIgnoreCaseAndFechaSolicitudAfter(String correo, LocalDateTime desde);
    long countByIpSolicitanteAndFechaSolicitudAfter(String ipSolicitante, LocalDateTime desde);
    List<SolicitudRestablecimiento> findByEstadoOrderByFechaSolicitudAsc(String estado);
    List<SolicitudRestablecimiento> findByCorreoIgnoreCaseAndEstadoOrderByFechaSolicitudDesc(
            String correo, String estado);
    List<SolicitudRestablecimiento> findByCorreoIgnoreCaseAndEstado(
            String correo, String estado);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT s FROM SolicitudRestablecimiento s WHERE s.id = :id")
    Optional<SolicitudRestablecimiento> buscarPorIdParaActualizar(@Param("id") Integer id);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("""
            SELECT s FROM SolicitudRestablecimiento s
            WHERE LOWER(s.correo) = LOWER(:correo) AND s.estado = :estado
            ORDER BY s.fechaSolicitud DESC
            """)
    List<SolicitudRestablecimiento> buscarPorCorreoYEstadoParaActualizar(
            @Param("correo") String correo, @Param("estado") String estado);
}
