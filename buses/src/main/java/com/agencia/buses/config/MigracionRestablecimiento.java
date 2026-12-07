package com.agencia.buses.config;

import org.springframework.boot.CommandLineRunner;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

@Component
public class MigracionRestablecimiento implements CommandLineRunner {
    private final JdbcTemplate jdbc;

    public MigracionRestablecimiento(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public void run(String... args) {
        jdbc.execute("""
                CREATE TABLE IF NOT EXISTS solicitud_restablecimiento (
                    id SERIAL PRIMARY KEY,
                    correo VARCHAR(254) NOT NULL,
                    ip_solicitante VARCHAR(64) NOT NULL,
                    estado VARCHAR(16) NOT NULL DEFAULT 'PENDIENTE',
                    hash_codigo VARCHAR(100),
                    intentos_fallidos INTEGER NOT NULL DEFAULT 0,
                    fecha_solicitud TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    fecha_aprobacion TIMESTAMP,
                    fecha_expiracion TIMESTAMP,
                    fecha_uso TIMESTAMP
                )
                """);
        jdbc.execute("""
                CREATE INDEX IF NOT EXISTS idx_solicitud_restablecimiento_correo_estado
                ON solicitud_restablecimiento(correo, estado)
                """);
        jdbc.execute("""
                CREATE INDEX IF NOT EXISTS idx_solicitud_restablecimiento_ip_fecha
                ON solicitud_restablecimiento(ip_solicitante, fecha_solicitud)
                """);
    }
}
