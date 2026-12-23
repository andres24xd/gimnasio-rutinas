# Rutinas de gimnasio

Aplicación web (PWA) para celular con las rutinas semanales de **Andres** y **Faylith**.
Sin backend: todo se guarda en `localStorage` del dispositivo y la app funciona sin internet.

## Cómo usarla

1. Al abrir, eliges quién entrena.
2. Se muestra el día de hoy (sábado y domingo: descanso). Puedes cambiar a cualquier día con la barra superior; la barra siempre muestra la semana calendario actual, de lunes a domingo. Los días futuros se pueden ver, pero no se pueden registrar.
3. En cada ejercicio: animación de la posición inicial y final, músculo principal, series × rango de reps, peso, descanso y nota de técnica.
4. Cargas el peso y las reps reales de cada serie y la marcas con ✓. Al marcarla arranca el temporizador de descanso.
5. Cuando completas todas las series con buena técnica, la app sugiere qué hacer la próxima semana.

## Estructura

```
index.html          pantalla y contenedores
css/styles.v9.css  estilos (mobile-first, modo oscuro, tema azul/rosa por usuario)
js/app.v9.js        lógica: vistas, series, temporizadores, progresión, gráficas
rutinas.json        TODAS las rutinas y el catálogo de ejercicios (acá se edita)
sw.js               service worker (caché offline)
manifest.webmanifest datos para instalarla como app
fonts/              Manrope y Sora (woff2 self-hosted, subconjunto latin)
img/ex/             animaciones en WebP (2 imágenes por ejercicio)
icons/              iconos de la app
```

## Aspecto

- Tema oscuro con acento por usuario: **Andres** en azul y **Faylith** en rosa/coral.
- Títulos en **Sora** y texto en **Manrope**, servidas localmente (funcionan offline).
- Para cambiar un color de acento, editar las variables `--acc-rgb`, `--acc` y `--acc-2` en `css/styles.v9.css`.

## Actualizaciones en el celular

- El nombre de `css/styles.v9.css` y `js/app.v9.js` incluye la versión: al publicar una versión
  nueva, hay que renombrarlos (por ejemplo `styles.v10.css`), actualizarlos en `index.html` y `sw.js`,
  y subir `VERSION`/`CACHE` en `sw.js`. Así una caché vieja del celular no puede servir archivos viejos.
- Al abrir la app con internet, el service worker nuevo se activa enseguida (las fotos se precargan
  después, en segundo plano) y la página se recarga una sola vez.
- En **Ajustes → Versión de la app** está el botón **↻ Buscar actualización**, que borra la caché
  vieja y recarga la última versión publicada sin tocar los datos guardados.

## Cómo editar las rutinas

Todo vive en `rutinas.json`:

- **`ejercicios`**: catálogo. Cada ejercicio se define una sola vez con `nombre`, `musculo`, `db`
  (ID en [free-exercise-db](https://github.com/yuhonas/free-exercise-db)), `alt` (alternativa sin
  máquina), `nota` (técnica) y `aviso` (cuando la animación no es exactamente el ejercicio).
- **`usuarios.<nombre>.dias.<dia>.ejercicios`**: lista de `{ "ej": "id-del-ejercicio", "series": 3,
  "reps": "8-10", "descanso": "2 min" }`. Si un ejercicio puntual necesita otros valores, se
  sobrescribe ahí mismo (por ejemplo `nombre`, `series`, `reps`, `descanso`).
- **`config`**: incremento de peso por defecto y cuántas semanas antes de la descarga.

Después de editar, recarga la página. La versión cacheada se actualiza sola al volver a entrar con
internet.

## Progresión

- Todas las series en el **tope del rango** y con la casilla de técnica marcada → la próxima semana
  sube el **menor incremento configurable** (1 a 5 kg) y vuelve al mínimo de reps.
- Si no llegó al tope → mantiene el peso y sube 1 rep (hasta el tope del rango).
- Tras **6, 7 u 8 semanas** seguidas en el tope → sugiere una **semana de descarga** (−40 %).

## Datos

- Se guardan por usuario en `localStorage`.
- **Ajustes → Exportar** descarga un `.json` con todo; **Importar** lo restaura (reemplaza).

## Créditos

Las animaciones provienen de [yuhonas/free-exercise-db](https://github.com/yuhonas/free-exercise-db)
(licencia de dominio público). Los nombres de los ejercicios son los del archivo `rutinas.md`.
