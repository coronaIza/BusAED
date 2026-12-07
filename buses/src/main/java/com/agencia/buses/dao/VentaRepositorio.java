package com.agencia.buses.dao;

import com.agencia.buses.modelo.Venta;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import java.util.List;

public interface VentaRepositorio extends JpaRepository<Venta, Integer> {
    List<Venta> findByIdViajeAndEstadoNot(Integer idViaje, String estado);

    @Query("""
            SELECT v FROM Venta v
            WHERE v.estado <> :estado
              AND (v.dniCliente = :dni
                   OR v.nombreCliente LIKE :dniAntiguo)
            ORDER BY v.fechaVenta DESC
            """)
    List<Venta> buscarActivasPorDni(@Param("dni") String dni,
                                    @Param("dniAntiguo") String dniAntiguo,
                                    @Param("estado") String estado);
}
