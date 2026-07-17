(function(){
  "use strict";

  function escapeHtml(str){
    return String(str).replace(/[&<>"']/g, m => ({
      "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"
    }[m]));
  }

  const GRID_STORAGE_KEY = "nshrpg-grid-data";
  let gridState = {
    width: 20,
    height: 15,
    cellSize: 32,
    cells: [],
    entities: [],
    walls: [],
    selectedEntity: null,
    hoveredCell: null,
    tool: "select",
    isDragging: false,
    dragStart: null,
    viewingRound: "PREPARACION",
    editingLogIdx: null,
    movementLog: []
  };

  let gridCanvas = null;
  let gridCtx = null;
  let gridModal = null;

  function initGrid() {
    gridCanvas = document.getElementById("gridCanvas");
    gridCtx = gridCanvas ? gridCanvas.getContext("2d") : null;
    gridModal = document.getElementById("gridModal");
  }

  function createDefaultCells(w, h) {
    const cells = [];
    for(let r = 0; r < h; r++) {
      cells[r] = [];
      for(let c = 0; c < w; c++) {
        cells[r][c] = { terrain: "ground", passable: true };
      }
    }
    return cells;
  }

  function loadGridState() {
    try {
      const raw = localStorage.getItem(GRID_STORAGE_KEY);
      if(raw) {
        const saved = JSON.parse(raw);
        gridState.width = saved.width || 20;
        gridState.height = saved.height || 15;
        gridState.cells = saved.cells || createDefaultCells(gridState.width, gridState.height);
        gridState.walls = saved.walls || [];
        gridState.entities = saved.entities || [];
        gridState.movementLog = saved.movementLog || [];
        gridState.viewingRound = saved.viewingRound || "PREPARACION";
      } else {
        gridState.cells = createDefaultCells(gridState.width, gridState.height);
      }
    } catch(e) {
      gridState.cells = createDefaultCells(gridState.width, gridState.height);
    }
  }

  function saveGridState() {
    try {
      localStorage.setItem(GRID_STORAGE_KEY, JSON.stringify({
        width: gridState.width,
        height: gridState.height,
        cells: gridState.cells,
        walls: gridState.walls,
        entities: gridState.entities,
        movementLog: gridState.movementLog || [],
        viewingRound: gridState.viewingRound || "PREPARACION"
      }));
    } catch(e) {}
  }

  function syncEntitiesFromCombat(c) {
    if(!c) return;
    const existing = gridState.entities.map(e => e.id);
    const midRow = Math.floor(gridState.height / 2);

    // Add player at col=2
    if(!existing.includes("player")) {
      const pos = findFreeCell(midRow, 2);
      gridState.entities.push({
        id: "player",
        nombre: c.nombre,
        type: "player",
        row: pos.row,
        col: pos.col,
        color: "#4fb8a1",
        velocidad: c.velocidadManual || 10,
        movesLeft: c.velocidadManual || 10
      });
    } else {
      const p = gridState.entities.find(e => e.id === "player");
      if(p) {
        p.nombre = c.nombre;
        p.velocidad = c.velocidadManual || 10;
        if(p.movesLeft === undefined) p.movesLeft = p.velocidad;
      }
    }

    // Collect allies and enemies
    const allies = [];
    const enemies = [];
    Object.keys(c.combatientesExtra).forEach(key => {
      const cb = c.combatientesExtra[key];
      if(cb.activo) {
        if(cb.tipo === "enemigo") enemies.push({ key, cb });
        else allies.push({ key, cb });
      }
    });

    // Add allies at col=3,4,5... (next to player)
    allies.forEach((a, i) => {
      if(!existing.includes(a.key)) {
        const pos = findFreeCell(midRow, 3 + i);
        gridState.entities.push({
          id: a.key,
          nombre: a.cb.nombre,
          type: "ally",
          row: pos.row,
          col: pos.col,
          color: "#4fa3b8",
          velocidad: a.cb.velocidadManual || 10,
          movesLeft: a.cb.velocidadManual || 10
        });
      } else {
        const ent = gridState.entities.find(e => e.id === a.key);
        if(ent) {
          ent.nombre = a.cb.nombre;
          ent.velocidad = a.cb.velocidadManual || 10;
          if(ent.movesLeft === undefined) ent.movesLeft = ent.velocidad;
        }
      }
    });

    // Add enemies at col=8,9,10... (5 cells from allies)
    enemies.forEach((e, i) => {
      if(!existing.includes(e.key)) {
        const pos = findFreeCell(midRow, 8 + i);
        gridState.entities.push({
          id: e.key,
          nombre: e.cb.nombre,
          type: "enemy",
          row: pos.row,
          col: pos.col,
          color: "#c24545",
          velocidad: e.cb.velocidadManual || 10,
          movesLeft: e.cb.velocidadManual || 10
        });
      } else {
        const ent = gridState.entities.find(en => en.id === e.key);
        if(ent) {
          ent.nombre = e.cb.nombre;
          ent.velocidad = e.cb.velocidadManual || 10;
          if(ent.movesLeft === undefined) ent.movesLeft = ent.velocidad;
        }
      }
    });

    // Remove inactive
    gridState.entities = gridState.entities.filter(e => {
      if(e.id === "player") return true;
      const cb = c.combatientesExtra[e.id];
      return cb && cb.activo;
    });
  }

  function drawGrid() {
    if(!gridCtx || !gridCanvas) return;
    const { width, height, cellSize, cells, entities, hoveredCell, selectedEntity } = gridState;
    const canvasW = width * cellSize;
    const canvasH = height * cellSize;
    gridCanvas.width = canvasW;
    gridCanvas.height = canvasH;

    gridCtx.clearRect(0, 0, canvasW, canvasH);

    // Draw cells
    for(let r = 0; r < height; r++) {
      for(let c = 0; c < width; c++) {
        const x = c * cellSize;
        const y = r * cellSize;
        const cell = cells[r] && cells[r][c];
        if(!cell) continue;

        if(cell.terrain === "wall") {
          gridCtx.fillStyle = "#0a0a0a";
        } else if(cell.terrain === "obstacle") {
          gridCtx.fillStyle = "#8b2500";
        } else if(cell.terrain === "water") {
          gridCtx.fillStyle = "#1a5276";
        } else {
          gridCtx.fillStyle = (r + c) % 2 === 0 ? "#1a2230" : "#1e2738";
        }
        gridCtx.fillRect(x, y, cellSize, cellSize);

        // Grid lines
        gridCtx.strokeStyle = "#2a3441";
        gridCtx.lineWidth = 0.5;
        gridCtx.strokeRect(x, y, cellSize, cellSize);
      }
    }

    // Highlight hovered cell
    if(hoveredCell) {
      gridCtx.strokeStyle = "#c9a24b";
      gridCtx.lineWidth = 2;
      gridCtx.strokeRect(hoveredCell.col * cellSize + 1, hoveredCell.row * cellSize + 1, cellSize - 2, cellSize - 2);
    }

    // Highlight reachable cells when entity selected
    if(selectedEntity) {
      const sel = entities.find(e => e.id === selectedEntity);
      if(sel && sel.movesLeft > 0) {
        const reachable = getReachableCells(sel.row, sel.col, sel.movesLeft);
        reachable.forEach((cost, key) => {
          const [r, c] = key.split(",").map(Number);
          gridCtx.fillStyle = `rgba(79,184,161,${0.15 + (1 - cost / sel.movesLeft) * 0.15})`;
          gridCtx.fillRect(c * cellSize + 1, r * cellSize + 1, cellSize - 2, cellSize - 2);
          // Cost label
          gridCtx.fillStyle = "rgba(79,184,161,0.6)";
          gridCtx.font = `${Math.floor(cellSize * 0.28)}px 'IBM Plex Mono', monospace`;
          gridCtx.textAlign = "center";
          gridCtx.textBaseline = "middle";
          gridCtx.fillText(cost, c * cellSize + cellSize / 2, r * cellSize + cellSize / 2);
        });
      }
    }

    // Draw distance lines from selected entity
    if(selectedEntity && hoveredCell) {
      const sel = entities.find(e => e.id === selectedEntity);
      if(sel) {
        const sx = sel.col * cellSize + cellSize / 2;
        const sy = sel.row * cellSize + cellSize / 2;
        const hx = hoveredCell.col * cellSize + cellSize / 2;
        const hy = hoveredCell.row * cellSize + cellSize / 2;
        gridCtx.beginPath();
        gridCtx.setLineDash([4, 4]);
        gridCtx.strokeStyle = "#c9a24b88";
        gridCtx.lineWidth = 1.5;
        gridCtx.moveTo(sx, sy);
        gridCtx.lineTo(hx, hy);
        gridCtx.stroke();
        gridCtx.setLineDash([]);

        // Distance label
        const dist = Math.sqrt(Math.pow(sel.row - hoveredCell.row, 2) + Math.pow(sel.col - hoveredCell.col, 2));
        const manhattan = Math.abs(sel.row - hoveredCell.row) + Math.abs(sel.col - hoveredCell.col);
        const bfs = bfsDistance(sel.row, sel.col, hoveredCell.row, hoveredCell.col);
        const midX = (sx + hx) / 2;
        const midY = (sy + hy) / 2;
        gridCtx.fillStyle = "#c9a24b";
        gridCtx.font = "bold 11px 'IBM Plex Mono', monospace";
        gridCtx.textAlign = "center";
        const bfsStr = bfs >= 0 ? bfs : "∞";
        gridCtx.fillText(`${bfsStr}cam / MOV: ${sel.movesLeft}/${sel.velocidad}`, midX, midY - 6);
      }
    }

    // Draw entities
    entities.forEach(e => {
      const x = e.col * cellSize + cellSize / 2;
      const y = e.row * cellSize + cellSize / 2;
      const radius = cellSize * 0.35;

      // Shadow
      gridCtx.beginPath();
      gridCtx.arc(x + 1, y + 1, radius, 0, Math.PI * 2);
      gridCtx.fillStyle = "rgba(0,0,0,0.3)";
      gridCtx.fill();

      // Circle
      gridCtx.beginPath();
      gridCtx.arc(x, y, radius, 0, Math.PI * 2);
      gridCtx.fillStyle = e.color || "#8f9baa";
      gridCtx.fill();
      gridCtx.strokeStyle = e.id === selectedEntity ? "#c9a24b" : "#0c1016";
      gridCtx.lineWidth = e.id === selectedEntity ? 3 : 2;
      gridCtx.stroke();

      // Initial
      gridCtx.fillStyle = "#0c1016";
      gridCtx.font = `bold ${Math.floor(cellSize * 0.35)}px 'IBM Plex Mono', monospace`;
      gridCtx.textAlign = "center";
      gridCtx.textBaseline = "middle";
      gridCtx.fillText(e.nombre.charAt(0).toUpperCase(), x, y);

      // Name label
      gridCtx.fillStyle = "#e8ecf1";
      gridCtx.font = `${Math.floor(cellSize * 0.25)}px 'IBM Plex Sans', sans-serif`;
      gridCtx.textBaseline = "top";
      const nameW = gridCtx.measureText(e.nombre).width;
      gridCtx.fillStyle = "rgba(12,16,22,0.8)";
      gridCtx.fillRect(x - nameW/2 - 2, y + radius + 2, nameW + 4, cellSize * 0.25 + 2);
      gridCtx.fillStyle = e.id === selectedEntity ? "#c9a24b" : "#e8ecf1";
      gridCtx.fillText(e.nombre, x, y + radius + 3);
    });
  }

  function getCellFromEvent(e) {
    if(!gridCanvas) return null;
    const rect = gridCanvas.getBoundingClientRect();
    const scaleX = gridCanvas.width / rect.width;
    const scaleY = gridCanvas.height / rect.height;
    const x = (e.clientX - rect.left) * scaleX;
    const y = (e.clientY - rect.top) * scaleY;
    const col = Math.floor(x / gridState.cellSize);
    const row = Math.floor(y / gridState.cellSize);
    if(row < 0 || row >= gridState.height || col < 0 || col >= gridState.width) return null;
    return { row, col };
  }

  function getEntityAt(row, col) {
    return gridState.entities.find(e => e.row === row && e.col === col);
  }

  function findFreeCell(row, col) {
    if(!getEntityAt(row, col)) return { row, col };
    const dirs = [[0,1],[0,-1],[1,0],[-1,0],[1,1],[1,-1],[-1,1],[-1,-1]];
    for(let dist = 1; dist <= 10; dist++) {
      for(const [dr, dc] of dirs) {
        const nr = row + dr * dist;
        const nc = col + dc * dist;
        if(nr >= 0 && nr < gridState.height && nc >= 0 && nc < gridState.width) {
          if(!getEntityAt(nr, nc)) return { row: nr, col: nc };
        }
      }
    }
    return { row, col };
  }

  function bfsDistance(startRow, startCol, endRow, endCol) {
    const { width, height, cells } = gridState;
    if(startRow === endRow && startCol === endCol) return 0;
    const visited = new Set();
    const queue = [[startRow, startCol, 0]];
    visited.add(`${startRow},${startCol}`);
    const dirs = [[-1,0],[1,0],[0,-1],[0,1],[-1,-1],[-1,1],[1,-1],[1,1]];
    while(queue.length > 0) {
      const [r, c, d] = queue.shift();
      for(const [dr, dc] of dirs) {
        const nr = r + dr;
        const nc = c + dc;
        const key = `${nr},${nc}`;
        if(nr < 0 || nr >= height || nc < 0 || nc >= width) continue;
        if(visited.has(key)) continue;
        const cell = cells[nr] && cells[nr][nc];
        if(!cell || !cell.passable) continue;
        if(nr === endRow && nc === endCol) return d + 1;
        visited.add(key);
        queue.push([nr, nc, d + 1]);
      }
    }
    return -1;
  }

  function getReachableCells(startRow, startCol, maxMoves) {
    const { width, height, cells, entities } = gridState;
    const reachable = new Map();
    const visited = new Set();
    const queue = [[startRow, startCol, 0]];
    visited.add(`${startRow},${startCol}`);
    const dirs = [[-1,0],[1,0],[0,-1],[0,1],[-1,-1],[-1,1],[1,-1],[1,1]];
    while(queue.length > 0) {
      const [r, c, d] = queue.shift();
      for(const [dr, dc] of dirs) {
        const nr = r + dr;
        const nc = c + dc;
        const key = `${nr},${nc}`;
        if(nr < 0 || nr >= height || nc < 0 || nc >= width) continue;
        if(visited.has(key)) continue;
        const cell = cells[nr] && cells[nr][nc];
        if(!cell || !cell.passable) continue;
        const cost = d + 1;
        if(cost > maxMoves) continue;
        visited.add(key);
        // Don't include cells occupied by other entities
        const occupied = entities.find(e => e.row === nr && e.col === nc);
        if(!occupied) {
          reachable.set(key, cost);
        }
        queue.push([nr, nc, cost]);
      }
    }
    return reachable;
  }

  function renderGridPanel(c) {
    if(!c) return "";
    syncEntitiesFromCombat(c);
    return `
      <div class="grid-panel">
        <div class="grid-toolbar">
          <span class="grid-toolbar-label">Herramienta:</span>
          <button class="grid-tool-btn ${gridState.tool==='select'?'active':''}" data-grid-tool="select" title="Seleccionar/Mover">↖</button>
          <button class="grid-tool-btn ${gridState.tool==='wall'?'active':''}" data-grid-tool="wall" title="Pared">█</button>
          <button class="grid-tool-btn ${gridState.tool==='obstacle'?'active':''}" data-grid-tool="obstacle" title="Obstáculo">▓</button>
          <button class="grid-tool-btn ${gridState.tool==='water'?'active':''}" data-grid-tool="water" title="Agua">~</button>
          <button class="grid-tool-btn ${gridState.tool==='erase'?'active':''}" data-grid-tool="erase" title="Borrar">✕</button>
          <span class="grid-toolbar-sep"></span>
          <button class="grid-tool-btn" data-grid-action="clearMap" title="Limpiar mapa">Limpiar</button>
          <button class="grid-tool-btn" data-grid-action="resetEntities" title="Reposicionar entidades">Reset Pos</button>
          <button class="grid-tool-btn" data-grid-action="resetMov" title="Resetear movimientos de todos">Reset Mov</button>
          <button class="grid-tool-btn" data-grid-action="undoMove" title="Deshacer último movimiento">↩ Retroceder</button>
          <span class="grid-toolbar-sep"></span>
          <button class="grid-tool-btn" data-grid-round="prev" title="Ronda anterior">◀ Ronda</button>
          <span class="grid-round-label" id="gridRoundLabel">${c.rondaActual === "PREPARACION" ? "PREP" : "R" + c.rondaActual}</span>
          <button class="grid-tool-btn" data-grid-round="next" title="Ronda siguiente">Ronda ▶</button>
        </div>
        <div class="grid-canvas-wrap">
          <canvas id="gridCanvas"></canvas>
        </div>
        <div class="grid-info-panel" id="gridInfoPanel">
          ${renderGridInfo(c)}
        </div>
        <div id="gridMovementLogWrap">
          ${renderMovementLog(c)}
        </div>
      </div>
    `;
  }

  function renderGridInfo(c) {
    const entities = gridState.entities;
    const isPrep = c && c.rondaActual === "PREPARACION";
    let html = `<div class="grid-entities-list">`;
    entities.forEach(e => {
      const sel = e.id === gridState.selectedEntity ? " selected" : "";
      const movStr = `${e.movesLeft || 0}/${e.velocidad || 10}`;
      html += `<div class="grid-entity-item${sel}" data-grid-select="${e.id}">
        <span class="grid-entity-dot" style="background:${e.color}"></span>
        <span class="grid-entity-name">${escapeHtml(e.nombre)}</span>
        <span class="grid-entity-mov">
          <input type="number" class="grid-mov-input" data-grid-mov="${e.id}" value="${e.velocidad || 10}" min="1" max="99" title="MOV max">
        </span>
        <span class="grid-entity-mov-left">${isPrep ? "∞" : (e.movesLeft || 0)}</span>
        <span class="grid-entity-pos">[${e.row},${e.col}]</span>
      </div>`;
    });
    html += `</div>`;

    // Add entity buttons
    html += `<div class="grid-add-entity">
      <button class="grid-add-btn grid-add-ally" data-grid-add="aliado">+ Aliado</button>
      <button class="grid-add-btn grid-add-enemy" data-grid-add="enemigo">+ Enemigo</button>
    </div>`;

    // Distances from selected entity
    if(gridState.selectedEntity) {
      const sel = entities.find(e => e.id === gridState.selectedEntity);
      if(sel) {
        html += `<div class="grid-distances"><div class="grid-dist-title">Distancias desde ${escapeHtml(sel.nombre)} (MOV: ${isPrep ? "∞" : (sel.movesLeft + "/" + sel.velocidad)}):</div>`;
        entities.forEach(e => {
          if(e.id === sel.id) return;
          const bfs = bfsDistance(sel.row, sel.col, e.row, e.col);
          const bfsStr = bfs >= 0 ? bfs : "∞";
          const canReach = bfs >= 0 && (isPrep || bfs <= sel.movesLeft);
          html += `<div class="grid-dist-row">
            <span class="grid-dist-name" style="color:${e.color}">${escapeHtml(e.nombre)}</span>
            <span class="grid-dist-val" style="${canReach ? 'color:var(--jade)' : ''}">${bfsStr}cam</span>
          </div>`;
        });
        html += `</div>`;
      }
    }

    // Size controls
    html += `<div class="grid-size-controls">
      <label>Filas: <input type="number" id="gridHeightInput" value="${gridState.height}" min="5" max="80" class="grid-size-input"></label>
      <label>Cols: <input type="number" id="gridWidthInput" value="${gridState.width}" min="5" max="80" class="grid-size-input"></label>
      <button class="grid-tool-btn" data-grid-action="resizeGrid">Aplicar</button>
    </div>`;

    return html;
  }

  function renderMovementLog(c) {
    const log = gridState.movementLog || [];
    if(log.length === 0) {
      return `<div class="grid-movement-log"><div class="grid-log-title">Registro de Movimientos</div><div class="grid-log-empty">Sin movimientos</div></div>`;
    }
    // Group by ronda
    const groups = {};
    log.forEach((entry, idx) => {
      const r = entry.ronda || "?";
      if(!groups[r]) groups[r] = [];
      groups[r].push({ ...entry, _idx: idx });
    });
    const rondas = Object.keys(groups);
    const vr = gridState.viewingRound || "PREPARACION";
    let html = `<div class="grid-movement-log">
      <div class="grid-log-header">
        <span class="grid-log-title">Registro (${log.length})</span>
        <button class="grid-log-clear" data-grid-action="clearLog">Limpiar</button>
      </div>
      <div class="grid-log-nav">
        <button class="grid-log-nav-btn" data-grid-log-nav="prev" title="Ronda anterior">◀</button>
        <span class="grid-log-nav-label">Ronda: ${vr === "PREPARACION" ? "PREP" : vr}</span>
        <button class="grid-log-nav-btn" data-grid-log-nav="next" title="Ronda siguiente">▶</button>
        <button class="grid-log-nav-btn grid-log-nav-sync" data-grid-log-nav="sync" title="Ir a ronda de combate">◉</button>
      </div>
      <div class="grid-log-entries">`;
    rondas.forEach(r => {
      const entries = groups[r];
      const label = r === "PREPARACION" ? "PREPARACIÓN" : "RONDA " + r;
      html += `<div class="grid-log-round-group"><span class="grid-log-round-label">--- ${label} ---</span></div>`;
      entries.forEach(entry => {
        const ent = gridState.entities.find(e => e.id === entry.entityId);
        html += `<div class="grid-log-entry" data-grid-log-idx="${entry._idx}">
          <span class="grid-log-entity" style="color:${ent?.color||'#e8ecf1'}">${escapeHtml(entry.entity)}</span>
          <span class="grid-log-route">[${entry.fromRow},${entry.fromCol}] → [${entry.toRow},${entry.toCol}]</span>
          <span class="grid-log-cost">${entry.cost > 0 ? '-' + entry.cost : '0'}</span>
          <button class="grid-log-edit-btn" data-grid-log-edit="${entry._idx}" title="Editar">✎</button>
          <button class="grid-log-del-btn" data-grid-log-del="${entry._idx}" title="Eliminar">✕</button>
        </div>`;
      });
    });
    html += `</div></div>`;
    return html;
  }

  function bindGridActionListeners(c) {
    // Action buttons
    document.querySelectorAll("[data-grid-action]").forEach(btn => {
      btn.addEventListener("click", () => {
        const action = btn.dataset.gridAction;
        if(action === "clearMap") {
          gridState.cells = createDefaultCells(gridState.width, gridState.height);
          gridState.walls = [];
          saveGridState();
          drawGrid();
        } else if(action === "resetEntities") {
          gridState.entities.forEach(e => {
            const midRow = Math.floor(gridState.height / 2);
            if(e.type === "player") {
              const pos = findFreeCell(midRow, 2);
              e.row = pos.row; e.col = pos.col;
            } else if(e.type === "ally") {
              const allyIdx = gridState.entities.filter(en => en.type === "ally").indexOf(e);
              const pos = findFreeCell(midRow, 3 + allyIdx);
              e.row = pos.row; e.col = pos.col;
            } else if(e.type === "enemy") {
              const enemyIdx = gridState.entities.filter(en => en.type === "enemy").indexOf(e);
              const pos = findFreeCell(midRow, 8 + enemyIdx);
              e.row = pos.row; e.col = pos.col;
            }
          });
          saveGridState();
          drawGrid();
          updateGridInfo(c);
        } else if(action === "resetMov") {
          gridState.entities.forEach(e => { e.movesLeft = e.velocidad || 10; });
          saveGridState();
          drawGrid();
          updateGridInfo(c);
        } else if(action === "clearLog") {
          gridState.movementLog = [];
          saveGridState();
          const logWrap = document.getElementById("gridMovementLogWrap");
          if(logWrap) logWrap.innerHTML = renderMovementLog(c);
        } else if(action === "undoMove") {
          const log = gridState.movementLog;
          if(log && log.length > 0) {
            const entry = log.shift();
            const ent = gridState.entities.find(e => e.id === entry.entityId);
            if(ent) {
              ent.row = entry.fromRow;
              ent.col = entry.fromCol;
              ent.movesLeft = Math.min((ent.velocidad || 10), ent.movesLeft + entry.cost);
            }
            saveGridState();
            drawGrid();
            updateGridInfo(c);
          }
        } else if(action === "resizeGrid") {
          const newH = parseInt(document.getElementById("gridHeightInput").value) || 15;
          const newW = parseInt(document.getElementById("gridWidthInput").value) || 20;
          gridState.height = Math.max(5, Math.min(80, newH));
          gridState.width = Math.max(5, Math.min(80, newW));
          gridState.cells = createDefaultCells(gridState.width, gridState.height);
          saveGridState();
          drawGrid();
          updateGridInfo(c);
        }
      });
    });

    // Add entity buttons
    document.querySelectorAll("[data-grid-add]").forEach(btn => {
      btn.addEventListener("click", () => {
        const tipo = btn.dataset.gridAdd;
        const name = prompt("Nombre del " + (tipo === "aliado" ? "aliado" : "enemigo") + ":");
        if(!name) return;
        const key = tipo + "_" + Date.now();
        const midRow = Math.floor(gridState.height / 2);
        const isEnemy = tipo === "enemigo";
        const colBase = isEnemy ? 8 : 3;
        const existingCount = gridState.entities.filter(e => e.type === (isEnemy ? "enemy" : "ally")).length;
        const pos = findFreeCell(midRow, colBase + existingCount);
        gridState.entities.push({
          id: key,
          nombre: name,
          type: isEnemy ? "enemy" : "ally",
          row: pos.row,
          col: pos.col,
          color: isEnemy ? "#c24545" : "#4fa3b8",
          velocidad: 10,
          movesLeft: 10
        });
        saveGridState();
        drawGrid();
        updateGridInfo(c);
      });
    });

    // MOV input changes
    document.querySelectorAll("[data-grid-mov]").forEach(input => {
      input.addEventListener("change", () => {
        const id = input.dataset.gridMov;
        const val = parseInt(input.value) || 10;
        const ent = gridState.entities.find(e => e.id === id);
        if(ent) {
          ent.velocidad = val;
          ent.movesLeft = Math.min(ent.movesLeft || 0, val);
          saveGridState();
          drawGrid();
          updateGridInfo(c);
        }
      });
    });
  }

  function bindGridEvents(c) {
    if(!gridCanvas) return;
    initGrid();

    gridCanvas.addEventListener("mousemove", (e) => {
      const cell = getCellFromEvent(e);
      gridState.hoveredCell = cell;
      drawGrid();
    });

    gridCanvas.addEventListener("mousedown", (e) => {
      const cell = getCellFromEvent(e);
      if(!cell) return;
      const entity = getEntityAt(cell.row, cell.col);

      if(gridState.tool === "select") {
        // Edit mode: move entity to clicked cell and update log entry
        if(gridState.editingLogIdx !== null && !entity) {
          const sel = gridState.entities.find(en => en.id === gridState.selectedEntity);
          if(sel) {
            const targetCell = gridState.cells[cell.row] && gridState.cells[cell.row][cell.col];
            if(targetCell && targetCell.passable) {
              const entry = gridState.movementLog[gridState.editingLogIdx];
              if(entry) {
                const fromRow = sel.row, fromCol = sel.col;
                sel.row = cell.row;
                sel.col = cell.col;
                entry.toRow = cell.row;
                entry.toCol = cell.col;
                entry.cost = Math.abs(entry.fromRow - cell.row) + Math.abs(entry.fromCol - cell.col);
                gridState.editingLogIdx = null;
                saveGridState();
                drawGrid();
                updateGridInfo(c);
                return;
              }
            }
          }
          // If entity not found or cell not passable, cancel edit mode
          gridState.editingLogIdx = null;
          drawGrid();
          return;
        }
        gridState.editingLogIdx = null;

        if(entity) {
          gridState.selectedEntity = entity.id;
        } else if(gridState.selectedEntity) {
          const sel = gridState.entities.find(en => en.id === gridState.selectedEntity);
          const isPrep = c && c.rondaActual === "PREPARACION";
          if(sel && (isPrep || sel.movesLeft > 0)) {
            const bfsCost = bfsDistance(sel.row, sel.col, cell.row, cell.col);
            if(bfsCost > 0 && (isPrep || bfsCost <= sel.movesLeft)) {
              const targetCell = gridState.cells[cell.row] && gridState.cells[cell.row][cell.col];
              if(targetCell && targetCell.passable) {
                const occupied = getEntityAt(cell.row, cell.col);
                if(!occupied) {
                  const fromRow = sel.row, fromCol = sel.col;
                  sel.row = cell.row;
                  sel.col = cell.col;
                  if(!isPrep) sel.movesLeft = Math.max(0, sel.movesLeft - bfsCost);
                  if(!gridState.movementLog) gridState.movementLog = [];
                  gridState.movementLog.unshift({
                    entity: sel.nombre,
                    entityId: sel.id,
                    fromRow, fromCol,
                    toRow: cell.row, toCol: cell.col,
                    cost: isPrep ? 0 : bfsCost,
                    ronda: c ? c.rondaActual : "?",
                    ts: Date.now()
                  });
                  if(gridState.movementLog.length > 50) gridState.movementLog.length = 50;
                  saveGridState();
                }
              }
            }
          }
        }
      } else if(gridState.tool === "wall") {
        gridState.cells[cell.row][cell.col] = { terrain: "wall", passable: false };
        saveGridState();
      } else if(gridState.tool === "obstacle") {
        gridState.cells[cell.row][cell.col] = { terrain: "obstacle", passable: false };
        saveGridState();
      } else if(gridState.tool === "water") {
        gridState.cells[cell.row][cell.col] = { terrain: "water", passable: true };
        saveGridState();
      } else if(gridState.tool === "erase") {
        gridState.cells[cell.row][cell.col] = { terrain: "ground", passable: true };
        saveGridState();
      }
      drawGrid();
      updateGridInfo(c);
    });

    gridCanvas.addEventListener("mouseup", () => {
      saveGridState();
    });

    gridCanvas.addEventListener("mouseleave", () => {
      gridState.hoveredCell = null;
      drawGrid();
    });

    // Tool buttons
    document.querySelectorAll("[data-grid-tool]").forEach(btn => {
      btn.addEventListener("click", () => {
        gridState.tool = btn.dataset.gridTool;
        document.querySelectorAll("[data-grid-tool]").forEach(b => b.classList.remove("active"));
        btn.classList.add("active");
      });
    });

    // Re-bindable action/add/mov listeners
    bindGridActionListeners(c);

    // Round advancement buttons (modal - has direct access to c)
    document.querySelectorAll("[data-grid-round]").forEach(btn => {
      btn.addEventListener("click", () => {
        if(!c) return;
        const dir = btn.dataset.gridRound;
        if(dir === "next") {
          if(c.rondaActual === "PREPARACION") c.rondaActual = 1;
          else c.rondaActual = parseInt(c.rondaActual) + 1;
        } else if(dir === "prev") {
          if(c.rondaActual === "PREPARACION") return;
          if(c.rondaActual === 1) c.rondaActual = "PREPARACION";
          else c.rondaActual = parseInt(c.rondaActual) - 1;
        }
        // Reset ACC and 0CH like the main app does
        Object.keys(c.equipoAcciones).forEach(eq => {
          c.equipoAcciones[eq].actual = c.equipoAcciones[eq].max;
        });
        c.acciones0CHActual = c.acciones0CHMax;
        Object.keys(c.combatientesExtra).forEach(key => {
          c.combatientesExtra[key].acciones0CHActual = c.combatientesExtra[key].acciones0CHMax || 2;
        });
        // Auto-reset movesLeft on round change
        gridState.entities.forEach(e => { e.movesLeft = e.velocidad || 10; });
        c.log.push({ id: Date.now().toString(36), isRoundHeader: true, ronda: c.rondaActual });
        if(typeof window._nshRecalc === "function") window._nshRecalc(c);
        if(typeof window._nshSave === "function") window._nshSave();
        if(typeof window._nshRender === "function") window._nshRender();
        // Update round label in grid
        const lbl = document.getElementById("gridRoundLabel");
        if(lbl) lbl.textContent = c.rondaActual === "PREPARACION" ? "PREP" : "R" + c.rondaActual;
        gridState.viewingRound = c.rondaActual;
        saveGridState();
        drawGrid();
        updateGridInfo(c);
      });
    });

    // Log navigation
    document.querySelectorAll("[data-grid-log-nav]").forEach(btn => {
      btn.addEventListener("click", () => {
        const dir = btn.dataset.gridLogNav;
        const log = gridState.movementLog || [];
        // Get unique round keys in order
        const roundKeys = [];
        log.forEach(e => { const r = e.ronda || "?"; if(!roundKeys.includes(r)) roundKeys.push(r); });
        if(roundKeys.length === 0) return;

        if(dir === "sync" && c) {
          gridState.viewingRound = c.rondaActual;
        } else if(dir === "prev" || dir === "next") {
          const vr = gridState.viewingRound || "PREPARACION";
          let idx = roundKeys.indexOf(vr);
          if(idx === -1) idx = 0;
          idx = dir === "prev" ? Math.max(0, idx - 1) : Math.min(roundKeys.length - 1, idx + 1);
          gridState.viewingRound = roundKeys[idx];
        }
        saveGridState();
        // Scroll to viewing round group
        const vr = gridState.viewingRound;
        const groups = document.querySelectorAll(".grid-log-round-group");
        groups.forEach(g => {
          const label = vr === "PREPARACION" ? "PREPARACIÓN" : "RONDA " + vr;
          if(g.textContent.includes(label)) {
            g.scrollIntoView({ behavior: "smooth", block: "start" });
          }
        });
        // Update nav label
        const navLabel = document.querySelector(".grid-log-nav-label");
        if(navLabel) navLabel.textContent = "Ronda: " + (vr === "PREPARACION" ? "PREP" : vr);
      });
    });

    // Log edit
    document.querySelectorAll("[data-grid-log-edit]").forEach(btn => {
      btn.addEventListener("click", () => {
        const idx = parseInt(btn.dataset.gridLogEdit);
        const entry = gridState.movementLog[idx];
        if(!entry) return;
        // Enter edit mode: select entity and wait for canvas click
        gridState.editingLogIdx = idx;
        gridState.selectedEntity = entry.entityId;
        drawGrid();
        // Visual feedback
        const entries = document.querySelectorAll(".grid-log-entry");
        entries.forEach(e => e.style.background = "");
        const target = btn.closest(".grid-log-entry");
        if(target) target.style.background = "rgba(201,162,75,0.15)";
      });
    });

    // Log delete
    document.querySelectorAll("[data-grid-log-del]").forEach(btn => {
      btn.addEventListener("click", () => {
        const idx = parseInt(btn.dataset.gridLogDel);
        gridState.movementLog.splice(idx, 1);
        saveGridState();
        updateGridInfo(c);
      });
    });

    // Entity selection
    document.querySelectorAll("[data-grid-select]").forEach(el => {
      el.addEventListener("click", () => {
        gridState.selectedEntity = el.dataset.gridSelect;
        drawGrid();
        updateGridInfo(c);
      });
    });
  }

  function updateGridInfo(c) {
    const infoPanel = document.getElementById("gridInfoPanel");
    if(infoPanel) {
      infoPanel.innerHTML = renderGridInfo(c);
      document.querySelectorAll("[data-grid-select]").forEach(el => {
        el.addEventListener("click", () => {
          gridState.selectedEntity = el.dataset.gridSelect;
          drawGrid();
          updateGridInfo(c);
        });
      });
    }
    const logWrap = document.getElementById("gridMovementLogWrap");
    if(logWrap) {
      logWrap.innerHTML = renderMovementLog(c);
    }
    // Re-bind action/add/mov listeners destroyed by innerHTML re-render
    bindGridActionListeners(c);
  }

  function openGridModal(c) {
    if(!gridModal) {
      // Create modal if it doesn't exist
      gridModal = document.createElement("div");
      gridModal.id = "gridModal";
      gridModal.className = "grid-modal";
      gridModal.innerHTML = `
        <div class="grid-modal-overlay" data-grid-close></div>
        <div class="grid-modal-content">
          <div class="grid-modal-header">
            <h3>Mapa de Cuadrículas</h3>
            <button class="grid-modal-close" data-grid-close>✕</button>
          </div>
          <div class="grid-modal-body" id="gridModalBody"></div>
        </div>
      `;
      document.body.appendChild(gridModal);
      gridModal.querySelectorAll("[data-grid-close]").forEach(el => {
        el.addEventListener("click", () => { gridModal.style.display = "none"; });
      });
    }

    const body = document.getElementById("gridModalBody");
    body.innerHTML = renderGridPanel(c);
    gridModal.style.display = "flex";
    initGrid();
    loadGridState();
    syncEntitiesFromCombat(c);
    drawGrid();
    bindGridEvents(c);
  }

  function openGridInNewTab(c) {
    syncEntitiesFromCombat(c);
    saveGridState();
    const data = JSON.stringify({
      width: gridState.width,
      height: gridState.height,
      cellSize: gridState.cellSize,
      cells: gridState.cells,
      entities: gridState.entities,
      movementLog: gridState.movementLog || [],
      rondaActual: c ? c.rondaActual : "PREPARACION"
    });
    const gridHtml = `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>Mapa de Cuadriculas — NSH</title>
<style>
*{margin:0;padding:0;box-sizing:border-box}
body{background:#0a0e14;color:#e8ecf1;font-family:'IBM Plex Sans',system-ui,sans-serif;overflow-x:hidden}
.topbar{display:flex;align-items:center;gap:12px;padding:10px 16px;background:#0f1319;border-bottom:1px solid #1e2738;flex-wrap:wrap}
.topbar-label{font-size:13px;font-weight:600;color:#c9a24b;font-family:'IBM Plex Mono',monospace}
.sep{width:1px;height:20px;background:#1e2738}
.tbtn{background:#141a24;border:1px solid #1e2738;color:#8f9baa;padding:4px 10px;border-radius:4px;font-size:11px;cursor:pointer;transition:all .15s}
.tbtn:hover{border-color:#c9a24b;color:#e8ecf1}
.tbtn.active{background:#c9a24b;color:#0a0e16;border-color:#c9a24b;font-weight:600}
.wrap{display:flex;gap:12px;padding:12px;flex-wrap:wrap}
.left{flex:1;min-width:0;display:flex;flex-direction:column;gap:10px}
.right{width:280px;display:flex;flex-direction:column;gap:10px;max-height:calc(100vh - 60px);overflow-y:auto}
.canvas-wrap{border:1px solid #1e2738;border-radius:8px;overflow:auto;background:#0a0e14;max-height:65vh}
canvas{display:block;cursor:crosshair}
.info-box{background:#0f1319;border:1px solid #1e2738;border-radius:8px;padding:10px}
.info-title{font-size:10px;text-transform:uppercase;color:#556;color:#8f9baa;letter-spacing:.06em;margin-bottom:6px}
.ent-item{display:flex;align-items:center;gap:8px;padding:5px 8px;border-radius:5px;cursor:pointer;transition:background .1s}
.ent-item:hover{background:#141a24}
.ent-item.sel{background:rgba(201,162,75,.12);border:1px solid #c9a24b}
.ent-dot{width:10px;height:10px;border-radius:50%;flex-shrink:0}
.ent-name{font-size:12px;font-weight:500;flex:1}
.ent-mov{font-family:'IBM Plex Mono',monospace;font-size:10px;color:#4fb8a1;font-weight:600}
.ent-pos{font-family:'IBM Plex Mono',monospace;font-size:10px;color:#556}
.log-box{background:#0f1319;border:1px solid #1e2738;border-radius:8px;padding:10px}
.log-header{display:flex;justify-content:space-between;align-items:center;margin-bottom:6px}
.log-title{font-size:10px;text-transform:uppercase;color:#8f9baa;letter-spacing:.06em}
.log-clear{background:none;border:1px solid #1e2738;color:#8f9baa;padding:2px 8px;border-radius:4px;font-size:10px;cursor:pointer}
.log-clear:hover{border-color:#c9a24b;color:#e8ecf1}
.log-entries{max-height:180px;overflow-y:auto;display:flex;flex-direction:column;gap:2px}
.log-entries::-webkit-scrollbar{width:4px}
.log-entries::-webkit-scrollbar-thumb{background:#1e2738;border-radius:2px}
.log-entry{display:flex;align-items:center;gap:6px;font-size:10px;padding:3px 0;border-bottom:1px solid #141a24}
.log-time{color:#556;font-family:'IBM Plex Mono',monospace;min-width:55px}
.log-entity{font-weight:500;min-width:50px}
.log-route{color:#8f9baa;font-family:'IBM Plex Mono',monospace}
.log-cost{color:#c24545;font-family:'IBM Plex Mono',monospace;font-weight:600}
.log-empty{color:#556;font-size:11px;padding:8px 0}
.log-round-group{scroll-margin-top:10px}
@media(max-width:700px){.right{width:100%}}
</style></head><body>
<div class="topbar">
  <span class="topbar-label">Mapa de Cuadriculas</span><div class="sep"></div>
  <button class="tbtn active" data-t="select" title="Mover">↖</button>
  <button class="tbtn" data-t="wall" title="Pared">█</button>
  <button class="tbtn" data-t="obstacle" title="Obstaculo">▓</button>
  <button class="tbtn" data-t="water" title="Agua">~</button>
  <button class="tbtn" data-t="erase" title="Borrar">✕</button>
  <div class="sep"></div>
  <button class="tbtn" data-a="clearMap">Limpiar</button>
  <button class="tbtn" data-a="resetPos">Reset Pos</button>
  <button class="tbtn" data-a="resetMov">Reset Mov</button>
  <button class="tbtn" data-a="undoMove">↩ Retroceder</button>
  <button class="tbtn" data-a="clearLog">Limpiar Log</button>
  <div class="sep"></div>
  <button class="tbtn" data-a="prevRound" title="Ronda anterior">◀ Ronda</button>
  <span id="roundLabel" style="font-size:11px;color:#c9a24b;font-family:monospace;font-weight:600;min-width:40px;text-align:center">${c && c.rondaActual==="PREPARACION"?"PREP":"R"+(c?c.rondaActual:1)}</span>
  <button class="tbtn" data-a="nextRound" title="Ronda siguiente">Ronda ▶</button>
  <div class="sep"></div>
  <label style="font-size:11px;color:#8f9baa">F: <input type="number" id="inH" value="${gridState.height}" min="5" max="80" style="width:40px;background:#141a24;border:1px solid #1e2738;color:#e8ecf1;border-radius:3px;font-size:11px;padding:2px 4px;text-align:center"></label>
  <label style="font-size:11px;color:#8f9baa">C: <input type="number" id="inW" value="${gridState.width}" min="5" max="80" style="width:40px;background:#141a24;border:1px solid #1e2738;color:#e8ecf1;border-radius:3px;font-size:11px;padding:2px 4px;text-align:center"></label>
  <button class="tbtn" data-a="resize">Aplicar</button>
</div>
<div class="wrap">
  <div class="left">
    <div class="canvas-wrap"><canvas id="gc"></canvas></div>
  </div>
  <div class="right">
    <div class="info-box" id="infoBox"></div>
    <div class="log-box" id="logBox"></div>
  </div>
</div>
<script>
(function(){
var S=${data};
var tool="select",selId=null,hov=null,editingLogIdx=null;
var cv=document.getElementById("gc"),cx=cv.getContext("2d");
var cs=S.cellSize||32;

function esc(s){return String(s).replace(/[&<>"']/g,function(m){return{"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[m]})}

function bfs(sr,sc,er,ec){
  if(sr===er&&sc===ec)return 0;
  var vis=new Set(),q=[[sr,sc,0]],dirs=[[-1,0],[1,0],[0,-1],[0,1],[-1,-1],[-1,1],[1,-1],[1,1]];
  vis.add(sr+","+sc);
  while(q.length){
    var p=q.shift();
    for(var i=0;i<dirs.length;i++){
      var nr=p[0]+dirs[i][0],nc=p[1]+dirs[i][1],k=nr+","+nc;
      if(nr<0||nr>=S.height||nc<0||nc>=S.width||vis.has(k))continue;
      var cl=S.cells[nr]&&S.cells[nr][nc];
      if(!cl||!cl.passable)continue;
      if(nr===er&&nc===ec)return p[2]+1;
      vis.add(k);q.push([nr,nc,p[2]+1]);
    }
  }
  return-1;
}

function getEnt(r,c){for(var i=0;i<S.entities.length;i++){var e=S.entities[i];if(e.row===r&&e.col===c)return e}return null}

function draw(){
  cv.width=S.width*cs;cv.height=S.height*cs;
  cx.clearRect(0,0,cv.width,cv.height);
  for(var r=0;r<S.height;r++){
    for(var c=0;c<S.width;c++){
      var x=c*cs,y=r*cs,cl=S.cells[r]&&S.cells[r][c];
      if(!cl)continue;
      cx.fillStyle=cl.terrain==="wall"?"#0a0a0a":cl.terrain==="obstacle"?"#8b2500":cl.terrain==="water"?"#1a5276":(r+c)%2===0?"#1a2230":"#1e2738";
      cx.fillRect(x,y,cs,cs);
      cx.strokeStyle="#2a3441";cx.lineWidth=0.5;cx.strokeRect(x,y,cs,cs);
    }
  }
  if(hov){cx.strokeStyle="#c9a24b";cx.lineWidth=2;cx.strokeRect(hov.col*cs+1,hov.row*cs+1,cs-2,cs-2)}
  if(selId){
    var se=null;for(var i=0;i<S.entities.length;i++){if(S.entities[i].id===selId){se=S.entities[i];break}}
    if(se&&se.movesLeft>0){
      var vis=new Set(),q=[[se.row,se.col,0]],dirs=[[-1,0],[1,0],[0,-1],[0,1],[-1,-1],[-1,1],[1,-1],[1,1]];
      vis.add(se.row+","+se.col);
      while(q.length){var p=q.shift();for(var i=0;i<dirs.length;i++){var nr=p[0]+dirs[i][0],nc=p[1]+dirs[i][1],k=nr+","+nc;if(nr<0||nr>=S.height||nc<0||nc>=S.width||vis.has(k))continue;var cl=S.cells[nr]&&S.cells[nr][nc];if(!cl||!cl.passable)continue;var co=p[2]+1;if(co>se.movesLeft)continue;vis.add(k);var occ=getEnt(nr,nc);if(!occ){cx.fillStyle="rgba(79,184,161,"+(0.15+(1-co/se.movesLeft)*0.15)+")";cx.fillRect(nc*cs+1,nr*cs+1,cs-2,cs-2);cx.fillStyle="rgba(79,184,161,0.6)";cx.font=Math.floor(cs*0.28)+"px monospace";cx.textAlign="center";cx.textBaseline="middle";cx.fillText(co,nc*cs+cs/2,nr*cs+cs/2)}q.push([nr,nc,co])}}
    }
    if(hov){
      var sx=se.col*cs+cs/2,sy=se.row*cs+cs/2,hx=hov.col*cs+cs/2,hy=hov.row*cs+cs/2;
      cx.beginPath();cx.setLineDash([4,4]);cx.strokeStyle="#c9a24b88";cx.lineWidth=1.5;cx.moveTo(sx,sy);cx.lineTo(hx,hy);cx.stroke();cx.setLineDash([]);
      var d=bfs(se.row,se.col,hov.row,hov.col),ds=d>=0?d:"∞";
      cx.fillStyle="#c9a24b";cx.font="bold 11px monospace";cx.textAlign="center";
      cx.fillText(ds+"cam / MOV: "+(S.rondaActual==="PREPARACION"?"∞":se.movesLeft+"/"+se.velocidad),(sx+hx)/2,(sy+hy)/2-6);
    }
  }
  S.entities.forEach(function(e){
    var x=e.col*cs+cs/2,y=e.row*cs+cs/2,ra=cs*0.35;
    cx.beginPath();cx.arc(x+1,y+1,ra,0,Math.PI*2);cx.fillStyle="rgba(0,0,0,0.3)";cx.fill();
    cx.beginPath();cx.arc(x,y,ra,0,Math.PI*2);cx.fillStyle=e.color||"#8f9baa";cx.fill();
    cx.strokeStyle=e.id===selId?"#c9a24b":"#0c1016";cx.lineWidth=e.id===selId?3:2;cx.stroke();
    cx.fillStyle="#0c1016";cx.font="bold "+Math.floor(cs*0.35)+"px monospace";cx.textAlign="center";cx.textBaseline="middle";
    cx.fillText(e.nombre.charAt(0).toUpperCase(),x,y);
    cx.fillStyle="#e8ecf1";cx.font=Math.floor(cs*0.25)+"px sans-serif";cx.textBaseline="top";
    var nw=cx.measureText(e.nombre).width;
    cx.fillStyle="rgba(12,16,22,0.8)";cx.fillRect(x-nw/2-2,y+ra+2,nw+4,cs*0.25+2);
    cx.fillStyle=e.id===selId?"#c9a24b":"#e8ecf1";cx.fillText(e.nombre,x,y+ra+3);
  });
}

function updInfo(){
  var isPrep=S.rondaActual==="PREPARACION";
  var h="<div class='info-title'>Entidades</div>";
  S.entities.forEach(function(e){
    var s=e.id===selId?" sel":"";
    h+="<div class='ent-item"+s+"' data-sid='"+e.id+"'><span class='ent-dot' style='background:"+e.color+"'></span><span class='ent-name'>"+esc(e.nombre)+"</span><span class='ent-mov'><input type='number' class='grid-mov-input' data-emov='"+e.id+"' value='"+(e.velocidad||10)+"' min='1' max='99' style='width:35px;background:#141a24;border:1px solid #1e2738;color:#4fb8a1;border-radius:3px;font-size:10px;padding:1px 3px;text-align:center'></span><span class='ent-mov-left'>"+(isPrep?"∞":(e.movesLeft||0))+"</span><span class='ent-pos'>["+e.row+","+e.col+"]</span></div>"
  });
  h+="<div style='display:flex;gap:6px;margin-top:8px'><button class='tbtn' id='addAlly' style='border-color:#4fa3b8;color:#4fa3b8'>+ Aliado</button><button class='tbtn' id='addEnemy' style='border-color:#c24545;color:#c24545'>+ Enemigo</button></div>";
  document.getElementById("infoBox").innerHTML=h;
  document.querySelectorAll("[data-sid]").forEach(function(el){el.addEventListener("click",function(){selId=el.dataset.sid;draw();updInfo()})});
  document.querySelectorAll("[data-emov]").forEach(function(inp){inp.addEventListener("change",function(){
    var id=inp.dataset.emov;var val=parseInt(inp.value)||10;
    for(var i=0;i<S.entities.length;i++){if(S.entities[i].id===id){S.entities[i].velocidad=val;S.entities[i].movesLeft=Math.min(S.entities[i].movesLeft||0,val);break}}
    draw();updInfo();
  })});
  var addA=document.getElementById("addAlly");if(addA)addA.addEventListener("click",function(){
    var name=prompt("Nombre del aliado:");if(!name)return;
    var mid=Math.floor(S.height/2),cnt=S.entities.filter(function(e){return e.type==="ally"}).length;
    var nc=3+cnt;for(var d=0;d<10;d++){var found=false;for(var i=0;i<S.entities.length;i++){if(S.entities[i].row===mid&&S.entities[i].col===nc+d){found=true;break}}if(!found){nc=nc+d;break}}
    S.entities.push({id:"ally_"+Date.now(),nombre:name,type:"ally",row:mid,col:nc,color:"#4fa3b8",velocidad:10,movesLeft:10});
    draw();updInfo();
  });
  var addE=document.getElementById("addEnemy");if(addE)addE.addEventListener("click",function(){
    var name=prompt("Nombre del enemigo:");if(!name)return;
    var mid=Math.floor(S.height/2),cnt=S.entities.filter(function(e){return e.type==="enemy"}).length;
    var nc=8+cnt;for(var d=0;d<10;d++){var found=false;for(var i=0;i<S.entities.length;i++){if(S.entities[i].row===mid&&S.entities[i].col===nc+d){found=true;break}}if(!found){nc=nc+d;break}}
    S.entities.push({id:"enemy_"+Date.now(),nombre:name,type:"enemy",row:mid,col:nc,color:"#c24545",velocidad:10,movesLeft:10});
    draw();updInfo();
  });
}

function updLog(){
  var log=S.movementLog||[];
  if(!log.length){document.getElementById("logBox").innerHTML="<div class='log-title'>Registro de Movimientos</div><div class='log-empty'>Sin movimientos</div>";return}
  var groups={};
  for(var i=0;i<log.length;i++){var r=log[i].ronda||"?" ;if(!groups[r])groups[r]=[];groups[r].push(log[i])}
  var rondas=Object.keys(groups);
  var vr=S.viewingRound||"PREPARACION";
  var h="<div class='log-header'><span class='log-title'>Registro ("+log.length+")</span></div>";
  h+="<div style='display:flex;align-items:center;gap:6px;margin:6px 0;border-top:1px solid #212a35;padding-top:6px'>";
  h+="<button class='tbtn' data-ln='prev' style='font-size:10px'>◀</button>";
  h+="<span id='logNavLabel' style='font-size:10px;color:#8f9baa;font-family:monospace;flex:1;text-align:center'>"+(vr==="PREPARACION"?"PREP":vr)+"</span>";
  h+="<button class='tbtn' data-ln='next' style='font-size:10px'>▶</button>";
  h+="<button class='tbtn' data-ln='sync' style='font-size:10px;color:#4fb8a1;border-color:#4fb8a1'>◉</button>";
  h+="</div><div class='log-entries'>";
  for(var ri=0;ri<rondas.length;ri++){
    var r=rondas[ri];
    h+="<div class='log-round-group' data-lgr='"+r+"'><span style='font-size:9px;color:#c9a24b;padding:3px 0;font-weight:600'>--- "+(r==="PREPARACION"?"PREPARACIÓN":"RONDA "+r)+" ---</span></div>";
    var entries=groups[r];
    for(var j=0;j<entries.length;j++){
      var e=entries[j];var gi=log.indexOf(e);
      var ent=null;for(var k=0;k<S.entities.length;k++){if(S.entities[k].id===e.entityId){ent=S.entities[k];break}}
      h+="<div class='log-entry'><span class='log-entity' style="+(ent?"'color:"+ent.color+"'":"")+">"+esc(e.entity)+"</span><span class='log-route'>["+e.fromRow+","+e.fromCol+"] → ["+e.toRow+","+e.toCol+"]</span><span class='log-cost'>"+(e.cost>0?"-"+e.cost:"0")+"</span><button class='tbtn' data-gi='"+gi+"' style='font-size:8px;padding:1px 4px'>✎</button><button class='tbtn' data-gd='"+gi+"' style='font-size:8px;padding:1px 4px'>✕</button></div>";
    }
  }
  h+="</div>";
  document.getElementById("logBox").innerHTML=h;
  document.querySelectorAll("[data-gi]").forEach(function(b){b.addEventListener("click",function(){
    var idx=parseInt(b.dataset.gi);var entry=log[idx];if(!entry)return;
    editingLogIdx=idx;selId=entry.entityId;
    draw();
    document.querySelectorAll(".log-entry").forEach(function(e){e.style.background=""});
    var el=b.closest(".log-entry");if(el)el.style.background="rgba(201,162,75,0.15)";
  })});
  document.querySelectorAll("[data-gd]").forEach(function(b){b.addEventListener("click",function(){
    var idx=parseInt(b.dataset.gd);log.splice(idx,1);updLog();
  })});
  document.querySelectorAll("[data-ln]").forEach(function(b){b.addEventListener("click",function(){
    var dir=b.dataset.ln;
    var rk=[];for(var i=0;i<log.length;i++){var r=log[i].ronda||"?";if(rk.indexOf(r)===-1)rk.push(r)}
    if(!rk.length)return;
    if(dir==="sync"){S.viewingRound=S.rondaActual||"PREPARACION"}
    else{
      var vi=rk.indexOf(S.viewingRound||"PREPARACION");if(vi===-1)vi=0;
      vi=dir==="prev"?Math.max(0,vi-1):Math.min(rk.length-1,vi+1);
      S.viewingRound=rk[vi];
    }
    var vr=S.viewingRound;
    document.querySelectorAll("[data-lgr]").forEach(function(g){
      var lbl=vr==="PREPARACION"?"PREPARACIÓN":"RONDA "+vr;
      if(g.getAttribute("data-lgr")===vr||g.textContent.indexOf(lbl)!==-1)g.scrollIntoView({behavior:"smooth",block:"start"});
    });
    var nl=document.getElementById("logNavLabel");if(nl)nl.textContent=vr==="PREPARACION"?"PREP":vr;
  })});
}

function toCell(e){
  var r=cv.getBoundingClientRect(),sx=cv.width/r.width,sy=cv.height/r.height;
  var c=Math.floor((e.clientX-r.left)*sx/cs),row=Math.floor((e.clientY-r.top)*sy/cs);
  if(row<0||row>=S.height||c<0||c>=S.width)return null;
  return{row:row,col:c};
}

cv.addEventListener("mousemove",function(e){var c=toCell(e);hov=c;draw()});
cv.addEventListener("mouseleave",function(){hov=null;draw()});
cv.addEventListener("mousedown",function(e){
  var cell=toCell(e);if(!cell)return;
  var ent=getEnt(cell.row,cell.col);
  if(tool==="select"){
    if(editingLogIdx!==null&&!ent){
      var se=null;for(var i=0;i<S.entities.length;i++){if(S.entities[i].id===selId){se=S.entities[i];break}}
      if(se){
        var cl=S.cells[cell.row]&&S.cells[cell.row][cell.col];
        if(cl&&cl.passable){
          var entry=S.movementLog[editingLogIdx];
          if(entry){
            se.row=cell.row;se.col=cell.col;
            entry.toRow=cell.row;entry.toCol=cell.col;
            entry.cost=Math.abs(entry.fromRow-cell.row)+Math.abs(entry.fromCol-cell.col);
            editingLogIdx=null;
            draw();updInfo();updLog();
            return;
          }
        }
      }
      editingLogIdx=null;
      draw();return;
    }
    editingLogIdx=null;
    if(ent){selId=ent.id}
    else if(selId){
      var se=null;for(var i=0;i<S.entities.length;i++){if(S.entities[i].id===selId){se=S.entities[i];break}}
      var isPrep=S.rondaActual==="PREPARACION";
      if(se&&(isPrep||se.movesLeft>0)){
        var d=bfs(se.row,se.col,cell.row,cell.col);
        if(d>0&&(isPrep||d<=se.movesLeft)){
          var cl=S.cells[cell.row]&&S.cells[cell.row][cell.col];
          if(cl&&cl.passable&&!getEnt(cell.row,cell.col)){
            var fr=se.row,fc=se.col;
            se.row=cell.row;se.col=cell.col;
            if(!isPrep)se.movesLeft=Math.max(0,se.movesLeft-d);
            if(!S.movementLog)S.movementLog=[];
            S.movementLog.unshift({entity:se.nombre,entityId:se.id,fromRow:fr,fromCol:fc,toRow:cell.row,toCol:cell.col,cost:isPrep?0:d,ronda:S.rondaActual||"?",ts:Date.now()});
            if(S.movementLog.length>50)S.movementLog.length=50;
          }
        }
      }
    }
  } else if(tool==="wall"){S.cells[cell.row][cell.col]={terrain:"wall",passable:false}}
  else if(tool==="obstacle"){S.cells[cell.row][cell.col]={terrain:"obstacle",passable:false}}
  else if(tool==="water"){S.cells[cell.row][cell.col]={terrain:"water",passable:true}}
  else if(tool==="erase"){S.cells[cell.row][cell.col]={terrain:"ground",passable:true}}
  draw();updInfo();updLog();
});

document.querySelectorAll("[data-t]").forEach(function(b){b.addEventListener("click",function(){
  tool=b.dataset.t;document.querySelectorAll("[data-t]").forEach(function(x){x.classList.remove("active")});b.classList.add("active");
})});

document.querySelectorAll("[data-a]").forEach(function(b){b.addEventListener("click",function(){
  var a=b.dataset.a;
  if(a==="clearMap"){for(var r=0;r<S.height;r++)for(var c=0;c<S.width;c++)S.cells[r][c]={terrain:"ground",passable:true}}
  else   if(a==="resetPos"){
    S.entities.forEach(function(e){
      var mid=Math.floor(S.height/2);
      if(e.type==="player"){e.row=mid;e.col=2}
      else if(e.type==="ally"){var ai=S.entities.filter(function(x){return x.type==="ally"}).indexOf(e);e.row=mid;e.col=3+ai}
      else if(e.type==="enemy"){var ei=S.entities.filter(function(x){return x.type==="enemy"}).indexOf(e);e.row=mid;e.col=8+ei}
    });
  }
  else if(a==="resetMov"){S.entities.forEach(function(e){e.movesLeft=e.velocidad||10})}
  else if(a==="clearLog"){S.movementLog=[]}
  else if(a==="prevRound"){
    if(S.rondaActual!=="PREPARACION"){
      S.rondaActual=S.rondaActual===1?"PREPARACION":parseInt(S.rondaActual)-1;
      S.entities.forEach(function(e){e.movesLeft=e.velocidad||10});
      localStorage.setItem("nshrpg-grid-round-sync",JSON.stringify({rondaActual:S.rondaActual,ts:Date.now()}));
      var rl=document.getElementById("roundLabel");if(rl)rl.textContent=S.rondaActual==="PREPARACION"?"PREP":"R"+S.rondaActual;
    }
  }
  else if(a==="nextRound"){
    S.rondaActual=S.rondaActual==="PREPARACION"?1:parseInt(S.rondaActual)+1;
    S.entities.forEach(function(e){e.movesLeft=e.velocidad||10});
    localStorage.setItem("nshrpg-grid-round-sync",JSON.stringify({rondaActual:S.rondaActual,ts:Date.now()}));
    var rl=document.getElementById("roundLabel");if(rl)rl.textContent=S.rondaActual==="PREPARACION"?"PREP":"R"+S.rondaActual;
  }
  else if(a==="undoMove"){
    if(S.movementLog&&S.movementLog.length>0){
      var entry=S.movementLog.shift();
      var ent=null;for(var i=0;i<S.entities.length;i++){if(S.entities[i].id===entry.entityId){ent=S.entities[i];break}}
      if(ent){ent.row=entry.fromRow;ent.col=entry.fromCol;ent.movesLeft=Math.min((ent.velocidad||10),ent.movesLeft+entry.cost)}
    }
  }
  else if(a==="resize"){
    S.height=Math.max(5,Math.min(80,parseInt(document.getElementById("inH").value)||15));
    S.width=Math.max(5,Math.min(80,parseInt(document.getElementById("inW").value)||20));
    for(var r=0;r<S.height;r++){S.cells[r]=S.cells[r]||[];for(var c=0;c<S.width;c++)S.cells[r][c]=S.cells[r][c]||{terrain:"ground",passable:true}}
  }
  draw();updInfo();updLog();
})});

draw();updInfo();updLog();
})();
    </script></body></html>`;
    const blob = new Blob([gridHtml], { type: "text/html" });
    const url = URL.createObjectURL(blob);
    const win = window.open(url, "_blank");
    if(!win) { alert("Bloqueado por el navegador. Permite popups para esta página."); }
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  function resetMovesLeft() {
    gridState.entities.forEach(e => { e.movesLeft = e.velocidad || 10; });
    saveGridState();
    drawGrid();
  }

  function embedGrid(containerId, c) {
    const container = document.getElementById(containerId);
    if(!container) return;
    syncEntitiesFromCombat(c);
    loadGridState();
    syncEntitiesFromCombat(c);
    container.innerHTML = renderGridPanel(c);
    initGrid();
    loadGridState();
    syncEntitiesFromCombat(c);
    drawGrid();
    bindGridEvents(c);
  }

  // Expose to global scope
  window.openGridModal = openGridModal;
  window.NSHGrid = { initGrid, loadGridState, drawGrid, openGridModal, openGridInNewTab, resetMovesLeft, embedGrid };
})();
