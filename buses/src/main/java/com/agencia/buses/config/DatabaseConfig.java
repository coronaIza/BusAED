package com.agencia.buses.config;

import java.sql.Connection;
import java.sql.SQLException;
import javax.sql.DataSource;
import org.springframework.stereotype.Component;

// Esta clase solo se encarga de abrir conexiones JDBC a PostgreSQL.
// JDBC (Java Database Connectivity) es la API de Java para hablar con bases de datos.
// Los datos de conexion se leen de application.properties con @Value.
@Component
public class DatabaseConfig {

    private final DataSource dataSource;

    public DatabaseConfig(DataSource dataSource) {
        this.dataSource = dataSource;
    }

    // Reutiliza conexiones del pool HikariCP en lugar de abrir una conexión SSL nueva cada vez
    public Connection getConnection() throws SQLException {
        return dataSource.getConnection();
    }
}