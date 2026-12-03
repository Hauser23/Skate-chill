# Skate Chill

Un pequeño paseo de skate 3D al atardecer, construido con Three.js y Vite.

## Ejecutar

```sh
npm install
npm run dev
```

Abre la dirección local que muestra Vite en un navegador con WebGL y usa un teclado.

**Controles:** W impulsa, S frena, A y D giran, mantén espacio para agacharte y suéltalo para hacer un ollie; R reinicia. Los parámetros de movimiento y cámara están en `src/config.js`.

Para generar una versión estática con rutas relativas, ejecuta `npm run build`. Esta primera etapa es un prototipo sin objetivos ni puntuación.

El paisaje, el personaje y las texturas se generan localmente: no requieren CDN ni descargas de recursos al jugar. La escena usa WebGL y sombras dinámicas.
