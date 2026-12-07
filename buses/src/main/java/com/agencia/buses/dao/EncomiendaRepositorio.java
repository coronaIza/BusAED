package com.agencia.buses.dao;

import com.agencia.buses.modelo.Encomienda;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Collection;
import java.util.List;

public interface EncomiendaRepositorio extends JpaRepository<Encomienda, Integer> {
    List<Encomienda> findByIdViajeIn(Collection<Integer> idsViaje);
}
