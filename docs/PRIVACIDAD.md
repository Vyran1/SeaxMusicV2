# Datos locales y privacidad

SeaxMusic procesa datos de reproducción para mostrar la pista, administrar la cola, las listas y la presencia de Discord. Los datos de la aplicación se almacenan en el directorio `userData` que Electron asigna al sistema operativo. La ubicación exacta puede consultarse desde la opción de abrir los datos de la aplicación cuando esté disponible o desde las herramientas del sistema.

## Qué se guarda

- El perfil básico (nombre, identificador, correo y avatar) se cifra con el almacenamiento seguro del sistema cuando Electron dispone de un backend de llavero compatible. Se crea una copia de recuperación cifrada.
- La sesión iniciada en YouTube se conserva en el almacenamiento persistente de Electron para no solicitar inicio de sesión en cada arranque.
- Favoritos, listas, historial y preferencias se guardan localmente según la función utilizada.
- Las contraseñas no forman parte del perfil guardado. Las versiones heredadas se eliminan durante la migración del perfil.
- Al habilitar Rich Presence, se envía a Discord el estado de reproducción y metadatos de la pista.

La búsqueda y reproducción se comunican con YouTube; las letras consultan LRCLIB y el actualizador consulta GitHub. Se aplican las políticas y condiciones de esos servicios cuando se usan.

## Cerrar sesión y borrar datos

Cerrar sesión de YouTube desconecta la cuenta en la ventana de YouTube. La acción de borrar el perfil de SeaxMusic elimina el perfil y sus copias de recuperación cifradas; no equivale a borrar favoritos, listas, preferencias ni cookies de YouTube. Para una eliminación completa, cierra la aplicación y elimina su directorio `userData` desde el sistema operativo. Esto borra también la sesión persistente, listas, favoritos y configuración local.

No elimines archivos individuales mientras SeaxMusic está abierto. Si quieres conservar datos, copia primero el directorio completo y guarda esa copia en un lugar seguro.

## Problemas frecuentes

- **No inicia sesión:** comprueba que YouTube cargue en la ventana integrada y que la conexión funcione; vuelve a abrir SeaxMusic después de cerrar sesión.
- **El perfil antiguo no aparece:** conserva una copia del directorio `userData` antes de reinstalar o limpiar datos. La migración mantiene una copia cifrada para recuperación en sistemas compatibles.
- **No se muestran actualizaciones en desarrollo:** es intencional; la comprobación automática y el modal solo se habilitan en una compilación de producción.
- **La aplicación falla al cargar:** guarda los registros de la aplicación, anota el sistema operativo y la versión y adjunta esos datos al reporte del problema. No publiques cookies, tokens ni el directorio `userData` sin revisarlo.
