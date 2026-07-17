# NSH · Calculadora de Shinobi PRO

Calculadora de combate por equipos para RPG de shinobis (Naruto). Permite gestionar personajes, calcular atributos derivados, crear técnicas con fórmulas personalizadas y simular combate por rondas.

## Características

- **Sistema de estadísticas** con 10 atributos (NIN, TAI, GEN, INT, FUE, AGI, SM, ESTAMINA, ARMA, ACCIONES) que generan atributos derivados (VIT, CH, Velocidad, Resistencia, Reflejos 0-6, Percepción 0-6)
- **Combate por equipos** con panel de Equipo 1 (Jugador + Aliados) y Equipo 2 (Enemigos)
- **ACC compartida** por equipo (auto-ajustable según miembros activos: 1 miembro=3, 2+=5)
- **0CH individual** por personaje (acciones que consumen 0 de chakra)
- **Técnicas** con fórmulas de daño personalizables, clasificación (ofensiva, defensiva, combo, etc.), cooldown, alcance y daño indirecto (DoT)
- **Sistema de DoT (Daño over Time)** con tipos ilimitados, acumulación y tick global por ACC consumida
- **Extremidades** con estados (ok / inhabilitada / amputada) y conteo de turnos por acción que consume ACC
- **Daño por objetivo** en historial de combate (campo `targetDmg` por entrada de registro)
- **Campos VEL, RES%, DEF** editables por combatiente en las member cards
- **Order de defensa contra daño recibido**: (1) Defensa fija de habilidades/técnicas → (2) Defensa pasiva (flat) → (3) Resistencia porcentual
- **Probabilidad de victoria** dinámica calculada desde VIT, CH, ACC, 0CH, VEL, RES%, DEF, con multiplicadores de rango y bonuses por traits (+3 por nivel de REF/PER, +15 por dojutsu, +25 por kuchiyose), penalizada por DoTs activos y extremidades dañadas
- **Traits especiales** por personaje (healer, sensor, kuchiyose, 0CH, genjutsu, arma, debilidad, contenido limitado, dojutsu) con sistema de puntos y selector de objetivo
- **Historial de combate** por rondas con registro manual de acciones y seguimiento de enemigos caídos
- **Exportar TXT** del registro de combate (formato texto plano con rondas, daño, CDs, DoTs, ticks, estado final)
- **Exportar/Copiar técnicas** en formato `*Nombre / -dmg / CH CH / CD: Nr / Alcance, Acción` con botones TXT, CSV y copia rápida
- **Vista en nueva pestaña** para técnicas (con botón 📋 de copia por técnica), estadísticas y mapa de cuadrículas
- **Importar enemigos** desde JSON o CSV
- **Mapa de cuadrículas** interactivo embebido en la pestaña Mapa con:
  - Terrenos (suelo, pared, obstáculo, agua)
  - Movimiento por VEL con pathfinding BFS
  - Posiciones por defecto: jugador col=2, aliados col=3,4,5... (al lado del jugador), enemigos col=8,9,10... (5 celdas de distancia)
  - Fase de preparación con movimiento ilimitado
  - Registro de movimientos agrupado por rondas con navegación individual (◀/▶/◉)
  - Edición (✎) y eliminación (✕) de entradas del log
  - Botones para agregar entidades manualmente (+Aliado/+Enemigo)
  - MOV editable por entidad
  - Herramientas de terreno y undo de movimientos
  - Reset de posición de entidades (sin borrarlas)
  - Auto-reset de MOV al cambiar de ronda
- **Exportar/Importar** personajes en formato JSON
- **Guardado automático** en localStorage

## Estructura

```
naruto/
├── index.html          ← Abrir este archivo en el navegador
├── ultima.html         ← Copia autocontenido de respaldo
├── css/
│   └── styles.css      ← Estilos de la aplicación
├── js/
│   ├── app.js          ← Lógica principal de la aplicación
│   └── grid.js         ← Mapa de cuadrículas (canvas, pathfinding, movimiento)
└── README.md           ← Este archivo
```

## Cómo usar

1. Abrir `index.html` en cualquier navegador moderno
2. Crear un personaje con el botón "+ Nuevo personaje"
3. Configurar estadísticas y rango
4. Crear técnicas en la pestaña Técnicas
5. Usar la pestaña Combate para gestionar rondas, traits y combate por equipos

### Pestañas

- **Stats** — Estadísticas básicas, rangos, traits y estadísticas derivadas (VIT, CH, VEL, RES, REF, PER) con DEF/RES editables
- **Combate** — Rondas (◀/▶), Combate por Equipos (Equipo 1 y Equipo 2 lado a lado) y Traits (debajo)
- **Mapa** — Mapa de cuadrículas embebido con entidades, movimiento y registro
- **Técnicas** — Lista de técnicas con botones de copia, export TXT/CSV
- **Calculadora** — Calculadora de daño de técnica y calculadora de daño recibido

### Mapa de Cuadrículas

- El mapa se embebe directamente en la pestaña Mapa (también disponible en nueva pestaña)
- Seleccionar entidades haciendo clic en ellas
- Mover haciendo clic en una celda alcanzable (costo BFS = casillas gastadas)
- En fase de preparación el movimiento es ilimitado (no consume MOV)
- Herramientas: pared (█), obstáculo (▓), agua (~), borrar (✕)
- Botón "Retroceder" para deshacer el último movimiento
- Botón "Reset Mov" para restaurar todos los MOV
- Botón "Reset Pos" reposiciona entidades sin borrarlas
- Botones ◀/▶/◉ para navegar entre rondas del registro de movimientos
- Botones +Aliado/+Enemigo para agregar entidades manualmente
- Input MOV editable por entidad para ajustar velocidad máxima
- Al cambiar de ronda, los MOV se resetean automáticamente

### Técnicas

- Botón 📋 en la sección de técnicas para copiar todas en formato de texto
- Botones TXT y CSV para exportar la lista de técnicas
- En la vista de técnica en pestaña nueva, cada técnica tiene su propio botón 📋 de copia rápida

## Tecnologías

- HTML5, CSS3, JavaScript vanilla (sin dependencias)
- Canvas API para el mapa de cuadrículas
- Google Fonts: Shippori Mincho, IBM Plex Sans, IBM Plex Mono
- Almacenamiento: localStorage

## Notas

- Los datos se guardan automáticamente en el navegador
- Compatible con versiones anteriores del sistema de personajes
- Las fórmulas de técnicas soportan expresiones matemáticas complejas con todas las estadísticas
- El mapa de cuadrículas permite grids de hasta 80x80 celdas
- REF y PER van de 0 a 6 y afectan la probabilidad de victoria (+3 por nivel)
- El trait Dojutsu otorga +15 a la probabilidad de victoria
