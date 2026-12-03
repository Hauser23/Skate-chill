# Skate Chill

Un pequeño paseo de skate 3D al atardecer, construido con Three.js y Vite.

## Ejecutar

```sh
npm install
npm run dev
```

Abre la dirección local que muestra Vite en un navegador con WebGL y usa un teclado.

**Controles:** W impulsa, S frena, A y D giran, mantén Shift para acelerar hasta 120 km/h, mantén M para hacer un manual mientras avanzas, mantén espacio para agacharte y suéltalo para hacer un ollie; R reinicia. Los parámetros de movimiento y cámara están en `src/config.js`.

Para generar una versión estática con rutas relativas, ejecuta `npm run build`. Esta primera etapa es un prototipo sin objetivos ni puntuación.

Los recursos del juego están incluidos localmente; no requieren CDN ni descargas al jugar. La escena usa WebGL y sombras dinámicas. En el reproductor, pulsa «+» para elegir archivos de audio locales que tengas autorización para usar; las canciones se reproducen en orden aleatorio. Para mostrar el artista, usa nombres de archivo con el formato «Artista - Canción». El juego no incluye música y debes volver a seleccionar tus archivos al recargar la página.

El skater adopta una postura lateral y reacciona al impulso, los giros y los saltos. Una brisa que viene del mar mueve la camiseta holgada y el cabello hasta los hombros. La ropa y el cabello responden con inercia y al avance, sin modificar la física de la tabla; sus parámetros se ajustan en `config.wind` y `config.character` dentro de `src/config.js`.
La pose se anima por separado de la física: los pies siguen los trucks mediante IK, salvo el pie que empuja, y las rodillas se flexionan hacia delante. La flexión, la inclinación y la recuperación se ajustan en `config.character` dentro de `src/config.js`. Una superficie de agua 3D con olas permanece en el horizonte mientras las nubes se desplazan lentamente; postes y palmeras permanecen junto a la carretera.

La carretera desciende y se genera en tramos continuos reutilizados a lo lejos mientras avanzas, entre laderas poligonales y palmeras hacia un horizonte marino iluminado por el atardecer. El terreno visual conserva las superficies de colisión originales. Mantén W para repetir los impulsos con el pie; la aceleración ocurre cuando el pie toca el suelo. Al alcanzar 60 km/h, termina el impulso y el skater sigue con ambos pies en la tabla hasta que frenes y te detengas. Mantén Shift para acelerar hasta 120 km/h y adoptar una postura más agachada; al soltarlo conservas la velocidad alcanzada. En crucero no se aplican las resistencias de rodado y aire, aunque las pendientes siguen afectando la velocidad. La inclinación general se ajusta en `config.road.descent`.
La curvatura suave de la cámara se ajusta en `config.camera.planetCurvature` (0 la desactiva).
El efecto de pantalla CRT, con líneas e interferencia, se ajusta en `config.camera.crtStrength` (0 lo desactiva); el HUD permanece nítido.
Los límites transitables siguen la carretera también durante los saltos y se ajustan en `config.road.rideLimit`.
Para hacer un manual, suelta W y Shift y mantén M con suficiente velocidad; la tabla levanta la parte delantera sobre las ruedas traseras. Suelta M, frena o deja de avanzar para volver a apoyar las cuatro ruedas.

## Recursos de terceros

Los siguientes recursos se distribuyen bajo [CC0](https://creativecommons.org/publicdomain/zero/1.0/):

- [Victoria Sunset](https://polyhaven.com/a/victoria_sunset), [Asphalt 06](https://polyhaven.com/a/asphalt_06) y [Grass Ground](https://polyhaven.com/a/grass_ground), de Poly Haven.
- [Personaje base](https://www.innerscene.com/tools/library/3d-parts/idle-standing-sam-3d-person-animated-1f9f1217) y [monopatín](https://www.innerscene.com/tools/library/3d-parts/skateboard-a7585732), de Innerscene. El personaje se adapta con materiales y movimientos propios.
- [Ocean under an orange sky at sunset](https://archive.org/details/Ocean_under_an_orange_sky_at_sunset), de Pedro Sousa: video recortado y combinado con el cielo de la escena.
