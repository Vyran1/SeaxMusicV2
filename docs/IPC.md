# Contrato IPC

Los canales IPC se exponen a través de los preloads; el renderer no recibe acceso directo a `ipcRenderer` ni a Node.js. Los `invoke` de la interfaz principal deben pasar la validación de origen en `src/main/utils/ipcSecurity.js`. Los eventos `send` deben comprobar el remitente y validar tipo, longitud y rango antes de usarse o reenviarse.

## Remitentes

| Remitente | Uso permitido |
| --- | --- |
| Interfaz local | Preferencias, reproducción, ventanas, favoritos, autenticación y controles de aplicación |
| Ventana activa de YouTube | Estado del reproductor, metadatos, visualizador y frames de vista previa |
| Ventana PiP | Controles del reproductor y estado de hover |
| Ventana de actualización | Acciones del modal de actualización |

La ventana auxiliar de YouTube y la ventana de YouTube inactiva no deben poder modificar estado compartido del reproductor activo. Las comprobaciones deben comparar `event.sender` con la ventana esperada; no confiar en el nombre del canal por sí solo.

## Reglas de payload

- URLs de reproducción: solo videos HTTPS de YouTube aceptados por `src/main/utils/youtubeUrl.js`.
- IDs de video: 11 caracteres de `[A-Za-z0-9_-]`.
- Acciones y modos: listas permitidas explícitas; valores numéricos finitos y acotados.
- Metadatos: objeto simple; cadenas limitadas antes de enviar a UI, Discord o logs.
- Visualizador: arreglo o vista numérica con un máximo de 256 valores entre 0 y 255.
- Favoritos: ID de YouTube válido de 11 caracteres, texto truncado por campo, máximo de 500 elementos y sin IDs duplicados.
- Frames de preview: máximo de 2 MB y únicamente imágenes `data:`.
- No aceptar objetos arbitrarios del renderer para rutas, argumentos de sistema o navegación.

Al añadir un canal, documentar remitente, dirección, forma del payload y límites; agregar validación y pruebas unitarias o de integración junto con su implementación.
