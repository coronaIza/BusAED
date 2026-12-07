package com.agencia.buses.config;

import java.util.Locale;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.AuthenticationServiceException;
import org.springframework.security.config.annotation.authentication.configuration.AuthenticationConfiguration;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.core.userdetails.User;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.context.SecurityContextRepository;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.security.web.csrf.CookieCsrfTokenRepository;
import org.springframework.security.web.csrf.CsrfTokenRequestAttributeHandler;

import com.agencia.buses.dao.UsuarioRepositorio;
import com.agencia.buses.modelo.Usuario;

import jakarta.servlet.http.HttpServletResponse;

@Configuration
public class SecurityConfig {

    @Bean
    PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder();
    }

    @Bean
    UserDetailsService userDetailsService(UsuarioRepositorio usuarios) {
        return correo -> {
            Usuario usuario = usuarios.findByCorreo(correo)
                    .orElseThrow(() -> new UsernameNotFoundException("Usuario no encontrado"));

            // Bloqueo por borrado lógico
            if ("INACTIVO".equalsIgnoreCase(usuario.getEstado())) {
                throw new AuthenticationServiceException("Tu cuenta ha sido desactivada por un administrador.");
            }

            String rol = usuario.getRol() == null ? "" : usuario.getRol().trim().toUpperCase(Locale.ROOT);
            if (!rol.equals("ADMIN") && !rol.equals("CLIENTE") && !rol.equals("CHOFER") && !rol.equals("TAQUILLERO")) {
                throw new AuthenticationServiceException("El usuario tiene un rol no válido");
            }
            return User.withUsername(usuario.getCorreo())
                    .password(usuario.getClave())
                    .roles(rol)
                    .build();
        };
    }

    @Bean
    AuthenticationManager authenticationManager(AuthenticationConfiguration configuration) throws Exception {
        return configuration.getAuthenticationManager();
    }

    @Bean
    SecurityContextRepository securityContextRepository() {
        return new HttpSessionSecurityContextRepository();
    }

    @Bean
    SecurityFilterChain securityFilterChain(HttpSecurity http,
                                            SecurityContextRepository securityContextRepository) throws Exception {
        CookieCsrfTokenRepository csrfRepository = CookieCsrfTokenRepository.withHttpOnlyFalse();
        csrfRepository.setHeaderName("X-XSRF-TOKEN");

        http
                .csrf(csrf -> csrf
                        .csrfTokenRepository(csrfRepository)
                        .ignoringRequestMatchers("/api/incidencias/**")
                        .csrfTokenRequestHandler(new CsrfTokenRequestAttributeHandler()))
                .headers(headers -> headers
                        .frameOptions(frameOptions -> frameOptions.disable())
                        .addHeaderWriter((request, response) -> {
                            String ruta = request.getServletPath();
                            boolean vistaTaquilla = ruta.equals("/gestion-pasajes.html")
                                    || ruta.equals("/gestion-encomiendas.html");
                            response.setHeader("X-Frame-Options", vistaTaquilla ? "SAMEORIGIN" : "DENY");
                        }))
                .securityContext(security -> security.securityContextRepository(securityContextRepository))
                .authorizeHttpRequests(authorize -> authorize
                        .requestMatchers(HttpMethod.PATCH, "/api/ventas/*/pagar").hasAnyRole("TAQUILLERO", "CLIENTE", "ADMIN")
                        .requestMatchers(HttpMethod.PATCH, "/api/encomiendas/*/pagar").hasAnyRole("TAQUILLERO", "ADMIN")
                        .requestMatchers(HttpMethod.PATCH, "/api/encomiendas/*/viaje").hasAnyRole("TAQUILLERO", "ADMIN")
                        .requestMatchers(HttpMethod.POST, "/api/auth/cambiar-clave").authenticated()
                        .requestMatchers(HttpMethod.POST, "/api/auth/solicitudes-restablecimiento",
                                "/api/auth/restablecer-clave").permitAll()
                        .requestMatchers(HttpMethod.GET, "/api/auth/solicitudes-restablecimiento").hasRole("ADMIN")
                        .requestMatchers(HttpMethod.POST, "/api/auth/solicitudes-restablecimiento/*/aprobar").hasRole("ADMIN")
                        .requestMatchers("/", "/login.html", "/registro.html", "/login.js", "/registro.js", "/img/**", "/css/**","/api/auth/csrf", "/api/auth/login", "/api/auth/registro")
                        .permitAll()
                        .requestMatchers("/index.html", "/buses.js", "/rutas.html", "/rutas.js",
                                "/viajes.html", "/viajes.js", "/personal.html", "/personal.js",
                                "/reportes.html", "/reportes.js").hasRole("ADMIN")
                        .requestMatchers("/paginacion.js").authenticated()
                        .requestMatchers("/password-modal.js").authenticated()
                        .requestMatchers("/pasajero.html", "/pasajero.js", "/reservas.html", "/reservas.js")
                        .hasAnyRole("CLIENTE", "ADMIN")
                        .requestMatchers("/chofer.html", "/chofer.js").hasRole("CHOFER")
                        .requestMatchers("/taquilla.html", "/taquilla.js", "/gestion-pasajes.html",
                                "/gestion-pasajes.js", "/gestion-encomiendas.html", "/gestion-encomiendas.js",
                                "/taquilla-account.js", "/taquilla-panel.js", "/taquilla-embed.js")
                        .hasAnyRole("TAQUILLERO", "ADMIN")
                        .requestMatchers("/api/buses/**", "/api/choferes/**", "/api/auth/usuarios/**").hasRole("ADMIN")
                        .requestMatchers(HttpMethod.GET, "/api/ventas/buscar-dni/**").hasAnyRole("TAQUILLERO", "ADMIN")
                        .requestMatchers(HttpMethod.GET, "/api/ventas/mis-comprobantes").authenticated()
                        .requestMatchers(HttpMethod.GET, "/api/encomiendas/mis-encomiendas").authenticated()
                        .requestMatchers(HttpMethod.GET, "/api/encomiendas/mi-ruta").hasRole("CHOFER")
                        .requestMatchers(HttpMethod.POST, "/api/encomiendas").hasAnyRole("TAQUILLERO", "ADMIN")
                        .requestMatchers("/api/reservas/**").hasAnyRole("CLIENTE", "ADMIN", "CHOFER", "TAQUILLERO")
                        .requestMatchers(HttpMethod.GET, "/api/ventas/**").hasAnyRole("TAQUILLERO", "ADMIN", "CHOFER")
                        .requestMatchers(HttpMethod.GET, "/api/encomiendas/**").hasAnyRole("TAQUILLERO", "ADMIN")
                        .requestMatchers(HttpMethod.PATCH, "/api/encomiendas/*/entregar").hasAnyRole("TAQUILLERO", "ADMIN", "CHOFER") /* <-- nuevo*/
                        .requestMatchers("/api/ventas/**", "/api/encomiendas/**").hasAnyRole("TAQUILLERO", "ADMIN")
                        .requestMatchers(HttpMethod.GET, "/api/incidencias/**").authenticated()
                        .requestMatchers(HttpMethod.POST, "/api/incidencias/**").authenticated()
                        .requestMatchers(HttpMethod.GET, "/api/viajes/*/pasajeros").hasAnyRole("CHOFER", "ADMIN", "TAQUILLERO")
                        // CHOFER: solo SU hoja de ruta.
                        .requestMatchers("/api/viajes/mi-hoja/**").hasRole("CHOFER")
                        // La hoja de ruta de un chofer cualquiera (por id) es solo del ADMIN.
                        .requestMatchers("/api/viajes/chofer/**").hasRole("ADMIN")
                        // Rutas y viajes: el CLIENTE solo puede CONSULTAR (GET); crear/editar/borrar es de ADMIN.
                        // El orden importa: la regla de GET va antes que la regla general.
                        .requestMatchers(HttpMethod.GET, "/api/rutas/**", "/api/viajes/**")
                        .hasAnyRole("ADMIN", "CLIENTE", "CHOFER", "TAQUILLERO")
                        .requestMatchers("/api/rutas/**", "/api/ventas/**", "/api/viajes/**", "/api/incidencias/**").hasRole("ADMIN")
                        .requestMatchers("/api/auth/me").authenticated()
                        .anyRequest().denyAll())
                .exceptionHandling(exceptions -> exceptions
                        .authenticationEntryPoint((request, response, exception) ->
                                response.sendError(HttpStatus.UNAUTHORIZED.value()))
                        .accessDeniedHandler((request, response, exception) ->
                                response.sendError(HttpStatus.FORBIDDEN.value())))
                .logout(logout -> logout
                        .logoutUrl("/api/auth/logout")
                        .logoutSuccessHandler((request, response, authentication) ->
                                response.setStatus(HttpServletResponse.SC_NO_CONTENT)));

        return http.build();
    }
}