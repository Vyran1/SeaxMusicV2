# Plan integral de mejoras de SeaxMusic

Este plan se basa en una revisión estática del código. Las tareas marcadas como completadas son cambios hechos en esta entrega; las restantes necesitan una migración o validación incremental para evitar regresiones en reproducción, inicio de sesión y actualizaciones.

## Etapa 1 — Seguridad y controles de entrada

- [x] Declarar explícitamente el sandbox del renderer y webSecurity en todas las ventanas de la aplicación.
- [x] Impedir que la ventana principal local navegue a contenido remoto o abra ventanas emergentes.
- [x] Validar que las URLs que llegan a los caminos de reproducción y DJ sean videos HTTPS de YouTube.
- [~] Añadir comprobaciones de remitente a canales `invoke` y a los canales `send` sensibles, preservando los remitentes de YouTube y PiP legítimos; hay límites en eventos de alto impacto, favoritos y contrato inicial en `docs/IPC.md`, falta auditar todos los payloads.
- [~] Migrar perfiles a `safeStorage` cuando hay un llavero del sistema, con copia cifrada de recuperación; en Linux sin backend seguro se conserva el almacén heredado y se registra un aviso.
- [ ] Revisar CSP, permisos de captura y superficie de API de cada preload en una auditoría separada.

## Etapa 2 — Calidad automatizada y entregas

- [x] Ejecutar pruebas y ESLint en CI antes de compilar artefactos.
- [x] Empaquetar y generar el instalador de Windows localmente (`dist-final/SeaxMusic-Setup-3.4.0.exe`).
- [ ] Añadir verificación reproducible de formato y empaquetado en Windows, macOS y Linux después de observar el primer CI.
- [ ] Añadir análisis de dependencias, avisos de seguridad de Electron y política de actualización de acciones de GitHub.
- [ ] Publicar artefactos solo si todas las plataformas han compilado correctamente.

## Etapa 3 — Arquitectura y mantenibilidad

- [~] Extraer búsqueda Innertube y parseo de resultados a un servicio testeable; faltan playback, ventanas, DJ y vista previa.
- [ ] Separar `src/renderer/js/core/app.js` por inicio, navegación, inicio de sesión y carga de secciones.
- [ ] Documentar contratos IPC y centralizar validadores de payloads.
- [~] Añadir pruebas unitarias de parseo, política de actualizaciones, validación de origen y persistencia cifrada; faltan pruebas de integración IPC, autenticación y updater.

## Etapa 4 — Persistencia y resiliencia

- [~] Migrar el perfil de usuario con versión, escritura atómica, respaldo cifrado y limpieza de contraseñas heredadas; faltan preferencias, cola, cuentas y biblioteca.
- [ ] Incorporar cancelación, reintentos acotados y mensajes recuperables para llamadas de YouTube, letras, Discord y actualizaciones.
- [~] Añadir límites de tamaño y validación a favoritos y al perfil; siguen pendientes importar playlists e historial.

## Etapa 5 — Accesibilidad, rendimiento y documentación

- [~] Respetar movimiento reducido del sistema; falta auditar teclado, foco de diálogos, lectores de pantalla y contraste en toda la interfaz.
- [ ] Medir rendimiento con bibliotecas grandes y reducir trabajo de DOM y peticiones duplicadas.
- [x] Corregir versión y plataformas anunciadas en el README.
- [x] Rediseñar el modal de actualización, añadir versión instalada, navegación de versiones accesible y soporte de movimiento reducido.
- [x] Desactivar el modal y la búsqueda automática de actualizaciones al ejecutar en desarrollo.
- [x] Documentar privacidad, datos locales, eliminación de datos y resolución de problemas (`docs/PRIVACIDAD.md`).

## Criterio de cierre

Cada etapa requiere CI verde, revisión manual de reproducción y login, y pruebas en los sistemas operativos distribuidos. En particular, la migración del almacén cifrado debe conservar perfiles existentes antes de retirar la clave heredada.
