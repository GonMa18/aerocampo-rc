# Aerocampo RC

Simulador de vuelo RC en el navegador hecho con **Three.js** y **Vite** (JavaScript puro, sin frameworks, modelos procedurales). Incluye 16 aeronaves (8 aviones y 8 drones), pista de 540 m, lago, circuito FPV, HUD/OSD, Hangar, cámara FPV a bordo con FOV e inclinación por aeronave y soporte de mando o emisora RC mediante la Gamepad API y controles de teclado para pilotar.

La aeronave por defecto es la **Vulture**, un ala volante VTOL réplica del Flightory Stallion (doble motor tractor, hélice de sustentación en el boom de cola, winglets y cola en V). Puede volar como avión (**FW**, ala fija) o como dron (**MR**, multirrotor) y cambiar entre ambos modos en pleno vuelo. Al pasar a MR, los dos motores delanteros basculan (tilt) suavemente hasta mirar hacia arriba, igual que la hélice trasera; al volver a FW recuperan su posición horizontal.

## Inicio rápido (lanzador)

El proyecto incluye un lanzador que detecta el sistema operativo, instala las dependencias si faltan, arranca el servidor en el primer puerto libre desde 5173 y abre el juego en el navegador automáticamente. Se ejecuta en segundo plano, sin dejar una ventana de terminal delante, y lleva el nombre y el logo de Aerocampo RC.

- **Windows:** doble clic en `Aerocampo RC.bat`. Para que aparezca en el menú Inicio como una aplicación (con su logo), ejecuta una vez `Instalar Aerocampo RC en Inicio.bat`.
- **macOS:** doble clic en `Aerocampo RC.app` (o en `Aerocampo RC.command` para ver la consola).
- **Linux:** ejecuta `./Aerocampo RC.sh` desde la carpeta del proyecto.
- **Cualquier sistema con Node.js:** `node "Aerocampo RC.mjs"` (en primer plano, con consola).

En la pantalla de inicio, el botón **SALIR** pide confirmación y, al pulsar **Cerrar juego**, detiene el servidor local y cierra el lanzador. El archivo `launcher/Aerocampo RC.vbs` es el que abre el lanzador sin ventana en Windows.

Necesita Node.js 20.19 o superior y npm (ver [Requisitos](#requisitos)). El lanzador también ejecuta `npm install` automáticamente si faltan las dependencias. Los archivos del logo están en `launcher/` (`logo.svg`, `logo.png`, `logo.ico` y `logo.icns`).

## Requisitos

- **Node.js 20.19+ o 22.12+** (recomendado Node 22 LTS). Comprueba tu versión con `node -v`.
- **npm** (se instala con Node.js).
- Navegador moderno con **WebGL** y **Gamepad API** (Chrome, Edge o Firefox).
- Para volar: mando/emisora RC opcional (USB o Bluetooth) o **teclado** (W/S gas, A/D giro, flechas cabeceo/alabeo; en cámara desde el suelo: I/K gas, J/L giro y WASD camina). El mando también controla al personaje a pie: gas/giro para moverse y pitch/roll para girar la cámara.
- Para clonar el repositorio: `git`.

## Instalación

```bash
git clone https://github.com/GonMa18/aerocampo-rc.git
cd aerocampo-rc
npm install
```

## Ejecutar en Windows

Abre **PowerShell** (o la terminal de VS Code) en la carpeta del proyecto:

```powershell
cd aerocampo-rc
npm install
npm run dev
```

Después abre en el navegador:

> http://127.0.0.1:5173

Notas para Windows:

- Si PowerShell muestra un error de políticas de scripts al ejecutar `npm`, usa `npm.cmd run dev` o ejecuta una vez en esa terminal:
  ```powershell
  Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
  ```
- Si ya tienes el servidor de desarrollo arrancado en el puerto 5173, no hace falta relanzarlo: Vite aplica los cambios en caliente.
- Para probar la versión de producción:
  ```powershell
  npm run build
  npm run preview
  ```
  y abre http://127.0.0.1:4173
- Para ejecutar las pruebas:
  ```powershell
  npm test
  ```

## Ejecutar en Linux

Abre una terminal (bash/zsh) en la carpeta del proyecto:

```bash
cd aerocampo-rc
npm install
npm run dev
```

Después abre en el navegador:

> http://127.0.0.1:5173

Notas para Linux:

- No instales nada con `sudo`. Si `npm install` da error de permisos, usa un gestor de versiones de Node como [nvm](https://github.com/nvm-sh/nvm) o configura npm con un prefijo de usuario.
- El servidor escucha solo en `127.0.0.1:5173` (no requiere abrir puertos ni permisos de administrador).
- Si quieres acceder desde otro dispositivo de la red local, ejecuta `npx vite --host 0.0.0.0 --port 5173`.
- Si tu emisora RC no aparece como mando, revisa que esté en modo **Joystick / HID** y que el usuario tenga permisos de lectura del dispositivo USB (`lsusb` para identificarla).
- Versión de producción y pruebas:
  ```bash
  npm run build
  npm run preview
  npm test
  ```

## Scripts disponibles

| Comando | Qué hace |
| --- | --- |
| `npm run dev` | Servidor de desarrollo Vite en http://127.0.0.1:5173 con recarga en caliente. |
| `npm run build` | Genera la versión de producción en `dist/`. |
| `npm run preview` | Sirve `dist/` en http://127.0.0.1:4173 para probar la build. |
| `npm test` | Ejecuta la batería de pruebas con `node --test` (física, cámara, mandos, catálogo). |

## Controles

### A pie

| Acción | Control |
| --- | --- |
| Moverse | `W` `A` `S` `D` |
| Correr | `Shift` |
| Saltar | `Espacio` |
| Mirar / orbitar | Arrastrar con el ratón, flechas o mando (pitch/roll); con el mando, gas/giro mueven al personaje |
| Cambiar cámara (Seguir / Personaje / Libre) | `C` o pestañas del panel Cámara |
| Mover cámara en modo Libre | `W` `A` `S` `D`, `Espacio` / `Q` para altura, `Shift` para acelerar |
| Entrar a volar | `E` o botón `Y` del mando (el mismo que reaparece en vuelo) |
| Abrir el Hangar | Botón Hangar de la barra superior |
| Pausa | `P` o `Esc` |

### En vuelo (mando, emisora o teclado)

| Acción | Control |
| --- | --- |
| Gas, alabeo, cabeceo, guiñada | Ejes del mando (esquema automático estándar o AETR; calibrable; cabeceo invertido por defecto) o teclado: W/S gas · A/D giro · ↑/↓ cabeceo (invertido) · ←/→ alabeo |
| Teclado en la cámara desde el suelo | I/K gas · J/L giro · ↑/↓ cabeceo (invertido) · ←/→ alabeo (WASD camina al personaje) |
| Cambiar cámara (3.ª persona / FPV / suelo) | `C`, botón `B7` (PS4/Xbox) o panel Cámara |
| Cámara desde el suelo (cabeza del piloto; WASD mueve al personaje y la cámara le sigue; `G` otra vez vuelve a 3.ª persona) | `G` |
| Ajustar FOV de la cámara FPV | Eje 4 (centrado = no toca) o panel Cámara |
| Ajustar inclinación de la cámara FPV | Eje 5 (centrado = no toca) o panel Cámara |
| Cambiar Estabilizado / Acro | `E`, eje 6 (posición: abajo Acro, arriba Estabilizado), botón `B5` (PS4/Xbox) o panel de vuelo; el modo se recuerda |
| Cambiar FW / MR (solo Vulture VTOL) | `Q`, eje 7 (posición: abajo MR multirrotor, arriba FW ala fija; en mandos de 7 ejes como la BETAFPV el Eje 7 lee automáticamente el interruptor B4), botón `B4` (PS4/Xbox); el modo se recuerda |
| Reiniciar / reaparecer | `R`, botón `B6` (PS4/Xbox) o `Y` (con el personaje, `Y` inicia el vuelo) |
| Inclinación de cámara | Botón `B13` baja · botón `B12` sube (PS4/Xbox; configurable) o panel Cámara |
| FOV de cámara | Botón `B14` baja · botón `B15` sube (PS4/Xbox; configurable) o panel Cámara |
| Reaparecer / reiniciar | `R` o botón `Y` (con el personaje, `Y` inicia el vuelo) |
| Salir del vuelo | `Back` / `Esc` |

En el modal **Mando** (icono de mando en la barra superior) puedes:

- Ver la **lectura en vivo** de todos los ejes y el valor analógico de todos los botones del mando/emisora.
- Elegir el esquema (Automático, Mando estándar, Emisora RC AETR o Personalizado).
- Calibrar el mando paso a paso.
- Invertir alabeo, cabeceo o guiñada respecto al valor por defecto (el cabeceo ya viene invertido por defecto), y ajustar zona muerta y expo.
- Activar o desactivar **Throttle 0 en el centro** (marcado por defecto en mandos PS4/Xbox y desmarcado en RC): sin tocar el gas la aeronave no acelera. En a pie, con mando estándar el gas centrado permite avanzar y retroceder; con emisora RC el gas es unipolar (bajo = parado, subir = avanzar, sin retroceso).
- Cambiar los **botones equivalentes** del mando estándar: `B4` = FW/MR, `B5` = Estabilizado/Acro, `B6` = reiniciar, `B7` = cambiar cámara, `B13`/`B12` bajan/suben la inclinación de cámara y `B14`/`B15` bajan/suben el FOV. En BETAFPV se mantiene `B4` = FW/MR; `B6`/`B7` son el interruptor de 3 posiciones del eje 6 y no regulan el ángulo. Todos son configurables.
- Asignar los **ejes extra** de FOV de cámara, inclinación de cámara, modo Estabilizado/Acro y modo FW/MR (VTOL). Si el mando no reporta el eje 7 (p. ej. BETAFPV en Windows, que expone 7 ejes 0–6 y manda el interruptor como B4), el Eje 7 usa automáticamente el botón configurado en **Modo FW/MR (botón)** (por defecto B4); también puedes elegir otro botón o desactivarlo.
- Elegir el **mando activo** si hay varios conectados (por ejemplo, un mando PS4 y la BETAFPV). Se recuerda el último mando usado; si conectas uno nuevo (p. ej. PS4) y no aparece en la lista, pulsa un botón en él con el modal abierto.

En el modal **Teclado** (botón **Teclado** de la barra superior) puedes reasignar todas las teclas de vuelo (gas, giro, cabeceo, alabeo), las teclas de cámara desde el suelo, los cambios de modo (**Q** FW/MR y **E** Estabilizado/Acro por defecto), cámara, reaparecer y pausa. La configuración se guarda en `aerocampo.keyboard` y el botón **Restablecer teclado** vuelve a los valores por defecto.

El **volumen** se ajusta en la barra superior derecha (junto al icono del altavoz), donde también está el botón de silencio. El audio se desbloquea con el primer clic o toque en la página.

## Estructura del proyecto

```
src/
  main.js             Bucle principal, estados de juego y entrada
  audio/              AudioEngine (WebAudio sintetizado)
  data/aircraft.js    Catálogo de 16 aeronaves y física
  game/               Cámara, piloto y vista previa del Hangar
  input/              Mapeo y calibración de mando/emisora (Gamepad API) y controles de teclado/personaje
  sim/                Física de vuelo (aviones, drones, colisiones)
  ui/                 Paneles de Hangar, Mando, Cámara y HUD
  world/              Mundo procedural y modelos 3D de las aeronaves
tests/                Pruebas automáticas (node --test)
index.html            Interfaz de la aplicación
```

## Problemas frecuentes

- **El mando no aparece**: pulsa algún botón del mando antes de abrir el modal «Mando»; en Windows algunas emisoras necesitan cable de datos y modo «Joystick / HID». En Linux comprueba que el dispositivo sea accesible por tu usuario.
- **No se oye nada al principio**: el navegador requiere una interacción del usuario; pulsa «Entrar al campo» o cualquier botón y el audio se activará.
- **Puerto ocupado**: cierra el otro servidor que use el puerto 5173 o lanza `npx vite --port 5174`.
- **La página no carga los módulos**: asegúrate de abrirla desde `http://127.0.0.1:5173` (no abriendo `index.html` directamente como archivo).

## Créditos

- Desarrollado por Gonzalo de Maguregui ([@GonMa18](https://github.com/GonMa18)).
- Motor 3D: [Three.js](https://threejs.org/) (MIT). Empaquetado y servidor de desarrollo: [Vite](https://vite.dev/) (MIT).
- La Vulture está inspirada en el Flightory Stallion; modelo procedural propio.
