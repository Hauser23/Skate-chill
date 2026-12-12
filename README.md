# Skate Chill

Un juego de skate 3D para navegador: recorre una carretera costera al atardecer, salta, gira y escucha música mientras el paisaje se genera a tu alrededor. Es un paseo libre, sin objetivos ni puntuación.

<img width="1910" height="838" alt="image" src="https://github.com/user-attachments/assets/4335a906-5de7-439c-b8e0-d6b83ce122df" />

<img width="1290" height="574" alt="image" src="https://github.com/user-attachments/assets/cf8fb858-31f0-4851-a6dd-1bb07297c2e8" />

<img width="1270" height="836" alt="image" src="https://github.com/user-attachments/assets/7446b5c7-f2ec-4a9d-8d12-00b79c4d1bcc" />


## Tecnologías

- **JavaScript y HTML/CSS** para la interfaz y los controles.
- **Three.js y WebGL** para la escena 3D, la iluminación, las sombras y los efectos.
- **Vite** para desarrollo y compilación estática.
- **Node.js `node:test`** para las pruebas automatizadas.

Los recursos se sirven localmente, sin CDN. Se necesita un navegador compatible con WebGL.

## Ejecutar en local

Instala Node.js 20 o 22 y ejecuta:

```sh
npm install
npm run dev
```

Abre la dirección que muestra Vite. El menú presenta un paseo en movimiento; pulsa **Empezar el paseo** para tomar el control. El paseo comienza a 90 km/h y el reinicio recupera esa velocidad.

Para probar desde un móvil conectado a la misma red:

```sh
npm run dev -- --host 0.0.0.0
```

Abre en el teléfono la dirección de red que muestra Vite. El servidor será accesible para otros dispositivos de esa red.

En pantallas táctiles, el juego reduce el costo de sombras, nubes y posprocesado, y ajusta automáticamente la resolución si baja la fluidez. Los 60 FPS dependen del dispositivo y del navegador.

## Controles

### Escritorio

| Tecla | Acción |
| --- | --- |
| W | Impulsar; mantén para repetir el impulso |
| S | Frenar |
| A / D | Girar |
| Shift | Acelerar hasta 120 km/h |
| M | Mantener un manual mientras avanzas |
| Espacio | Mantener para agacharse y soltar para hacer ollie |
| R | Reiniciar |

Para hacer un manual, suelta W y Shift y mantén M con suficiente velocidad. El manual termina al soltar M, frenar o dejar de avanzar.

### Móvil

- Mantén las flechas para girar y los botones **ACELERAR** o **FRENAR** para controlar la velocidad. Al soltarlos dejan de actuar.
- También puedes tocar la mitad izquierda o derecha de la pantalla para hacer un giro corto. Repite el toque dejando un instante entre ellos para girar más; dos toques rápidos hacen un salto.
- Desliza hacia arriba para acelerar o hacia abajo para frenar brevemente. Usa los botones para mantener estas acciones.
- Usa los botones **MANUAL** y **↺** para hacer manual o reiniciar. El manual detiene la aceleración o frenado táctil.

## Música

El reproductor selecciona aleatoriamente las canciones locales de `public/music`, incluso desde el menú. Incluye botones de reproducción, pausa y siguiente canción. Si el navegador bloquea la reproducción automática, interactúa con la página o pulsa reproducir.

## Compilación y despliegue

```sh
npm run build
npm run preview
```

La compilación genera el sitio estático en `dist/`, con rutas relativas para facilitar su empaquetado. `npm run preview` permite revisarlo localmente.

Para desplegar manualmente en Vercel, importa el repositorio y selecciona la rama que quieras desplegar. Usa el framework **Vite**, el comando de compilación `npm run build` y el directorio de salida `dist`. El proyecto no necesita variables de entorno ni servidor de aplicación.

## Pruebas

```sh
npm test
```

## Estructura

| Ruta | Contenido |
| --- | --- |
| `src/main.js`, `src/render-quality.js` | Inicialización, bucle del juego, cámara y calidad adaptable |
| `src/config.js` | Parámetros de física, carretera, cámara, personaje y viento |
| `src/physics.js`, `src/road.js` | Movimiento arcade y geometría de la carretera |
| `src/world.js`, `src/skater.js`, `src/wind.js` | Paisaje, personaje y animación |
| `src/controls.js`, `src/touch-gestures.js` | Entradas de teclado y gestos táctiles |
| `src/music.js`, `src/boost-effects.js` | Reproductor y partículas luminosas |
| `src/style.css`, `index.html` | Interfaz y estilos |
| `public/assets`, `public/music` | Recursos visuales y canciones locales |
| `test/` | Pruebas de física, controles y otros componentes |

La carretera se genera en tramos y conserva límites transitables también durante los saltos. El personaje flexiona las piernas en el ollie y adopta una postura más baja al acelerar; la ropa responde al viento. Los parámetros de movimiento y animación, incluidos la altura del ollie, la inclinación de la carretera, la curvatura de cámara y el efecto CRT, se ajustan en `src/config.js`.

## Recursos de terceros

Los siguientes recursos se distribuyen bajo [CC0](https://creativecommons.org/publicdomain/zero/1.0/):

- [Victoria Sunset](https://polyhaven.com/a/victoria_sunset), [Asphalt 06](https://polyhaven.com/a/asphalt_06) y [Grass Ground](https://polyhaven.com/a/grass_ground), de Poly Haven.
- [Personaje base](https://www.innerscene.com/tools/library/3d-parts/idle-standing-sam-3d-person-animated-1f9f1217) y [monopatín](https://www.innerscene.com/tools/library/3d-parts/skateboard-a7585732), de Innerscene. El personaje se adapta con materiales y movimientos propios.
- [Ocean under an orange sky at sunset](https://archive.org/details/Ocean_under_an_orange_sky_at_sunset), de Pedro Sousa: video recortado y combinado con el cielo de la escena.
