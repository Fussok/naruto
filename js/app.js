(function(){
  "use strict";

  const STORAGE_KEY = "nshrpg-personajes-v3_4"; 
  const STAT_KEYS = ["NIN","TAI","GEN","INT","FUE","AGI","SM","ESTAMINA","ARMA","ACCIONES"];
  const STAT_LABELS = {
    NIN:"Ninjutsu", TAI:"Taijutsu", GEN:"Genjutsu", INT:"Inteligencia",
    FUE:"Fuerza", AGI:"Agilidad", SM:"Sellos Manuales", ESTAMINA:"Estamina",
    ARMA:"Arma", ACCIONES:"Acciones por Defecto"
  };
  
  const STAT_MIN = 0.5, STAT_MAX = 5, STAT_STEP = 0.5;
  const RANKS = ["D","C","B","A","S"];
  const RANK_VIT = { D:1000, C:1250, B:1500, A:1650, S:1750 };

  let state = { characters: [], currentId: null };
  let editingTechId = null; 
  let editingLogId = null;
  let pendingDotList = [];
  let lastExecutor = null;
  let traitsTargetKey = "player";
  let currentTab = "stats";

  const TRAIT_KEYS = [
    "fuerte0CH","fuerteGenjutsu","debilidadPotencial","healer","sensor",
    "dependeArma","sin0CH","kuchiyose","contenidoLimitado","dojutsu"
  ];
  const TRAIT_LABELS = {
    fuerte0CH: "Fuerte con 0CH",
    fuerteGenjutsu: "Fuerte con Genjutsu",
    debilidadPotencial: "Debilidad Potencial",
    healer: "Healer",
    sensor: "Sensor",
    dependeArma: "Depende de Arma",
    sin0CH: "Sin 0 de CH",
    kuchiyose: "Kuchiyose",
    contenidoLimitado: "Contenido Limitado",
    dojutsu: "Dojutsu"
  };

  function load(){
    try{
      const raw = localStorage.getItem(STORAGE_KEY);
      if(raw){ state = JSON.parse(raw); }
    }catch(e){ console.warn("No se pudo cargar guardado", e); }
    if(!state.characters) state.characters = [];
    
    state.characters.forEach(c => {
      STAT_KEYS.forEach(k => {
        if(typeof c.stats[k] !== "number") {
          if (k === "ARMA") c.stats[k] = 0;
          else if (k === "ACCIONES") c.stats[k] = 3;
          else c.stats[k] = STAT_MIN;
        }
        if (k !== "ARMA" && k !== "ACCIONES") {
          c.stats[k] = clampStat(c.stats[k]);
        }
      });

      // Asegurar que exista la lista de combatientes adicionales
      if(!c.combatientesExtra) {
        c.combatientesExtra = {
          "enemy-1": { nombre: "Enemigo 1", vitMax: 1500, vitActual: 1500, chMax: 650, chActual: 650, resistencia: 0, percepcion: 3, reflejos: 3, accionesActuales: 3, activo: true, tipo: "enemigo" },
          "enemy-2": { nombre: "Enemigo 2", vitMax: 1500, vitActual: 1500, chMax: 650, chActual: 650, resistencia: 0, percepcion: 3, reflejos: 3, accionesActuales: 3, activo: false, tipo: "enemigo" },
          "enemy-3": { nombre: "Enemigo 3", vitMax: 1500, vitActual: 1500, chMax: 650, chActual: 650, resistencia: 0, percepcion: 3, reflejos: 3, accionesActuales: 3, activo: false, tipo: "enemigo" },
          "ally-1": { nombre: "Aliado 1", vitMax: 1500, vitActual: 1500, chMax: 650, chActual: 650, resistencia: 0, percepcion: 3, reflejos: 3, accionesActuales: 3, activo: false, tipo: "aliado" },
          "ally-2": { nombre: "Aliado 2", vitMax: 1500, vitActual: 1500, chMax: 650, chActual: 650, resistencia: 0, percepcion: 3, reflejos: 3, accionesActuales: 3, activo: false, tipo: "aliado" }
        };
      }

      // Compatibilidad con versiones anteriores
      if(c.enemigo) {
        if (c.combatientesExtra["enemy-1"] && c.enemigo.nombre !== "Enemigo Estándar") {
          c.combatientesExtra["enemy-1"].nombre = c.enemigo.nombre;
          c.combatientesExtra["enemy-1"].vitMax = c.enemigo.vitMax;
          c.combatientesExtra["enemy-1"].vitActual = c.enemigo.vitActual;
          c.combatientesExtra["enemy-1"].chMax = c.enemigo.chMax;
          c.combatientesExtra["enemy-1"].chActual = c.enemigo.chActual;
          c.combatientesExtra["enemy-1"].resistencia = c.enemigo.resistencia;
          c.combatientesExtra["enemy-1"].accionesActuales = c.enemigo.accionesActuales || 3;
        }
        delete c.enemigo;
      }

      if(c.rondaActual === undefined) {
        c.rondaActual = "PREPARACION";
      }
      if(!c.vitActual) {
        const d = computeDerived(c);
        c.vitActual = d.vit;
      }
      if(!c.velActual) {
        const d = computeDerived(c);
        c.velActual = d.velocidad;
      }
      if(c.resistenciaManual === undefined) {
        const d = computeDerived(c);
        c.resistenciaManual = d.resistenciaBase;
      }
      if(c.accionesActuales === undefined) {
        c.accionesActuales = c.stats.ACCIONES || 3;
      }
      if(c.accionesCustomDefault === undefined) {
        c.accionesCustomDefault = "acciones 0 de ch 2/2";
      }
      if(c.acciones0CHMax === undefined) c.acciones0CHMax = 2;
      if(c.acciones0CHActual === undefined) c.acciones0CHActual = c.acciones0CHMax;
      if(!c.activeDoTs) c.activeDoTs = [];
      if(!c.extremidades) {
        c.extremidades = {
          "brazo-izq": { estado: "ok", turnos: 0 },
          "brazo-der": { estado: "ok", turnos: 0 },
          "pierna-izq": { estado: "ok", turnos: 0 },
          "pierna-der": { estado: "ok", turnos: 0 }
        };
      }
      if(!c.equipoAcciones) {
        c.equipoAcciones = { "1": { max: 3, actual: 3 }, "2": { max: 3, actual: 3 } };
      }
      if(c.equipoAccionesManual === undefined) c.equipoAccionesManual = false;
      if(c.velocidadManual === undefined) c.velocidadManual = 10;
      if(c.defensaPasiva === undefined) c.defensaPasiva = 0;
      if(!c.traits) c.traits = { fuerte0CH: false, fuerteGenjutsu: false, debilidadPotencial: false, healer: false, sensor: false, dependeArma: false, sin0CH: false, kuchiyose: false, contenidoLimitado: false, contenidoLimitadoPts: 0, dojutsu: false };
      if(c.traits.contenidoLimitadoPts === undefined) c.traits.contenidoLimitadoPts = 0;
      if(!c.enemigosCaidos) c.enemigosCaidos = [];

      Object.keys(c.combatientesExtra).forEach(key => {
        const cb = c.combatientesExtra[key];
        if(cb.acciones0CHMax === undefined) cb.acciones0CHMax = 2;
        if(cb.acciones0CHActual === undefined) cb.acciones0CHActual = cb.acciones0CHMax;
        if(!cb.activeDoTs) cb.activeDoTs = [];
        if(cb.velocidadManual === undefined) cb.velocidadManual = 10;
        if(cb.defensaPasiva === undefined) cb.defensaPasiva = 0;
        if(cb.percepcion === undefined) cb.percepcion = 3;
        if(cb.reflejos === undefined) cb.reflejos = 3;
        if(cb.vitMax !== undefined && cb.vitMax <= 1000) { cb.vitMax = 1500; cb.vitActual = 1500; }
        if(cb.chMax !== undefined && cb.chMax <= 500) { cb.chMax = 650; cb.chActual = 650; }
        if(!cb.traits) cb.traits = { fuerte0CH: false, fuerteGenjutsu: false, debilidadPotencial: false, healer: false, sensor: false, dependeArma: false, sin0CH: false, kuchiyose: false, contenidoLimitado: false, contenidoLimitadoPts: 0, dojutsu: false };
        if(cb.traits.contenidoLimitadoPts === undefined) cb.traits.contenidoLimitadoPts = 0;
        if(!cb.extremidades) {
          cb.extremidades = {
            "brazo-izq": { estado: "ok", turnos: 0 },
            "brazo-der": { estado: "ok", turnos: 0 },
            "pierna-izq": { estado: "ok", turnos: 0 },
            "pierna-der": { estado: "ok", turnos: 0 }
          };
        }
      });

      recalcEquipoAcciones(c);
    });
    if(state.characters.length && !state.currentId){
      state.currentId = state.characters[0].id;
    }
  }

  function save(){
    try{
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    }catch(e){ console.warn("No se pudo guardar", e); }
  }

  function renderPendingDoTs(){
    const container = document.getElementById("mLogDotList");
    if(!container) return;
    container.innerHTML = pendingDotList.map((dot, i) => `
      <div class="dot-item">
        <span class="dot-type">${escapeHtml(dot.tipo)}</span>
        <span class="dot-info">${dot.dmg}/tick × ${dot.dur} acc</span>
        <button class="dot-remove" data-idx="${i}">✕</button>
      </div>
    `).join("");
    container.querySelectorAll(".dot-remove").forEach(btn => {
      btn.addEventListener("click", () => {
        pendingDotList.splice(parseInt(btn.dataset.idx), 1);
        renderPendingDoTs();
      });
    });
  }

  function syncCalcDefaults(c) {
    if(!c) return;
    const d = computeDerived(c);
    const statMap = { calcNIN: "NIN", calcTAI: "TAI", calcGEN: "GEN", calcINT: "INT", calcFUE: "FUE", calcAGI: "AGI", calcSM: "SM", calcEST: "ESTAMINA", calcARMA: "ARMA" };
    Object.entries(statMap).forEach(([id, key]) => {
      const el = document.getElementById(id);
      if(el) el.value = c.stats[key] !== undefined ? c.stats[key] : (key === "ARMA" ? 0 : 0.5);
    });
    const defPasiva = document.getElementById("calcInDefPasiva");
    if(defPasiva) defPasiva.value = c.defensaPasiva || 0;
    const resInput = document.getElementById("calcInRes");
    if(resInput) resInput.value = c.resistenciaManual !== undefined ? c.resistenciaManual : d.resistenciaBase;
  }

  function uid(){ return Math.random().toString(36).slice(2,10); }

  function countActiveTeamMembers(c, teamNum) {
    let count = 0;
    if (teamNum === 1) count++; // Player is always in team 1
    Object.keys(c.combatientesExtra).forEach(key => {
      const cb = c.combatientesExtra[key];
      if (cb.activo) {
        if (teamNum === 1 && cb.tipo === "aliado") count++;
        if (teamNum === 2 && cb.tipo === "enemigo") count++;
      }
    });
    return count;
  }

  function recalcEquipoAcciones(c) {
    if (!c.equipoAcciones) {
      c.equipoAcciones = { "1": { max: 3, actual: 3 }, "2": { max: 3, actual: 3 } };
    }
    if (c.equipoAccionesManual) return;
    [1, 2].forEach(eq => {
      const n = countActiveTeamMembers(c, eq);
      const newMax = n <= 1 ? 3 : 5;
      if (c.equipoAcciones[eq].max !== newMax) {
        c.equipoAcciones[eq].max = newMax;
        c.equipoAcciones[eq].actual = newMax;
      }
    });
  }

  function getExtremidad(m, extKey, c) {
    if(m.isPlayer) {
      return c.extremidades[extKey];
    }
    const cb = c.combatientesExtra[m.key];
    return cb.extremidades[extKey];
  }

  function renderExtremidad(m, extKey, icon, label, c) {
    const ext = getExtremidad(m, extKey, c);
    const estado = ext.estado;
    let statusLabel = "OK";
    if(estado === "inhabilitada") statusLabel = "INH";
    else if(estado === "amputada") statusLabel = "AMP";
    
    const turnsHtml = estado === "inhabilitada" && ext.turnos > 0
      ? `<input class="ext-turns-input" type="number" min="0" max="99" data-action="setExtTurns" data-key="${m.key}" data-type="${m.type}" data-ext="${extKey}" value="${ext.turnos}">`
      : "";

    return `
      <div class="extremity ${estado}" data-action="cycleExt" data-key="${m.key}" data-type="${m.type}" data-ext="${extKey}">
        <span class="ext-icon">${icon}</span>
        <span class="ext-label">${label}</span>
        <span class="ext-status">${statusLabel}</span>
        ${turnsHtml}
      </div>
    `;
  }

  const RANK_MULTIPLIER = { D: 1.0, C: 1.2, B: 1.5, A: 1.8, S: 2.2 };

  function calcWinProbability(c) {
    const d = computeDerived(c);
    let team1Power = 0, team2Power = 0;
    let team1Members = 0, team2Members = 0;

    function calcMemberPower(m, rank) {
      const rm = RANK_MULTIPLIER[rank || "D"] || 1.0;
      let p = 0;
      // Chakra
      p += (m.chActual || 0) * 0.25;
      // Vitalidad base
      p += (m.vitActual || 0) * 0.1;
      // Velocidad
      p += (m.velocidadManual || 10) * 2;
      // Resistencia
      p += (m.resistencia || m.resistenciaManual || 0) * 3;
      // Defensa pasiva
      p += (m.defensaPasiva || 0) * 1.5;
      // Reflejos y Percepcion (bonus lineal)
      p += (m.reflejos || 0) * 5;
      p += (m.percepcion || 0) * 5;
      // 0CH actions
      p += (m.acciones0CHActual || 0) * 8;
      // Acciones compartidas del equipo
      p += (m.accionesActuales || 0) * 5;
      // Penalización por DoTs activos
      if(m.activeDoTs) p -= m.activeDoTs.length * 25;
      // Penalización por extremidades dañadas
      if(m.extremidades) {
        Object.values(m.extremidades).forEach(ext => {
          if(ext.estado === "inhabilitada") p -= 40;
          else if(ext.estado === "amputada") p -= 90;
        });
      }
      // Multiplicador de rango
      p *= rm;
      return p;
    }

    function calcTraitsBonus(traits, team) {
      let bonus = 0;
      if(!traits) return bonus;
      if(traits.healer) bonus += 30;
      if(traits.sensor) bonus += 20;
      if(traits.kuchiyose) bonus += 15;
      if(traits.dojutsu) bonus += 15;
      if(traits.fuerte0CH) bonus += 10;
      if(traits.fuerteGenjutsu) bonus += 10;
      if(traits.dependeArma) bonus -= 5;
      if(traits.sin0CH) bonus -= 10;
      if(traits.debilidadPotencial) bonus -= 15;
      if(traits.contenidoLimitado) bonus -= (traits.contenidoLimitadoPts || 0) * 2;
      return bonus;
    }

    // Player (Equipo 1)
    team1Power += calcMemberPower({ vitActual: c.vitActual || d.vit, chActual: c.chakraActual || d.chakraMax, velocidadManual: c.velocidadManual || 10, resistenciaManual: c.resistenciaManual || 0, defensaPasiva: c.defensaPasiva || 0, reflejos: c.reflejos || d.reflejos, percepcion: c.percepcion || d.percepcion, activeDoTs: c.activeDoTs || [], extremidades: c.extremidades, acciones0CHActual: c.acciones0CHActual || 0, accionesActuales: c.accionesActuales || 3 }, c.rango);
    team1Power += calcTraitsBonus(c.traits, 1);
    team1Power += (c.equipoAcciones["1"] ? c.equipoAcciones["1"].actual * 10 : 0);
    team1Members++;

    // Aliados (Equipo 1)
    Object.keys(c.combatientesExtra).forEach(key => {
      const cb = c.combatientesExtra[key];
      if(cb.activo && cb.tipo === "aliado") {
        team1Power += calcMemberPower(cb, "D");
        team1Power += calcTraitsBonus(cb.traits, 1);
        team1Members++;
      }
    });

    // Enemigos (Equipo 2)
    Object.keys(c.combatientesExtra).forEach(key => {
      const cb = c.combatientesExtra[key];
      if(cb.activo && cb.tipo === "enemigo") {
        team2Power += calcMemberPower(cb, "D");
        team2Power += calcTraitsBonus(cb.traits, 2);
        team2Members++;
      }
    });
    team2Power += (c.equipoAcciones["2"] ? c.equipoAcciones["2"].actual * 10 : 0);
    team2Members = Math.max(team2Members, 1);

    // Ventaja numérica
    if(team1Members > team2Members) team1Power *= (1 + (team1Members - team2Members) * 0.1);
    else if(team2Members > team1Members) team2Power *= (1 + (team2Members - team1Members) * 0.1);

    const total = team1Power + team2Power;
    if(total === 0) return { team1: 50, team2: 50 };
    return {
      team1: Math.max(1, Math.min(99, Math.round((team1Power / total) * 100))),
      team2: Math.max(1, Math.min(99, Math.round((team2Power / total) * 100)))
    };
  }

  function clampStat(v){
    if(isNaN(v)) return STAT_MIN;
    let n = Math.round(v / STAT_STEP) * STAT_STEP;
    n = Math.min(STAT_MAX, Math.max(STAT_MIN, n));
    return Math.round(n * 100) / 100;
  }

  function newCharacter(name){
    const stats = {};
    STAT_KEYS.forEach(k => {
      if (k === "ARMA") stats[k] = 0;
      else if (k === "ACCIONES") stats[k] = 3;
      else stats[k] = STAT_MIN;
    });
    const tempChar = {
      id: uid(),
      nombre: name || "Nuevo Shinobi",
      rango: "D",
      stats,
      tecnicas: [],
      chakraActual: null,
      chakraTouched: false,
      accionesActuales: 3,
      accionesCustomDefault: "acciones 0 de ch 2/2",
      log: [],
      rondaActual: "PREPARACION",
      acciones0CHMax: 2,
      acciones0CHActual: 2,
      equipoAcciones: { "1": { max: 3, actual: 3 }, "2": { max: 3, actual: 3 } },
      equipoAccionesManual: false,
      activeDoTs: [],
      velocidadManual: 10,
      defensaPasiva: 0,
      traits: { fuerte0CH: false, fuerteGenjutsu: false, debilidadPotencial: false, healer: false, sensor: false, dependeArma: false, sin0CH: false, kuchiyose: false, contenidoLimitado: false, contenidoLimitadoPts: 0, dojutsu: false },
      extremidades: {
        "brazo-izq": { estado: "ok", turnos: 0 },
        "brazo-der": { estado: "ok", turnos: 0 },
        "pierna-izq": { estado: "ok", turnos: 0 },
        "pierna-der": { estado: "ok", turnos: 0 }
      },
      combatientesExtra: {
        "enemy-1": { nombre: "Enemigo 1", vitMax: 1500, vitActual: 1500, chMax: 650, chActual: 650, resistencia: 0, velocidadManual: 10, defensaPasiva: 0, percepcion: 3, reflejos: 3, accionesActuales: 3, acciones0CHMax: 2, acciones0CHActual: 2, activo: true, tipo: "enemigo", activeDoTs: [], traits: { fuerte0CH: false, fuerteGenjutsu: false, debilidadPotencial: false, healer: false, sensor: false, dependeArma: false, sin0CH: false, kuchiyose: false, contenidoLimitado: false, contenidoLimitadoPts: 0, dojutsu: false }, extremidades: { "brazo-izq": { estado: "ok", turnos: 0 }, "brazo-der": { estado: "ok", turnos: 0 }, "pierna-izq": { estado: "ok", turnos: 0 }, "pierna-der": { estado: "ok", turnos: 0 } } },
        "enemy-2": { nombre: "Enemigo 2", vitMax: 1500, vitActual: 1500, chMax: 650, chActual: 650, resistencia: 0, velocidadManual: 10, defensaPasiva: 0, percepcion: 3, reflejos: 3, accionesActuales: 3, acciones0CHMax: 2, acciones0CHActual: 2, activo: false, tipo: "enemigo", activeDoTs: [], traits: { fuerte0CH: false, fuerteGenjutsu: false, debilidadPotencial: false, healer: false, sensor: false, dependeArma: false, sin0CH: false, kuchiyose: false, contenidoLimitado: false, contenidoLimitadoPts: 0, dojutsu: false }, extremidades: { "brazo-izq": { estado: "ok", turnos: 0 }, "brazo-der": { estado: "ok", turnos: 0 }, "pierna-izq": { estado: "ok", turnos: 0 }, "pierna-der": { estado: "ok", turnos: 0 } } },
        "enemy-3": { nombre: "Enemigo 3", vitMax: 1500, vitActual: 1500, chMax: 650, chActual: 650, resistencia: 0, velocidadManual: 10, defensaPasiva: 0, percepcion: 3, reflejos: 3, accionesActuales: 3, acciones0CHMax: 2, acciones0CHActual: 2, activo: false, tipo: "enemigo", activeDoTs: [], traits: { fuerte0CH: false, fuerteGenjutsu: false, debilidadPotencial: false, healer: false, sensor: false, dependeArma: false, sin0CH: false, kuchiyose: false, contenidoLimitado: false, contenidoLimitadoPts: 0, dojutsu: false }, extremidades: { "brazo-izq": { estado: "ok", turnos: 0 }, "brazo-der": { estado: "ok", turnos: 0 }, "pierna-izq": { estado: "ok", turnos: 0 }, "pierna-der": { estado: "ok", turnos: 0 } } },
        "ally-1": { nombre: "Aliado 1", vitMax: 1500, vitActual: 1500, chMax: 650, chActual: 650, resistencia: 0, velocidadManual: 10, defensaPasiva: 0, percepcion: 3, reflejos: 3, accionesActuales: 3, acciones0CHMax: 2, acciones0CHActual: 2, activo: false, tipo: "aliado", activeDoTs: [], traits: { fuerte0CH: false, fuerteGenjutsu: false, debilidadPotencial: false, healer: false, sensor: false, dependeArma: false, sin0CH: false, kuchiyose: false, contenidoLimitado: false, contenidoLimitadoPts: 0, dojutsu: false }, extremidades: { "brazo-izq": { estado: "ok", turnos: 0 }, "brazo-der": { estado: "ok", turnos: 0 }, "pierna-izq": { estado: "ok", turnos: 0 }, "pierna-der": { estado: "ok", turnos: 0 } } },
        "ally-2": { nombre: "Aliado 2", vitMax: 1500, vitActual: 1500, chMax: 650, chActual: 650, resistencia: 0, velocidadManual: 10, defensaPasiva: 0, percepcion: 3, reflejos: 3, accionesActuales: 3, acciones0CHMax: 2, acciones0CHActual: 2, activo: false, tipo: "aliado", activeDoTs: [], traits: { fuerte0CH: false, fuerteGenjutsu: false, debilidadPotencial: false, healer: false, sensor: false, dependeArma: false, sin0CH: false, kuchiyose: false, contenidoLimitado: false, contenidoLimitadoPts: 0, dojutsu: false }, extremidades: { "brazo-izq": { estado: "ok", turnos: 0 }, "brazo-der": { estado: "ok", turnos: 0 }, "pierna-izq": { estado: "ok", turnos: 0 }, "pierna-der": { estado: "ok", turnos: 0 } } }
      }
    };
    const d = computeDerived(tempChar);
    tempChar.vitActual = d.vit;
    tempChar.velActual = d.velocidad;
    tempChar.resistenciaManual = d.resistenciaBase;
    return tempChar;
  }

  function getCurrent(){
    return state.characters.find(c => c.id === state.currentId) || null;
  }

  function computeDerived(c){
    const s = c.stats;
    const vit = RANK_VIT[c.rango] + (s.FUE * 150);
    const chakraMax = (s.ESTAMINA * 100) + (s.SM * 50);
    const velocidad = 5 + (s.AGI * 1);

    let resistenciaBase = 0;
    if(s.FUE >= 5) resistenciaBase = 25;
    else if(s.FUE >= 4) resistenciaBase = 20;
    else if(s.FUE >= 3) resistenciaBase = 15;

    let reflejos = 1;
    if(s.AGI >= 5) reflejos = 3;
    else if(s.AGI >= 3) reflejos = 2;

    let percepcion = 1;
    if(s.INT >= 5) percepcion = 3;
    else if(s.INT >= 3) percepcion = 2;

    return { vit, chakraMax, velocidad, resistenciaBase, reflejos, percepcion };
  }

  function evalFormula(formula, context){
    if(!formula || !formula.trim()) return 0;
    const names = Object.keys(context);
    
    let cleanedExpr = formula.toUpperCase();
    cleanedExpr = cleanedExpr.replace(/,(\d+)/g, ".$1");

    const sortedNames = [...names].sort((a,b) => b.length - a.length);

    let probe = cleanedExpr;
    sortedNames.forEach(n => {
      probe = probe.split(n).join("1");
    });

    if(!/^[0-9.+\-*/(). \s]*$/.test(probe)){
      throw new Error("Fórmula inválida: usá solo estadísticas (" + names.join(", ") + "), números, decimales y signos básicos (+ - * / () )");
    }

    try {
      const fn = new Function(...names, `"use strict"; return (${cleanedExpr});`);
      const val = fn(...names.map(n => context[n]));
      if(typeof val !== "number" || !isFinite(val)) throw new Error("La fórmula no devolvió un número válido");
      return val;
    } catch (e) {
      throw new Error("Fórmula mal construida. Revisa los paréntesis u operadores.");
    }
  }

  function formulaContext(c){
    const d = computeDerived(c);
    const res = c.resistenciaManual !== undefined ? c.resistenciaManual : d.resistenciaBase;
    return {
      NIN: c.stats.NIN * 100, TAI: c.stats.TAI * 100, GEN: c.stats.GEN * 100,
      INT: c.stats.INT * 100, FUE: c.stats.FUE * 100, AGI: c.stats.AGI * 100,
      SM: c.stats.SM * 100, ESTAMINA: c.stats.ESTAMINA * 100, ARMA: c.stats.ARMA,
      VIT: d.vit, CH: d.chakraMax, VEL: d.velocidad, RES: res,
      REF: c.reflejos || d.reflejos, PER: c.percepcion || d.percepcion
    };
  }

  function renderSidebar(){
    const list = document.getElementById("charList");
    list.innerHTML = "";
    state.characters.forEach(c => {
      const item = document.createElement("div");
      item.className = "char-item" + (c.id === state.currentId ? " active" : "");
      item.innerHTML = `
        <span class="name">${escapeHtml(c.nombre)}</span>
        <span class="rank-chip" style="background:var(--rank-${c.rango.toLowerCase()});color:#0c1016">${c.rango}</span>
        <button class="del-btn" title="Eliminar">✕</button>
      `;
      item.addEventListener("click", (e) => {
        if(e.target.classList.contains("del-btn")) return;
        state.currentId = c.id;
        editingTechId = null; 
        editingLogId = null;
        save(); render();
      });
      item.querySelector(".del-btn").addEventListener("click", (e) => {
        e.stopPropagation();
        if(confirm(`¿Eliminar a "${c.nombre}"? Esta acción no se puede deshacer.`)){
          state.characters = state.characters.filter(x => x.id !== c.id);
          if(state.currentId === c.id){
            state.currentId = state.characters.length ? state.characters[0].id : null;
          }
          save(); render();
        }
      });
      list.appendChild(item);
    });
  }

  function escapeHtml(str){
    return String(str).replace(/[&<>"']/g, m => ({
      "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"
    }[m]));
  }

  function formatAlcance(val) {
    if(!val) return "";
    return val.trim();
  }

  function renderTeamPanel(c, teamNum, d) {
    const eq = c.equipoAcciones[teamNum];
    const eqAccPct = eq.max > 0 ? (eq.actual / eq.max) : 0;
    const isPlayerTeam = teamNum === 1;

    let members = [];
    if (isPlayerTeam) {
      members.push({ key: "player", nombre: c.nombre, vitActual: c.vitActual || d.vit, vitMax: d.vit, chActual: c.chakraActual || d.chakraMax, chMax: d.chakraMax, resistencia: c.resistenciaManual || 0, velocidadManual: c.velocidadManual || 10, defensaPasiva: c.defensaPasiva || 0, reflejos: c.reflejos || d.reflejos, percepcion: c.percepcion || d.percepcion, isPlayer: true, type: "player" });
      Object.keys(c.combatientesExtra).forEach(k => {
        const cb = c.combatientesExtra[k];
        if (cb.activo && cb.tipo === "aliado") {
          members.push({ key: k, nombre: cb.nombre, vitActual: cb.vitActual, vitMax: cb.vitMax || 1500, chActual: cb.chActual, chMax: cb.chMax || 650, resistencia: cb.resistencia || 0, velocidadManual: cb.velocidadManual || 10, defensaPasiva: cb.defensaPasiva || 0, reflejos: cb.reflejos || 3, percepcion: cb.percepcion || 3, isPlayer: false, type: "aliado" });
        }
      });
    } else {
      Object.keys(c.combatientesExtra).forEach(k => {
        const cb = c.combatientesExtra[k];
        if (cb.activo && cb.tipo === "enemigo") {
          members.push({ key: k, nombre: cb.nombre, vitActual: cb.vitActual, vitMax: cb.vitMax || 1500, chActual: cb.chActual, chMax: cb.chMax || 650, resistencia: cb.resistencia || 0, velocidadManual: cb.velocidadManual || 10, defensaPasiva: cb.defensaPasiva || 0, reflejos: cb.reflejos || 3, percepcion: cb.percepcion || 3, isPlayer: false, type: "enemigo" });
        }
      });
    }

    let total0CH = 0;
    let total0CHMax = 0;
    members.forEach(m => {
      if (m.isPlayer) {
        total0CH += c.acciones0CHActual || 0;
        total0CHMax += c.acciones0CHMax || 2;
      } else {
        const cb = c.combatientesExtra[m.key];
        total0CH += cb.acciones0CHActual || 0;
        total0CHMax += cb.acciones0CHMax || 2;
      }
    });
    const zeroCHPct = total0CHMax > 0 ? (total0CH / total0CHMax) : 0;

    const memberCards = members.map(m => {
      const vitPctM = m.vitMax > 0 ? (m.vitActual / m.vitMax) : 0;
      const chPctM = m.chMax > 0 ? (m.chActual / m.chMax) : 0;
      let char0CHActual, char0CHMax;
      let memberTraits = {};
      if (m.isPlayer) {
        char0CHActual = c.acciones0CHActual || 0;
        char0CHMax = c.acciones0CHMax || 2;
        memberTraits = c.traits || {};
      } else {
        const cb = c.combatientesExtra[m.key];
        char0CHActual = cb.acciones0CHActual || 0;
        char0CHMax = cb.acciones0CHMax || 2;
        memberTraits = cb.traits || {};
      }
      const cardClass = m.isPlayer ? "is-player" : (m.type === "enemigo" ? "is-enemy" : "");
      const roleTag = m.isPlayer ? " (Tú)" : (m.type === "aliado" ? " (Aliado)" : " (Enemigo)");
      const removeBtn = !m.isPlayer ? `<button class="member-remove-btn" data-key="${m.key}" title="Desactivar">✕</button>` : "";

      // REF y PER del miembro
      let memberRef = m.reflejos || 1;
      let memberPer = m.percepcion || 1;

      // Badges de traits activos
      const traitBadges = TRAIT_KEYS.filter(k => memberTraits[k]).map(k => {
        const colors = { fuerte0CH:"#e09333", fuerteGenjutsu:"#d0b0ff", debilidadPotencial:"#c24545", healer:"#4fb8a1", sensor:"#4fa3b8", dependeArma:"#ff9b8a", sin0CH:"#c24545", kuchiyose:"#c9a24b", contenidoLimitado:"#8f9baa", dojutsu:"#9b59b6" };
        let label = TRAIT_LABELS[k];
        if(k === "contenidoLimitado" && memberTraits.contenidoLimitadoPts > 0) label += ` (${memberTraits.contenidoLimitadoPts}pts)`;
        return `<span class="trait-badge" style="background:${colors[k]}22; color:${colors[k]}; border:1px solid ${colors[k]}44;">${label}</span>`;
      }).join("");

      return `
        <div class="member-card ${cardClass}" data-key="${m.key}" data-type="${m.type}">
          <div class="member-card-header">
            <input class="member-name-input" data-key="${m.key}" value="${escapeHtml(m.nombre)}" placeholder="Nombre">
            <span style="font-size:9px; color:var(--text-faint); white-space:nowrap;">${roleTag}</span>
            ${removeBtn}
          </div>
          <div class="member-ref-per-row">
            <div class="ref-per-input-group">
              <span class="ref-per-label">REF</span>
              <input class="member-stat-input ref-per-input" type="number" data-field="reflejos" data-key="${m.key}" data-type="${m.type}" value="${memberRef}" min="0" max="6">
            </div>
            <div class="ref-per-input-group">
              <span class="ref-per-label">PER</span>
              <input class="member-stat-input ref-per-input" type="number" data-field="percepcion" data-key="${m.key}" data-type="${m.type}" value="${memberPer}" min="0" max="6">
            </div>
          </div>
          ${traitBadges ? `<div class="trait-badges-row">${traitBadges}</div>` : ""}
          <div class="member-gauges">
            <div class="member-gauge-item">
              <div class="gauge-wrap">
                <svg width="56" height="56" viewBox="0 0 56 56">
                  <circle class="gauge-track" cx="28" cy="28" r="23"></circle>
                  <circle class="gauge-fill vit-color" cx="28" cy="28" r="23"
                    stroke-dasharray="${2 * Math.PI * 23}"
                    stroke-dashoffset="${2 * Math.PI * 23 * (1 - vitPctM)}"></circle>
                </svg>
                <div class="gauge-spiral">
                  <div class="num">${Math.round(m.vitActual)}</div>
                  <div class="lbl">VIT</div>
                </div>
              </div>
              <div class="member-gauge-row">
                <input class="member-gauge-input" type="number" data-field="vit" data-key="${m.key}" data-type="${m.type}" value="${Math.round(m.vitActual)}">
                ${!m.isPlayer ? `<input class="member-gauge-input member-gauge-max" type="number" data-field="vitMax" data-key="${m.key}" data-type="${m.type}" value="${Math.round(m.vitMax)}" title="VIT Max">` : `<span class="member-gauge-max-label">/${Math.round(m.vitMax)}</span>`}
              </div>
            </div>
            <div class="member-gauge-item">
              <div class="gauge-wrap">
                <svg width="56" height="56" viewBox="0 0 56 56">
                  <circle class="gauge-track" cx="28" cy="28" r="23"></circle>
                  <circle class="gauge-fill" cx="28" cy="28" r="23"
                    stroke-dasharray="${2 * Math.PI * 23}"
                    stroke-dashoffset="${2 * Math.PI * 23 * (1 - chPctM)}"></circle>
                </svg>
                <div class="gauge-spiral">
                  <div class="num">${Math.round(m.chActual)}</div>
                  <div class="lbl">CH</div>
                </div>
              </div>
              <div class="member-gauge-row">
                <input class="member-gauge-input" type="number" data-field="ch" data-key="${m.key}" data-type="${m.type}" value="${Math.round(m.chActual)}">
                ${!m.isPlayer ? `<input class="member-gauge-input member-gauge-max" type="number" data-field="chMax" data-key="${m.key}" data-type="${m.type}" value="${Math.round(m.chMax)}" title="CH Max">` : `<span class="member-gauge-max-label">/${Math.round(m.chMax)}</span>`}
              </div>
            </div>
          </div>
          ${char0CHMax > 0 ? `
          <div class="member-0ch-row">
            <span class="member-0ch-label">0CH:</span>
            <div class="member-0ch-adjust">
              <button data-action="dec0ch" data-key="${m.key}" data-type="${m.type}">-</button>
            </div>
            <span class="member-0ch-value">${char0CHActual}/${char0CHMax}</span>
            <div class="member-0ch-adjust">
              <button data-action="inc0ch" data-key="${m.key}" data-type="${m.type}">+</button>
            </div>
            <input class="member-0ch-max-editor" type="number" min="0" max="10" data-action="set0chMax" data-key="${m.key}" data-type="${m.type}" value="${char0CHMax}" title="Max 0CH por ronda">
          </div>
          ` : ""}
          <div class="member-stats-row">
            <div class="member-stat-item">
              <span class="member-stat-label">VEL</span>
              <input class="member-stat-input" type="number" data-field="velocidadManual" data-key="${m.key}" data-type="${m.type}" value="${m.velocidadManual}" min="0">
            </div>
            <div class="member-stat-item">
              <span class="member-stat-label">RES%</span>
              <input class="member-stat-input" type="number" data-field="resistencia" data-key="${m.key}" data-type="${m.type}" value="${m.resistencia}" min="0" max="100">
            </div>
            <div class="member-stat-item">
              <span class="member-stat-label">DEF</span>
              <input class="member-stat-input" type="number" data-field="defensaPasiva" data-key="${m.key}" data-type="${m.type}" value="${m.defensaPasiva}" min="0">
            </div>
          </div>
          <div class="extremities-panel">
            ${renderExtremidad(m, "brazo-izq", "💪", "B.Izq", c)}
            ${renderExtremidad(m, "brazo-der", "💪", "B.Der", c)}
            ${renderExtremidad(m, "pierna-izq", "🦵", "P.Izq", c)}
            ${renderExtremidad(m, "pierna-der", "🦵", "P.Der", c)}
          </div>
          ${(() => {
            const currentRound = c.rondaActual === "PREPARACION" ? 0 : parseInt(c.rondaActual);
            const memberName = m.nombre;
            const cdSkills = [];
            if(c.log) {
              c.log.forEach(item => {
                if(item.usuario === memberName && item.cdRondas > 0 && item.cdRondaFin > currentRound) {
                  const roundsLeft = item.cdRondaFin - currentRound;
                  cdSkills.push({ name: item.habilidad, rounds: roundsLeft });
                }
              });
            }
            let activeDoTs = [];
            if(m.isPlayer) {
              activeDoTs = c.activeDoTs || [];
            } else {
              const cb = c.combatientesExtra[m.key];
              if(cb) activeDoTs = cb.activeDoTs || [];
            }
            if(cdSkills.length === 0 && activeDoTs.length === 0) return "";
            let html = '<div class="member-mini-log">';
            if(cdSkills.length > 0) {
              html += '<div class="mini-log-section"><span class="mini-log-title">CD:</span> ' +
                cdSkills.map(s => `<span class="mini-log-tag cd-tag">${escapeHtml(s.name)} ${s.rounds}r</span>`).join("") +
                '</div>';
            }
            if(activeDoTs.length > 0) {
              html += '<div class="mini-log-section"><span class="mini-log-title">DoT:</span> ' +
                activeDoTs.map(d => `<span class="mini-log-tag dot-tag">${escapeHtml(d.tipo)} ${d.dmg}/t×${d.dur}</span>`).join("") +
                '</div>';
            }
            html += '</div>';
            return html;
          })()}
        </div>
      `;
    }).join("");

    const addBtn = isPlayerTeam && members.length < 5
      ? `<button class="team-add-member-btn" data-team="${teamNum}" data-type="aliado">+ Agregar Aliado</button>`
      : (!isPlayerTeam && members.length < 5
        ? `<button class="team-add-member-btn" data-team="${teamNum}" data-type="enemigo">+ Agregar Enemigo</button>`
        : "");

    return `
      <div class="team-panel ${isPlayerTeam ? 'eq1' : 'eq2'}" data-team="${teamNum}">
        <div class="team-header">
          <h3>Equipo ${teamNum}</h3>
          <div class="team-shared-gauges">
            <div class="shared-acc-group">
              <div class="gauge-wrap" style="width:52px;height:52px;">
                <svg width="52" height="52" viewBox="0 0 52 52">
                  <circle class="gauge-track" cx="26" cy="26" r="21"></circle>
                  <circle class="gauge-fill action-color" cx="26" cy="26" r="21"
                    stroke-dasharray="${2 * Math.PI * 21}"
                    stroke-dashoffset="${2 * Math.PI * 21 * (1 - eqAccPct)}"></circle>
                </svg>
                <div class="gauge-spiral">
                  <div class="num" style="font-size:12px;">${eq.actual}/${eq.max}</div>
                  <div class="lbl" style="font-size:7px;">ACC</div>
                </div>
              </div>
              <input class="acc-pool-editor" type="number" min="0" max="20" data-team="${teamNum}" data-field="accMax" value="${eq.max}">
            </div>
            <div class="shared-0ch-group">
              <div class="gauge-wrap" style="width:52px;height:52px;">
                <svg width="52" height="52" viewBox="0 0 52 52">
                  <circle class="gauge-track" cx="26" cy="26" r="21"></circle>
                  <circle class="gauge-fill" cx="26" cy="26" r="21" style="stroke:var(--gold);"
                    stroke-dasharray="${2 * Math.PI * 21}"
                    stroke-dashoffset="${2 * Math.PI * 21 * (1 - zeroCHPct)}"></circle>
                </svg>
                <div class="gauge-spiral">
                  <div class="num" style="font-size:12px;">${total0CH}/${total0CHMax}</div>
                  <div class="lbl" style="font-size:7px;">0CH</div>
                </div>
              </div>
            </div>
            <button class="action-adjust-btn" data-action="decAcc" data-team="${teamNum}" title="Gastar ACC">-</button>
            <button class="action-adjust-btn" data-action="incAcc" data-team="${teamNum}" title="Restaurar ACC">+</button>
          </div>
        </div>
        <div class="team-members-grid">
          ${memberCards || `<div class="no-members-msg">Sin miembros activos</div>`}
          ${addBtn}
        </div>
      </div>
    `;
  }

  function renderMain(){
    const main = document.getElementById("main");
    const c = getCurrent();

    if(!c){
      main.innerHTML = `
        <div class="empty-state">
          <h2>No hay personajes todavía</h2>
          <p>Creá tu primer shinobi para empezar a calcular sus atributos derivados y técnicas.</p>
        </div>
      `;
      return;
    }

    const d = computeDerived(c);
    if(!c.chakraTouched){
      c.chakraActual = d.chakraMax;
    } else {
      c.chakraActual = Math.max(0, Math.min(c.chakraActual, d.chakraMax));
    }

    const maxAcciones = c.stats.ACCIONES || 3;
    if(c.accionesActuales === undefined) {
      c.accionesActuales = maxAcciones;
    }

    const resActual = c.resistenciaManual !== undefined ? c.resistenciaManual : d.resistenciaBase;

    const tabs = [
      { id:"stats", label:"Stats" },
      { id:"combate", label:"Combate" },
      { id:"mapa", label:"Mapa" },
      { id:"tecnicas", label:"Técnicas" },
      { id:"calc", label:"Calculadora" }
    ];

    main.innerHTML = `
      <nav class="tab-nav">
        ${tabs.map(t => `<button class="tab-btn ${currentTab===t.id?"active":""}" data-tab="${t.id}">${t.label}</button>`).join("")}
      </nav>

      ${/* ===== TAB: STATS ===== */""}
      <div class="tab-content ${currentTab!=="stats"?"hidden":""}" data-tabcontent="stats">
        <div class="char-header">
          <input class="char-name-input" id="nameInput" value="${escapeHtml(c.nombre)}" placeholder="Nombre del shinobi">
          <div class="rank-select" id="rankSelect">
            ${RANKS.map(r => `<button class="rank-btn ${r===c.rango?"active":""}" data-rank="${r}">${r}</button>`).join("")}
          </div>
        </div>

        <section class="block">
          <div class="block-title">Estadísticas</div>
          <div class="stat-grid" id="statGrid">
            ${STAT_KEYS.map(k => {
              if(k === "ARMA") {
                return `<div class="stat-cell"><label>${k}</label><input type="number" id="stat-manual-arma" data-stat="ARMA" value="${c.stats[k]}"><span class="full-name">${STAT_LABELS[k]}</span></div>`;
              }
              if(k === "ACCIONES") {
                return `<div class="stat-cell"><label>${k}</label><input type="number" id="stat-manual-acciones" min="1" step="1" data-stat="ACCIONES" value="${c.stats[k]}"><span class="full-name">${STAT_LABELS[k]}</span></div>`;
              }
              return `<div class="stat-cell"><label>${k}</label><input type="number" step="${STAT_STEP}" min="${STAT_MIN}" max="${STAT_MAX}" data-stat="${k}" value="${c.stats[k]}"><span class="full-name">${STAT_LABELS[k]}</span></div>`;
            }).join("")}
          </div>
        </section>

        <section class="block">
          <div class="block-title">Atributos derivados</div>
          <div class="derived-grid">
            <div class="derived-card vit">
              <div class="d-label">Vitalidad</div>
              <div class="d-value">
                <input type="number" id="vitActualInput" value="${c.vitActual || d.vit}" class="derived-input">
                <span class="unit">/ ${d.vit}</span>
              </div>
              <div class="d-note">Rango ${c.rango} + FUE×150</div>
            </div>
            <div class="derived-card chakra">
              <div class="d-label">Chakra</div>
              <div class="d-value">${d.chakraMax}<span class="unit">CH</span></div>
              <div class="d-note">EST×100 + SM×50</div>
            </div>
            <div class="derived-card">
              <div class="d-label">Velocidad</div>
              <div class="d-value">
                <input type="number" id="velActualInput" value="${c.velActual || d.velocidad}" class="derived-input" style="width:55px;">
                <span class="unit">/ ${d.velocidad}</span>
              </div>
              <div class="d-note">Base 5 + AGI</div>
            </div>
            <div class="derived-card">
              <div class="d-label">Resistencia</div>
              <div class="d-value">
                <input type="number" id="resistenciaManualInput" value="${resActual}" min="0" max="100" class="derived-input" style="width:55px;">
                <span class="unit">%</span>
              </div>
              <div class="d-note">Base: ${d.resistenciaBase}%</div>
            </div>
            <div class="derived-card">
              <div class="d-label">Reflejos</div>
              <div class="d-value">${c.reflejos || d.reflejos}<span class="unit">REF</span></div>
              <div class="d-note">Base: ${d.reflejos}</div>
            </div>
            <div class="derived-card">
              <div class="d-label">Percepción</div>
              <div class="d-value">${c.percepcion || d.percepcion}<span class="unit">PER</span></div>
              <div class="d-note">Base: ${d.percepcion}</div>
            </div>
            <div class="derived-card">
              <div class="d-label">Defensa</div>
              <div class="d-value">
                <input type="number" id="defensaPasivaInput" value="${c.defensaPasiva || 0}" min="0" class="derived-input" style="width:55px;">
                <span class="unit">DEF</span>
              </div>
              <div class="d-note">Resta fija del daño</div>
            </div>
          </div>
        </section>

      </div>

      ${/* ===== TAB: COMBATE (incluye Rondas + Traits) ===== */""}
      <div class="tab-content ${currentTab!=="combate"?"hidden":""}" data-tabcontent="combate">
        <div class="combate-split">
          <div>
            <section class="block">
              <div class="block-title">Control de Rondas</div>
              <div class="round-display">
                <div>
                  <span style="font-size:10px;text-transform:uppercase;color:var(--text-faint);display:block;">Ronda Activa</span>
                  <span class="round-tag" id="currentRoundTag">${c.rondaActual === "PREPARACION" ? "PREPARACIÓN" : "RONDA " + c.rondaActual}</span>
                </div>
                <div style="display:flex;gap:4px;">
                  <button class="btn round-btn-sm" id="prevRoundBtn">◀ Anterior</button>
                  <button class="btn primary round-btn-sm" id="nextRoundBtn">Siguiente ▶</button>
                  <button class="btn round-btn-sm" id="exportTxtBtn" title="Exportar log" style="font-size:10px;">TXT</button>
                  <button class="btn round-btn-sm" id="exportJsonBtn" title="Exportar combate JSON" style="font-size:10px;">JSON</button>
                  <button class="btn round-btn-sm" id="importJsonBtn" title="Importar combate JSON" style="font-size:10px;">IMP</button>
                  <input type="file" id="importCombatJsonInput" style="display:none;" accept=".json">
                  <button class="btn round-btn-sm danger" id="clearLogBtn" style="padding:3px 6px;">✕</button>
                </div>
              </div>

              <div class="manual-log-panel">
                <div class="manual-log-grid">
                  <div>
                    <label>Ejecutor</label>
                    <select id="mLogUser">
                      <option value="${escapeHtml(c.nombre)}">${escapeHtml(c.nombre)} (Tú)</option>
                      ${Object.keys(c.combatientesExtra).map(key => {
                        const cb = c.combatientesExtra[key];
                        if(cb.activo) return `<option value="${escapeHtml(cb.nombre)}">${escapeHtml(cb.nombre)} (${cb.tipo==='enemigo'?'Enemigo':'Aliado'})</option>`;
                        return "";
                      }).join("")}
                    </select>
                  </div>
                  <div>
                    <label>Objetivos y Daño</label>
                    <div class="target-dmg-list" id="mLogTargets">
                      ${Object.keys(c.combatientesExtra).map(key => {
                        const cb = c.combatientesExtra[key];
                        if(cb.activo) return `<div class="target-row"><input type="checkbox" value="${escapeHtml(cb.nombre)}" data-type="${cb.tipo}"><span class="target-name">${escapeHtml(cb.nombre)}</span><input type="number" class="target-dmg-input" placeholder="0" min="0"></div>`;
                        return "";
                      }).join("")}
                      <div class="target-row"><input type="checkbox" value="${escapeHtml(c.nombre)}" data-type="aliado"><span class="target-name">${escapeHtml(c.nombre)} (Tú)</span><input type="number" class="target-dmg-input" placeholder="0" min="0"></div>
                    </div>
                  </div>
                </div>
                <div class="manual-log-grid-row-3">
                  <div><label>Habilidad</label><input type="text" id="mLogSkill" placeholder="Nombre"></div>
                  <div><label>Coste CH</label><input type="number" id="mLogCost" placeholder="0"></div>
                  <div><label>CD</label><input type="number" id="mLogCDRondas" placeholder="0" min="0" value="0"></div>
                </div>
                <div class="manual-log-grid-row-3">
                  <div><label>Consume ACC</label><select id="mLogConsumeAcc"><option value="si" selected>Sí</option><option value="no">No</option></select></div>
                  <div><label>Cuenta</label><select id="mLogNoCuenta"><option value="normal" selected>Normal</option><option value="no">No</option></select></div>
                  <div><label>Curación</label><input type="number" id="mLogHeal" placeholder="0" value="0"></div>
                </div>
                <div class="dot-form-section">
                  <label>DoT</label>
                  <div class="dot-list" id="mLogDotList"></div>
                  <div class="dot-add-row">
                    <input type="text" id="mLogDotType" placeholder="Tipo" style="flex:2;">
                    <input type="number" id="mLogDotDmg" placeholder="Daño" min="0" style="flex:1;">
                    <input type="number" id="mLogDotDur" placeholder="Acc" min="1" style="flex:1;">
                    <button type="button" class="btn primary" id="addDotBtn" style="font-size:10px;padding:3px 6px;">+</button>
                  </div>
                </div>
                <div><label>Nota</label><input type="text" id="mLogComment" placeholder="Comentario"></div>
                <button class="btn primary" id="addManualLogBtn" style="width:100%;font-size:11px;padding:5px 8px;">Registrar Acción</button>
              </div>

              <div class="log" id="combatLog"></div>
            </section>
          </div>
          <div>
            <section class="block">
              <div class="block-title">Combate por Equipos</div>
              <div class="chakra-panel" style="grid-template-columns:1fr;">
                ${(() => {
                  const vp = calcWinProbability(c);
                  return `<div class="victory-bar-wrap">
                    <div class="victory-bar-label">Probabilidad de Victoria</div>
                    <div class="victory-bar">
                      <div class="v1" style="width:${vp.team1}%">Eq1: ${vp.team1}%</div>
                      <div class="v2" style="width:${vp.team2}%">Eq2: ${vp.team2}%</div>
                    </div>
                  </div>`;
                })()}
                <div style="display:flex; flex-direction:column; gap:12px;">
                  ${renderTeamPanel(c, 1, d)}
                  ${renderTeamPanel(c, 2, d)}
                </div>
              </div>
            </section>
          </div>
        </div>

        <section class="block">
          <div class="block-title">Traits</div>
          <div class="traits-target-select">
            <label>Aplicar a:</label>
            <select id="traitsTargetSelect">
              <option value="player" ${traitsTargetKey==="player"?"selected":""}>${escapeHtml(c.nombre)}</option>
              ${Object.keys(c.combatientesExtra).map(key => {
                const cb = c.combatientesExtra[key];
                if(!cb.activo) return "";
                return `<option value="${key}" ${traitsTargetKey===key?"selected":""}>${escapeHtml(cb.nombre)}</option>`;
              }).join("")}
            </select>
          </div>
          ${(() => {
            let targetTraits = c.traits || {};
            if(traitsTargetKey !== "player" && c.combatientesExtra[traitsTargetKey]) {
              targetTraits = c.combatientesExtra[traitsTargetKey].traits || {};
            }
            return `<div class="traits-grid" id="traitsGrid">
              ${TRAIT_KEYS.map(k => {
                const checked = targetTraits[k] ? "checked" : "";
                const isPts = k === "contenidoLimitado";
                return `<label class="trait-check"><input type="checkbox" data-trait="${k}" ${checked}><span class="trait-label">${TRAIT_LABELS[k]}</span>${isPts ? `<input type="number" class="trait-pts-input" data-trait-pts="contenidoLimitadoPts" value="${targetTraits.contenidoLimitadoPts || 0}" min="0" ${targetTraits.contenidoLimitado ? "" : "disabled"}>` : ""}</label>`;
              }).join("")}
            </div>`;
          })()}
        </section>
      </div>

      ${/* ===== TAB: MAPA ===== */""}
      <div class="tab-content ${currentTab!=="mapa"?"hidden":""}" data-tabcontent="mapa">
        <div id="gridMapContainer"></div>
      </div>

      ${/* ===== TAB: TÉCNICAS ===== */""}
      <div class="tab-content ${currentTab!=="tecnicas"?"hidden":""}" data-tabcontent="tecnicas">
        <section class="block">
          <div class="block-title" id="formBlockTitle">Crear Técnica</div>
          <div style="display:flex;gap:4px;margin-bottom:8px;flex-wrap:wrap;">
            <button class="btn" id="openTechTabBtn" style="flex:1;font-size:10px;padding:4px 8px;background:var(--panel);border:1px solid var(--line);color:var(--text-dim);border-radius:4px;">Pestaña</button>
            <button class="btn" id="copyTechBtn" title="Copiar" style="font-size:12px;padding:4px 8px;background:var(--panel);border:1px solid var(--line);color:var(--text-dim);border-radius:4px;">📋</button>
            <button class="btn" id="exportTechTXT" title="TXT" style="font-size:10px;padding:4px 8px;background:var(--panel);border:1px solid var(--line);color:var(--text-dim);border-radius:4px;">TXT</button>
            <button class="btn" id="exportTechCSV" title="CSV" style="font-size:10px;padding:4px 8px;background:var(--panel);border:1px solid var(--line);color:var(--text-dim);border-radius:4px;">CSV</button>
            <button class="btn" id="openStatsTabBtn" style="flex:1;font-size:10px;padding:4px 8px;background:var(--panel);border:1px solid var(--line);color:var(--text-dim);border-radius:4px;">Stats</button>
          </div>
          <div class="tech-form-container">
            <div class="tech-form-grid">
              <div class="field"><label>Nombre</label><input type="text" id="techName" placeholder="Ej: Katon: Gran Bola de Fuego"></div>
              <div class="field"><label>Stat</label><select id="techStat">${STAT_KEYS.filter(k => k !== "ACCIONES").map(k => `<option value="${k}">${k}</option>`).join("")}</select></div>
              <div class="field"><label>Clasificación</label><select id="techClasificacion"><option value="ofensiva">Ofensiva</option><option value="defensiva">Defensiva</option><option value="anticipacion">Anticipación</option><option value="combo">Combo</option><option value="suplementario">Suplementario</option><option value="contraataque">Contraataque</option></select></div>
              <div class="field"><label>Costo CH</label><input type="number" id="techCost" min="0" step="1" value="0"></div>
              <div class="field"><label>Alcance</label><input type="text" id="techAlcance" placeholder="Cuerpo a cuerpo"></div>
              <div class="field"><label>Acción</label><select id="techAccion"><option value="si">Sí</option><option value="no">No</option></select></div>
              <div class="field"><label>Sellos</label><select id="techSellos"><option value="si">Sí</option><option value="no">No</option></select></div>
              <div class="field"><label>CD</label><div class="cd-group"><select id="techCD"><option value="no">No</option><option value="si">Sí</option></select><input type="text" id="techCDRondas" placeholder="X Rondas" disabled></div></div>
              <div class="field formula full-width"><label>Fórmula</label><input type="text" id="techFormula" placeholder="ARMA*0.4 + AGI*0.4 + TAI*0.3"><span class="field-hint">Stats ×100. ARMA directo.</span></div>
              <div class="field full-width"><label>Descripción</label><textarea id="techDescripcion" rows="2" placeholder="Nota..." style="width:100%;background:var(--ink-2);border:1px solid var(--line);border-radius:4px;color:var(--text);font-size:11px;padding:4px 6px;resize:vertical;"></textarea></div>
              <div class="field full-width" style="background:var(--panel);border:1px solid var(--line-soft);border-radius:4px;padding:6px 8px;">
                <label style="font-size:9px;text-transform:uppercase;color:var(--text-faint);display:block;margin-bottom:4px;">DoT (Opcional)</label>
                <div style="display:flex;gap:4px;flex-wrap:wrap;">
                  <input type="text" id="techDotTipo" placeholder="Tipo" style="flex:2;min-width:80px;background:var(--ink-2);border:1px solid var(--line);border-radius:3px;color:var(--text);font-size:10px;padding:3px 5px;">
                  <input type="number" id="techDotDmg" placeholder="Daño" min="0" style="flex:1;min-width:50px;background:var(--ink-2);border:1px solid var(--line);border-radius:3px;color:var(--text);font-size:10px;padding:3px 5px;">
                  <select id="techDotModo" style="flex:1;min-width:60px;background:var(--ink-2);border:1px solid var(--line);border-radius:3px;color:var(--text);font-size:10px;padding:3px 5px;"><option value="fijo">Fijo</option><option value="porcentaje">%VIT</option></select>
                  <input type="number" id="techDotDur" placeholder="Acc" min="1" style="flex:1;min-width:50px;background:var(--ink-2);border:1px solid var(--line);border-radius:3px;color:var(--text);font-size:10px;padding:3px 5px;">
                </div>
              </div>
            </div>
            <div style="display:flex;gap:6px;">
              <button class="btn primary w-full" id="addTech" style="width:100%;font-size:11px;padding:5px 8px;">Agregar</button>
              <button class="btn danger" id="cancelEditTech" style="display:none;">Cancelar</button>
            </div>
          </div>
          <div class="tech-list" id="techList"></div>
        </section>
      </div>

      ${/* ===== TAB: CALC ===== */""}
      <div class="tab-content ${currentTab!=="calc"?"hidden":""}" data-tabcontent="calc">
        <section class="block">
          <div class="block-title">Calculadora de Daño</div>
          <div class="calc-section">
            <div class="field"><label>Fórmula</label><input type="text" id="calcTechFormula" placeholder="NIN*0.4 + TAI*0.3 + ARMA*0.2"><span class="field-hint">Stats: NIN, TAI, GEN, INT, FUE, AGI, SM, ESTAMINA, ARMA (×100)</span></div>
            <div class="calc-grid">
              <div class="field"><label>NIN</label><input type="number" id="calcNIN" step="0.5" min="0.5" max="5"></div>
              <div class="field"><label>TAI</label><input type="number" id="calcTAI" step="0.5" min="0.5" max="5"></div>
              <div class="field"><label>GEN</label><input type="number" id="calcGEN" step="0.5" min="0.5" max="5"></div>
              <div class="field"><label>INT</label><input type="number" id="calcINT" step="0.5" min="0.5" max="5"></div>
              <div class="field"><label>FUE</label><input type="number" id="calcFUE" step="0.5" min="0.5" max="5"></div>
              <div class="field"><label>AGI</label><input type="number" id="calcAGI" step="0.5" min="0.5" max="5"></div>
              <div class="field"><label>SM</label><input type="number" id="calcSM" step="0.5" min="0.5" max="5"></div>
              <div class="field"><label>EST</label><input type="number" id="calcEST" step="0.5" min="0.5" max="5"></div>
              <div class="field"><label>ARMA</label><input type="number" id="calcARMA" step="1" min="0"></div>
            </div>
            <button class="btn primary w-full" id="calcTechBtn">Calcular Daño</button>
            <div class="calc-result" id="calcTechResult"><div class="calc-result-label">Daño final</div><div class="calc-result-value" id="calcTechDmgVal">—</div></div>
          </div>
        </section>

        <section class="block">
          <div class="block-title">Daño Entrante</div>
          <div class="calc-section">
            <div class="field"><label>Daño entrante</label><input type="number" id="calcInDmg" value="0" step="1" min="0"></div>
            <div class="field"><label>Defensa (habilidades)</label><input type="number" id="calcInDefPct" value="0" step="1" min="0"><span class="field-hint">Se resta directo</span></div>
            <div class="field"><label>Defensa pasiva</label><input type="number" id="calcInDefPasiva" step="1" min="0"><span class="field-hint">Se resta fija</span></div>
            <div class="field"><label>Resistencia (%)</label><input type="number" id="calcInRes" step="1" min="0" max="100"><span class="field-hint">20% = 80% daño pasa</span></div>
            <button class="btn primary w-full" id="calcInBtn">Calcular Daño Recibido</button>
            <div class="calc-result" id="calcInResult"><div class="calc-result-label">Daño final recibido</div><div class="calc-result-value" id="calcInDmgVal">—</div></div>
          </div>
        </section>
      </div>

      <p class="note" style="font-size:10px;color:var(--text-faint);text-align:center;padding:8px 0;">NSH Shinobi Calc — Guardado automático</p>
    `;

    renderTechList(c);
    renderCombatLog(c);
    syncCalcDefaults(c);
    bindMainEvents(c);
    if(editingTechId) {
      loadTechIntoForm(c, editingTechId);
    }
    // Embed grid in Mapa tab if active
    if(currentTab === "mapa" && window.NSHGrid && window.NSHGrid.embedGrid) {
      setTimeout(() => window.NSHGrid.embedGrid("gridMapContainer", c), 0);
    }
  }

  function renderCombatLog(c) {
    const container = document.getElementById("combatLog");
    container.innerHTML = "";
    if(!c.log) c.log = [];

    if(c.log.length === 0) {
      container.innerHTML = "<div style='color:var(--text-faint)'>Historial vacío. Las acciones se registrarán por ronda.</div>";
      return;
    }

    const revLog = c.log.slice().reverse();

    // Resumen de enemigos caídos
    if(c.enemigosCaidos && c.enemigosCaidos.length > 0) {
      const summary = document.createElement("div");
      summary.className = "log-enemies-fallen";
      summary.innerHTML = `<strong>Enemigos Caídos (${c.enemigosCaidos.length}):</strong> ` + 
        c.enemigosCaidos.map(e => `<span class="fallen-enemy-tag">${escapeHtml(e.nombre)} (R${e.ronda || "?"})</span>`).join(", ");
      container.appendChild(summary);
    }

    revLog.forEach(item => {
      if(item.isRoundHeader) {
        const header = document.createElement("div");
        header.className = "log-round-header";
        header.innerText = `--- ${item.ronda === "PREPARACION" ? "Fase: PREPARACIÓN" : "RONDA " + item.ronda} ---`;
        container.appendChild(header);
      } else {
        const logRow = document.createElement("div");
        logRow.className = "log-item";
        
        const healStr = (item.curacion && item.curacion > 0) ? ` | Curación: +${item.curacion}` : "";
        const cdStr = (item.cdRondas > 0) ? ` | CD: ${item.cdRondas}r` : "";
        const commentStr = item.comentario ? ` <span style="color: var(--gold);">(${escapeHtml(item.comentario)})</span>` : "";

        // Daño por target
        let dmgStr = "";
        if(item.targetDmg && Object.keys(item.targetDmg).length > 0) {
          const entries = Object.entries(item.targetDmg).map(([name, val]) => `${escapeHtml(name)}: ${val}`);
          dmgStr = entries.join(", ");
        } else if(item.targets && item.targets.length > 0 && item.danoCausado > 0) {
          dmgStr = item.danoCausado + " (a todos)";
        }

        // DoTs aplicados
        let dotStr = "";
        if(item.pendingDoTs && item.pendingDoTs.length > 0) {
          const dotDesc = item.pendingDoTs.map(d => `${escapeHtml(d.tipo)} ${d.dmg}/t×${d.dur}`).join(", ");
          dotStr = ` | DoT: ${dotDesc}`;
        }

        // Enemigos caídos en esta acción
        let fallenStr = "";
        if(c.enemigosCaidos && item.targetDmg) {
          const fallenThisAction = c.enemigosCaidos.filter(e => e.ronda === item.ronda && item.targetDmg[e.nombre] !== undefined);
          if(fallenThisAction.length > 0) {
            fallenStr = ` | <span class="fallen-badge">CAÍDO: ${fallenThisAction.map(e => escapeHtml(e.nombre)).join(", ")}</span>`;
          }
        }

        // Ticks de DoT que se ejecutaron en esta acción
        let tickStr = "";
        if(item.dotTicks && item.dotTicks.length > 0) {
          const tickDesc = item.dotTicks.map(t => `${escapeHtml(t.target)} -${t.dmg} (${escapeHtml(t.tipo)})`).join(", ");
          tickStr = ` | <span style="color:var(--gold);">Ticks: ${tickDesc}</span>`;
        }

        logRow.innerHTML = `
          <span>
            <strong>${escapeHtml(item.usuario)}</strong> usó <em>${escapeHtml(item.habilidad)}</em>
            (CH: -${item.costeCh}${dmgStr ? " | Daño: " + dmgStr : ""}${healStr}${cdStr}${dotStr}${tickStr}${fallenStr})${commentStr}
          </span>
          <div class="log-actions-btn">
            <button class="log-btn-tiny edit" data-id="${item.id}">✏️</button>
            <button class="log-btn-tiny delete" data-id="${item.id}">✕</button>
          </div>
        `;
        container.appendChild(logRow);
      }
    });

    container.querySelectorAll(".log-btn-tiny.edit").forEach(btn => {
      btn.addEventListener("click", (e) => {
        const id = e.currentTarget.dataset.id;
        const item = c.log.find(x => x.id === id);
        if(item) {
          editingLogId = item.id;
          document.getElementById("mLogUser").value = item.usuario;
          document.getElementById("mLogSkill").value = item.habilidad;
          document.getElementById("mLogCost").value = item.costeCh;
          document.getElementById("mLogHeal").value = item.curacion || 0;
          document.getElementById("mLogNoCuenta").value = item.noCuenta || "normal";
          document.getElementById("mLogConsumeAcc").value = item.consumeAcc || "no";
          document.getElementById("mLogCDRondas").value = item.cdRondas || 0;
          document.getElementById("mLogComment").value = item.comentario || "";
          
          // Cargar targetDmg por checkbox
          const targetRows = document.querySelectorAll("#mLogTargets .target-row");
          targetRows.forEach(row => {
            const chk = row.querySelector("input[type='checkbox']");
            const dmgInput = row.querySelector(".target-dmg-input");
            if(chk && dmgInput) {
              chk.checked = item.targetDmg && item.targetDmg[chk.value] !== undefined;
              dmgInput.value = (item.targetDmg && item.targetDmg[chk.value]) || "";
            }
          });

          // Cargar DoTs pendientes
          pendingDotList = item.pendingDoTs ? [...item.pendingDoTs] : [];
          renderPendingDoTs();

          document.getElementById("addManualLogBtn").innerText = "Guardar Cambios";
        }
      });
    });

    container.querySelectorAll(".log-btn-tiny.delete").forEach(btn => {
      btn.addEventListener("click", (e) => {
        const id = e.currentTarget.dataset.id;
        c.log = c.log.filter(x => x.id !== id);
        recalculateAndApplyLogEffects(c);
        save();
        render();
      });
    });
  }

  function getTeamOf(c, userName) {
    if(userName.toLowerCase() === c.nombre.toLowerCase()) return "1";
    for(const key of Object.keys(c.combatientesExtra)) {
      const cb = c.combatientesExtra[key];
      if(cb.activo && cb.nombre.toLowerCase() === userName.toLowerCase()) {
        return cb.tipo === "aliado" ? "1" : "2";
      }
    }
    return "1";
  }

  function recalculateAndApplyLogEffects(c) {
    const d = computeDerived(c);
    
    // 1. Restablecer todos los recursos
    c.chakraActual = d.chakraMax;
    c.vitActual = d.vit;
    c.velActual = d.velocidad;
    c.enemigosCaidos = [];
    // Reset ACC compartida por equipo
    Object.keys(c.equipoAcciones).forEach(eq => {
      c.equipoAcciones[eq].actual = c.equipoAcciones[eq].max;
    });
    // Reset 0CH individual
    c.acciones0CHActual = c.acciones0CHMax;
    
    Object.keys(c.combatientesExtra).forEach(key => {
      const cb = c.combatientesExtra[key];
      cb.chActual = cb.chMax || 650;
      cb.vitActual = cb.vitMax || 1500;
      cb.acciones0CHActual = cb.acciones0CHMax || 2;
    });

    // 1b. Reset active DoTs
    c.activeDoTs = [];
    Object.keys(c.combatientesExtra).forEach(key => {
      c.combatientesExtra[key].activeDoTs = [];
    });

    // 2. Procesar historial
    let stopReplay = false;
    c.log.forEach(item => {
      if(stopReplay) return;
      if(item.isRoundHeader) {
        const headerRound = item.ronda;
        if(c.rondaActual === "PREPARACION" && headerRound !== "PREPARACION") {
          stopReplay = true;
          return;
        }
        if(c.rondaActual !== "PREPARACION" && headerRound !== "PREPARACION" && parseInt(headerRound) > parseInt(c.rondaActual)) {
          stopReplay = true;
          return;
        }
        Object.keys(c.equipoAcciones).forEach(eq => {
          c.equipoAcciones[eq].actual = c.equipoAcciones[eq].max;
        });
        c.acciones0CHActual = c.acciones0CHMax;
        Object.keys(c.combatientesExtra).forEach(key => {
          c.combatientesExtra[key].acciones0CHActual = c.combatientesExtra[key].acciones0CHMax || 2;
        });
        return;
      }

      const cost = parseFloat(item.costeCh) || 0;
      const heal = parseFloat(item.curacion) || 0;
      const noCuenta = item.noCuenta === "no";
      const consumeCh = !noCuenta && cost > 1;
      const consumeAcc = item.consumeAcc === "si";
      const consume0CH = !noCuenta && cost <= 1;

      const isMe = (item.usuario.toLowerCase() === c.nombre.toLowerCase());
      const executorTeam = getTeamOf(c, item.usuario);

      // Gasto de CHAKRA
      if (consumeCh) {
        if(isMe) {
          c.chakraActual = Math.max(0, c.chakraActual - cost);
        } else {
          Object.keys(c.combatientesExtra).forEach(key => {
            const cb = c.combatientesExtra[key];
            if(cb.activo && cb.nombre.toLowerCase() === item.usuario.toLowerCase()) {
              cb.chActual = Math.max(0, cb.chActual - cost);
            }
          });
        }
      }

      // Gasto de ACCIÓN COMPARTIDA DEL EQUIPO
      if (consumeAcc) {
        if(c.equipoAcciones[executorTeam] && c.equipoAcciones[executorTeam].actual > 0) {
          c.equipoAcciones[executorTeam].actual--;
        }

        // Decrementar extremidades inhabilitadas del ejecutor por ACC gastada
        function decrementExtTurnsExec(extObj) {
          Object.keys(extObj).forEach(extKey => {
            const ext = extObj[extKey];
            if(ext.estado === "inhabilitada" && ext.turnos > 0) {
              ext.turnos--;
              if(ext.turnos <= 0) {
                ext.estado = "ok";
                ext.turnos = 0;
              }
            }
          });
        }
        if(isMe) {
          decrementExtTurnsExec(c.extremidades);
        } else {
          Object.keys(c.combatientesExtra).forEach(key => {
            const cb = c.combatientesExtra[key];
            if(cb.activo && cb.nombre.toLowerCase() === item.usuario.toLowerCase()) {
              decrementExtTurnsExec(cb.extremidades);
            }
          });
        }
      }

      // Gasto de 0CH individual
      if (consume0CH) {
        let exec0CHMax = 0;
        if(isMe) {
          exec0CHMax = c.acciones0CHMax || 0;
        } else {
          for(const key of Object.keys(c.combatientesExtra)) {
            const cb = c.combatientesExtra[key];
            if(cb.activo && cb.nombre.toLowerCase() === item.usuario.toLowerCase()) {
              exec0CHMax = cb.acciones0CHMax || 0;
              break;
            }
          }
        }
        if(exec0CHMax > 0) {
          if(isMe && c.acciones0CHActual > 0) {
            c.acciones0CHActual--;
          } else {
            Object.keys(c.combatientesExtra).forEach(key => {
              const cb = c.combatientesExtra[key];
              if(cb.activo && cb.nombre.toLowerCase() === item.usuario.toLowerCase() && cb.acciones0CHActual > 0) {
                cb.acciones0CHActual--;
              }
            });
          }
        }
      }

      // Curación
      if (heal > 0) {
        if(isMe) {
          c.vitActual = Math.min(d.vit, c.vitActual + heal);
        } else {
          Object.keys(c.combatientesExtra).forEach(key => {
            const cb = c.combatientesExtra[key];
            if(cb.activo && cb.nombre.toLowerCase() === item.usuario.toLowerCase()) {
              cb.vitActual = Math.min(cb.vitMax || 1500, cb.vitActual + heal);
            }
          });
        }
      }

      // Daño por target (targetDmg)
      if (item.targetDmg) {
        Object.entries(item.targetDmg).forEach(([targetName, dmg]) => {
          if(dmg <= 0) return;
          let wasAlive = false;
          if (targetName.toLowerCase() === c.nombre.toLowerCase()) {
            wasAlive = c.vitActual > 0;
            c.vitActual = Math.max(0, c.vitActual - dmg);
          } else {
            Object.keys(c.combatientesExtra).forEach(key => {
              const cb = c.combatientesExtra[key];
              if (cb.activo && cb.nombre.toLowerCase() === targetName.toLowerCase()) {
                wasAlive = cb.vitActual > 0;
                cb.vitActual = Math.max(0, cb.vitActual - dmg);
                if(wasAlive && cb.vitActual <= 0 && cb.tipo === "enemigo") {
                  c.enemigosCaidos.push({ nombre: cb.nombre, ronda: item.ronda, habilidad: item.habilidad });
                }
              }
            });
          }
        });
      }

      // Backward compat: old format danoCausado with targets array
      if (!item.targetDmg && item.targets && item.targets.length > 0) {
        const dmg = parseFloat(item.danoCausado) || 0;
        if (dmg > 0) {
          item.targets.forEach(targetName => {
            let wasAlive = false;
            if (targetName.toLowerCase() === c.nombre.toLowerCase()) {
              wasAlive = c.vitActual > 0;
              c.vitActual = Math.max(0, c.vitActual - dmg);
            } else {
              Object.keys(c.combatientesExtra).forEach(key => {
                const cb = c.combatientesExtra[key];
                if (cb.activo && cb.nombre.toLowerCase() === targetName.toLowerCase()) {
                  wasAlive = cb.vitActual > 0;
                  cb.vitActual = Math.max(0, cb.vitActual - dmg);
                  if(wasAlive && cb.vitActual <= 0 && cb.tipo === "enemigo") {
                    c.enemigosCaidos.push({ nombre: cb.nombre, ronda: item.ronda, habilidad: item.habilidad });
                  }
                }
              });
            }
          });
        }
      }

      // DoT tick GLOBAL: si consume ACC, TODOS los DoTs activos de TODOS los personajes hacen tick
      if (consumeAcc) {
        item.dotTicks = [];
        const allTargets = [];
        allTargets.push({ name: c.nombre, ref: c });
        Object.keys(c.combatientesExtra).forEach(key => {
          const cb = c.combatientesExtra[key];
          if(cb.activo) allTargets.push({ name: cb.nombre, ref: cb });
        });
        allTargets.forEach(t => {
          const doTs = t.ref.activeDoTs || [];
          doTs.forEach(dot => {
            if (t.name.toLowerCase() === c.nombre.toLowerCase()) {
              c.vitActual = Math.max(0, c.vitActual - dot.dmg);
            } else {
              Object.keys(c.combatientesExtra).forEach(key => {
                const cb = c.combatientesExtra[key];
                if (cb.activo && cb.nombre.toLowerCase() === t.name.toLowerCase()) {
                  cb.vitActual = Math.max(0, cb.vitActual - dot.dmg);
                }
              });
            }
            // Registrar tick en el log entry
            if (!item.dotTicks) item.dotTicks = [];
            item.dotTicks.push({ target: t.name, tipo: dot.tipo, dmg: dot.dmg });
            dot.dur--;
          });
          t.ref.activeDoTs = doTs.filter(d => d.dur > 0);
        });
      }

      // DoT: aplicar pendingDoTs de esta acción (después del tick para que no se decrementen al aplicarse)
      if (item.pendingDoTs && item.pendingDoTs.length > 0 && item.targets && item.targets.length > 0) {
        item.targets.forEach(targetName => {
          item.pendingDoTs.forEach(dot => {
            const existing = findActiveDoT(c, targetName, dot.tipo);
            if (existing) {
              existing.dmg = Math.max(existing.dmg, dot.dmg);
              existing.dur = Math.max(existing.dur, dot.dur);
            } else {
              addActiveDoT(c, targetName, dot.tipo, dot.dmg, dot.dur);
            }
          });
        });
      }
    });

    c.chakraTouched = true;
  }

  // --- DoT helpers ---
  function getActiveDoTs(c, targetName) {
    if (targetName.toLowerCase() === c.nombre.toLowerCase()) {
      return c.activeDoTs || [];
    }
    for(const key of Object.keys(c.combatientesExtra)) {
      const cb = c.combatientesExtra[key];
      if(cb.activo && cb.nombre.toLowerCase() === targetName.toLowerCase()) {
        return cb.activeDoTs || [];
      }
    }
    return [];
  }

  function findActiveDoT(c, targetName, tipo) {
    const doTs = getActiveDoTs(c, targetName);
    return doTs.find(d => d.tipo.toLowerCase() === tipo.toLowerCase()) || null;
  }

  function addActiveDoT(c, targetName, tipo, dmg, dur) {
    if (targetName.toLowerCase() === c.nombre.toLowerCase()) {
      if (!c.activeDoTs) c.activeDoTs = [];
      c.activeDoTs.push({ tipo, dmg, dur });
    } else {
      for(const key of Object.keys(c.combatientesExtra)) {
        const cb = c.combatientesExtra[key];
        if(cb.activo && cb.nombre.toLowerCase() === targetName.toLowerCase()) {
          if (!cb.activeDoTs) cb.activeDoTs = [];
          cb.activeDoTs.push({ tipo, dmg, dur });
          break;
        }
      }
    }
  }

  function removeExpiredDoTs(c, targetName) {
    if (targetName.toLowerCase() === c.nombre.toLowerCase()) {
      c.activeDoTs = (c.activeDoTs || []).filter(d => d.dur > 0);
    } else {
      for(const key of Object.keys(c.combatientesExtra)) {
        const cb = c.combatientesExtra[key];
        if(cb.activo && cb.nombre.toLowerCase() === targetName.toLowerCase()) {
          cb.activeDoTs = (cb.activeDoTs || []).filter(d => d.dur > 0);
          break;
        }
      }
    }
  }

  function renderTechList(c){
    const wrap = document.getElementById("techList");
    if(!c.tecnicas.length){
      wrap.innerHTML = `<div class="empty-tech">Todavía no agregaste técnicas. Usá el formulario de arriba.</div>`;
      return;
    }
    const ctx = formulaContext(c);
    wrap.innerHTML = c.tecnicas.map(t => {
      let dmg = "—", err = false;
      try{ 
        dmg = round2(evalFormula(t.formula, ctx)); 
      }
      catch(e){ 
        dmg = "err"; err = true; 
      }

      const formattedAlcanceVal = formatAlcance(t.alcance);
      const isDefensiva = t.clasificacion === "defensiva";
      const cdValuePart = (t.cooldown === "si" && t.cooldownRondas) ? ` / CD: ${t.cooldownRondas}` : "";
      const actionFreeLabel = (t.consumeAccion === "no" && !isDefensiva) ? ", No consume acción" : "";
      const dmgSign = isDefensiva ? "" : "-";

      let scopeLabel = "";
      if (formattedAlcanceVal) {
        const isPureNumber = /^\d+(\.\d+)?$/.test(formattedAlcanceVal);
        if (isPureNumber) {
          scopeLabel = ` / Alcance ${formattedAlcanceVal}`;
        } else {
          scopeLabel = ` / ${formattedAlcanceVal}`;
        }
      }
      
      const copyPayload = `*${t.nombre} / ${dmgSign}${dmg} / ${t.costoChakra} CH${cdValuePart}${scopeLabel}${actionFreeLabel}`;

      const cdText = (t.cooldown === "si") ? `CD: ${t.cooldownRondas || "Sí"}` : "CD: No";
      const accionText = (t.consumeAccion === "si") ? "Consume Acción" : "Acción Libre";
      const sellosText = (t.requiereSellos === "si") ? "Sí" : "No";
      const alcanceDisplay = formattedAlcanceVal ? `Alcance ${formattedAlcanceVal}` : "Alcance —";

      return `
        <div class="tech-card" data-id="${t.id}">
          <div class="tech-header-row">
            <div class="tech-main-info">
              <span class="stat-tag">${t.statUsada}</span>
              <span class="class-tag class-${t.clasificacion}">${t.clasificacion}</span>
              <span class="tname">${escapeHtml(t.nombre)}</span>
            </div>
            
            <div class="tresult">
              <div class="dmg" style="${err?"color:var(--danger)":""}">${dmg}</div>
              <div class="cost">${t.costoChakra} CH</div>
            </div>

            <div class="tactions">
              <button class="icon-btn use-btn" title="Cargar datos en Historial de Acción">▶</button>
              <button class="icon-btn edit-btn" title="Editar técnica">✏️</button>
              <button class="icon-btn copy-btn" data-clipboard="${escapeHtml(copyPayload)}" title="Copiar comando listo">📋</button>
              <button class="icon-btn del-btn" title="Eliminar">✕</button>
            </div>
          </div>

          <div>
            <span class="tformula">${escapeHtml(t.formula || "sin fórmula")}</span>
          </div>

          <div class="tech-specs-row">
            <div class="tech-spec-item">
              <strong>Acción:</strong> ${accionText}
            </div>
            <div class="tech-spec-item">
              <strong>Sellos:</strong> ${sellosText}
            </div>
            <div class="tech-spec-item">
              <strong>CD:</strong> ${cdText}
            </div>
            <div class="tech-spec-item">
              <strong>Alcance:</strong> ${alcanceDisplay}
            </div>
            ${t.indirecto ? `<div class="tech-spec-item" style="color:var(--gold);"><strong>Indirecto:</strong> ${t.indirecto.tipo} ${t.indirecto.dmg}${t.indirecto.modo==='porcentaje'?'%VIT':''} × ${t.indirecto.dur}acc</div>` : ""}
          </div>
          ${t.descripcion ? `<div style="font-size:10px; color:var(--text-dim); padding:4px 0 0 0; border-top:1px solid var(--line-soft); margin-top:6px; font-style:italic;">${escapeHtml(t.descripcion)}</div>` : ""}
        </div>
      `;
    }).join("");

    wrap.querySelectorAll(".tech-card").forEach(card => {
      const id = card.dataset.id;
      const t = c.tecnicas.find(x => x.id === id);
      
      card.querySelector(".use-btn").addEventListener("click", () => {
        let calculatedDmg = 0;
        try{ 
          calculatedDmg = round2(evalFormula(t.formula, formulaContext(c))); 
        } catch(e){}

        if(t.clasificacion === "ofensiva") {
          const firstEnemy = Object.values(c.combatientesExtra).find(cb => cb.activo && cb.tipo === "enemigo");
          if(firstEnemy) {
            const enemyRes = firstEnemy.resistencia || 0;
            calculatedDmg = Math.max(0, round2(calculatedDmg * ((100 - enemyRes) / 100)));
          }
        }

        document.getElementById("mLogUser").value = c.nombre;
        document.getElementById("mLogSkill").value = t.nombre;
        document.getElementById("mLogCost").value = t.costoChakra;
        document.getElementById("mLogHeal").value = 0;
        document.getElementById("mLogComment").value = "";
        document.getElementById("mLogConsumeAcc").value = t.consumeAccion === "si" ? "si" : "no";
        document.getElementById("mLogNoCuenta").value = "normal";
        document.getElementById("mLogCDRondas").value = t.cooldownRondas || 0;

        // Auto-seleccionar el primer enemigo y cargar daño
        const firstEnemy = Object.values(c.combatientesExtra).find(cb => cb.activo && cb.tipo === "enemigo");
        const targetRows = document.querySelectorAll("#mLogTargets .target-row");
        targetRows.forEach(row => {
          const chk = row.querySelector("input[type='checkbox']");
          const dmgInput = row.querySelector(".target-dmg-input");
          if(chk && dmgInput) {
            if(firstEnemy && chk.value === firstEnemy.nombre) {
              chk.checked = true;
              dmgInput.value = calculatedDmg;
            } else {
              chk.checked = false;
              dmgInput.value = "";
            }
          }
        });

        pendingDotList = [];
        // Auto-cargar indirecto de la técnica si existe
        if(t.indirecto && t.indirecto.tipo && t.indirecto.dmg > 0 && t.indirecto.dur > 0) {
          let dotDmg = t.indirecto.dmg;
          // Si es porcentaje, calcular sobre el daño de la técnica (no sobre VIT)
          if(t.indirecto.modo === "porcentaje") {
            dotDmg = Math.round(calculatedDmg * (dotDmg / 100));
          }
          pendingDotList.push({ tipo: t.indirecto.tipo, dmg: dotDmg, dur: t.indirecto.dur });
        }
        renderPendingDoTs();

        document.getElementById("addManualLogBtn").scrollIntoView({ behavior: "smooth" });
      });

      card.querySelector(".edit-btn").addEventListener("click", () => {
        editingTechId = t.id;
        loadTechIntoForm(c, t.id);
      });
      card.querySelector(".del-btn").addEventListener("click", () => {
        c.tecnicas = c.tecnicas.filter(x => x.id !== id);
        if(editingTechId === id) {
          editingTechId = null;
        }
        save(); render();
      });
      card.querySelector(".copy-btn").addEventListener("click", (e) => {
        const textToCopy = e.currentTarget.dataset.clipboard;
        navigator.clipboard.writeText(textToCopy).then(() => {
          const btn = e.currentTarget;
          const prevIcon = btn.innerText;
          btn.innerText = "✓";
          btn.style.color = "var(--jade)";
          setTimeout(() => {
            btn.innerText = prevIcon;
            btn.style.color = "";
          }, 1000);
        }).catch(err => {
          console.error('Error al copiar el comando: ', err);
        });
      });
    });
  }

  function loadTechIntoForm(c, techId) {
    const t = c.tecnicas.find(x => x.id === techId);
    if(!t) return;
    
    document.getElementById("formBlockTitle").innerText = "Editar Técnica: " + t.nombre;
    document.getElementById("techName").value = t.nombre;
    document.getElementById("techStat").value = t.statUsada;
    document.getElementById("techClasificacion").value = t.clasificacion;
    document.getElementById("techCost").value = t.costoChakra;
    document.getElementById("techAlcance").value = t.alcance || "";
    document.getElementById("techAccion").value = t.consumeAccion;
    document.getElementById("techSellos").value = t.requiereSellos || "si";
    document.getElementById("techCD").value = t.cooldown;
    
    const inputCDRondas = document.getElementById("techCDRondas");
    if(t.cooldown === "si") {
      inputCDRondas.removeAttribute("disabled");
      inputCDRondas.value = t.cooldownRondas || "";
    } else {
      inputCDRondas.setAttribute("disabled", "true");
      inputCDRondas.value = "";
    }
    
    document.getElementById("techFormula").value = t.formula;
    document.getElementById("techDescripcion").value = t.descripcion || "";

    // Cargar indirecto
    if(t.indirecto) {
      document.getElementById("techDotTipo").value = t.indirecto.tipo || "";
      document.getElementById("techDotDmg").value = t.indirecto.dmg || "";
      document.getElementById("techDotModo").value = t.indirecto.modo || "fijo";
      document.getElementById("techDotDur").value = t.indirecto.dur || "";
    } else {
      document.getElementById("techDotTipo").value = "";
      document.getElementById("techDotDmg").value = "";
      document.getElementById("techDotModo").value = "fijo";
      document.getElementById("techDotDur").value = "";
    }
    
    const addBtn = document.getElementById("addTech");
    addBtn.innerText = "Guardar Cambios";
    addBtn.classList.add("primary");
    
    const cancelBtn = document.getElementById("cancelEditTech");
    cancelBtn.style.display = "inline-block";
    
    document.getElementById("formBlockTitle").scrollIntoView({ behavior: "smooth" });
  }

  function resetTechForm() {
    editingTechId = null;
    document.getElementById("formBlockTitle").innerText = "Crear Técnica";
    document.getElementById("techName").value = "";
    document.getElementById("techStat").value = "NIN";
    document.getElementById("techClasificacion").value = "ofensiva";
    document.getElementById("techCost").value = "0";
    document.getElementById("techAlcance").value = "";
    document.getElementById("techAccion").value = "si";
    document.getElementById("techSellos").value = "si";
    document.getElementById("techCD").value = "no";
    
    const cdr = document.getElementById("techCDRondas");
    cdr.setAttribute("disabled", "true");
    cdr.value = "";
    
    document.getElementById("techFormula").value = "";
    document.getElementById("techDescripcion").value = "";
    document.getElementById("techDotTipo").value = "";
    document.getElementById("techDotDmg").value = "";
    document.getElementById("techDotModo").value = "fijo";
    document.getElementById("techDotDur").value = "";
    
    const addBtn = document.getElementById("addTech");
    addBtn.innerText = "Agregar Técnica";
    
    document.getElementById("cancelEditTech").style.display = "none";
  }

  function round2(n){
    return Math.round(n * 100) / 100;
  }

  function bindMainEvents(c){
    // Tab switching
    document.querySelectorAll("[data-tab]").forEach(btn => {
      btn.addEventListener("click", () => {
        currentTab = btn.dataset.tab;
        document.querySelectorAll(".tab-content").forEach(tc => {
          tc.classList.toggle("hidden", tc.dataset.tabcontent !== currentTab);
        });
        document.querySelectorAll("[data-tab]").forEach(b => {
          b.classList.toggle("active", b.dataset.tab === currentTab);
        });
        // Embed grid when switching to Mapa tab
        if(currentTab === "mapa" && window.NSHGrid && window.NSHGrid.embedGrid) {
          setTimeout(() => window.NSHGrid.embedGrid("gridMapContainer", c), 0);
        }
      });
    });

    // Eventos del Shinobi principal
    document.getElementById("nameInput").addEventListener("input", (e) => {
      c.nombre = e.target.value;
      save(); renderSidebar();
    });
    document.getElementById("nameInput").addEventListener("blur", () => { save(); render(); });

    document.getElementById("rankSelect").querySelectorAll(".rank-btn").forEach(btn => {
      btn.addEventListener("click", () => {
        c.rango = btn.dataset.rank;
        save(); render();
      });
    });

    document.getElementById("vitActualInput").addEventListener("change", (e) => {
      c.vitActual = parseInt(e.target.value) || 0;
      save(); render();
    });

    document.getElementById("velActualInput").addEventListener("change", (e) => {
      c.velActual = parseInt(e.target.value) || 0;
      save(); render();
    });

    document.getElementById("resistenciaManualInput").addEventListener("change", (e) => {
      c.resistenciaManual = Math.max(0, Math.min(100, parseInt(e.target.value) || 0));
      save(); render();
    });

    document.getElementById("defensaPasivaInput").addEventListener("change", (e) => {
      c.defensaPasiva = Math.max(0, parseInt(e.target.value) || 0);
      save(); render();
    });

    // Traits: select target
    const traitsTargetSelect = document.getElementById("traitsTargetSelect");
    if(traitsTargetSelect) {
      traitsTargetSelect.addEventListener("change", (e) => {
        traitsTargetKey = e.target.value;
        render();
      });
    }

    // Traits checkboxes (select-aware)
    function getTraitsTarget(c) {
      if(traitsTargetKey === "player") return c;
      return c.combatientesExtra[traitsTargetKey] || c;
    }
    document.querySelectorAll("[data-trait]").forEach(cb => {
      cb.addEventListener("change", (e) => {
        const traitKey = e.target.dataset.trait;
        const target = getTraitsTarget(c);
        if(!target.traits) target.traits = {};
        target.traits[traitKey] = e.target.checked;
        if(traitKey === "contenidoLimitado") {
          const ptsInput = document.querySelector("[data-trait-pts='contenidoLimitadoPts']");
          if(ptsInput) ptsInput.disabled = !e.target.checked;
        }
        save(); render();
      });
    });
    document.querySelectorAll("[data-trait-pts]").forEach(inp => {
      inp.addEventListener("change", (e) => {
        const target = getTraitsTarget(c);
        if(!target.traits) target.traits = {};
        target.traits.contenidoLimitadoPts = Math.max(0, parseInt(e.target.value) || 0);
        save(); render();
      });
    });

    document.getElementById("statGrid").querySelectorAll("input[data-stat]").forEach(inp => {
      inp.addEventListener("blur", () => {
        const statName = inp.dataset.stat;
        if(statName === "ARMA") {
          const val = parseFloat(inp.value);
          c.stats[statName] = isNaN(val) ? 0 : val;
        } else if(statName === "ACCIONES") {
          const val = parseInt(inp.value);
          c.stats[statName] = isNaN(val) || val < 1 ? 3 : val;
          c.accionesActuales = c.stats[statName]; 
        } else {
          const v = clampStat(parseFloat(inp.value));
          c.stats[statName] = v;
        }
        save(); render();
      });
    });

    // === TEAM PANEL EVENTS ===

    // Shared ACC pool buttons (dec/inc)
    document.querySelectorAll("[data-action='decAcc']").forEach(btn => {
      btn.addEventListener("click", () => {
        const eq = btn.dataset.team;
        if(c.equipoAcciones[eq].actual > 0) {
          c.equipoAcciones[eq].actual--;
          save(); render();
        }
      });
    });
    document.querySelectorAll("[data-action='incAcc']").forEach(btn => {
      btn.addEventListener("click", () => {
        const eq = btn.dataset.team;
        if(c.equipoAcciones[eq].actual < c.equipoAcciones[eq].max) {
          c.equipoAcciones[eq].actual++;
          save(); render();
        }
      });
    });

    // ACC pool max editor
    document.querySelectorAll("[data-field='accMax']").forEach(inp => {
      inp.addEventListener("change", (e) => {
        const eq = e.target.dataset.team;
        const val = parseInt(e.target.value) || 1;
        c.equipoAcciones[eq].max = Math.max(0, val);
        c.equipoAcciones[eq].actual = Math.min(c.equipoAcciones[eq].actual, c.equipoAcciones[eq].max);
        c.equipoAccionesManual = true;
        save(); render();
      });
    });

    // Individual 0CH buttons (dec/inc)
    document.querySelectorAll("[data-action='dec0ch']").forEach(btn => {
      btn.addEventListener("click", () => {
        const key = btn.dataset.key;
        const type = btn.dataset.type;
        if(type === "player") {
          if(c.acciones0CHActual > 0) c.acciones0CHActual--;
        } else {
          if(c.combatientesExtra[key] && c.combatientesExtra[key].acciones0CHActual > 0) {
            c.combatientesExtra[key].acciones0CHActual--;
          }
        }
        save(); render();
      });
    });
    document.querySelectorAll("[data-action='inc0ch']").forEach(btn => {
      btn.addEventListener("click", () => {
        const key = btn.dataset.key;
        const type = btn.dataset.type;
        if(type === "player") {
          if(c.acciones0CHActual < c.acciones0CHMax) c.acciones0CHActual++;
        } else {
          const cb = c.combatientesExtra[key];
          if(cb && cb.acciones0CHActual < cb.acciones0CHMax) cb.acciones0CHActual++;
        }
        save(); render();
      });
    });

    // 0CH max editor
    document.querySelectorAll("[data-action='set0chMax']").forEach(inp => {
      function handle0chMaxChange(e) {
        const key = e.target.dataset.key;
        const type = e.target.dataset.type;
        const val = Math.max(0, Math.min(10, parseInt(e.target.value) || 2));
        if(type === "player") {
          c.acciones0CHMax = val;
          c.acciones0CHActual = Math.min(c.acciones0CHActual, val);
        } else if(c.combatientesExtra[key]) {
          c.combatientesExtra[key].acciones0CHMax = val;
          c.combatientesExtra[key].acciones0CHActual = Math.min(c.combatientesExtra[key].acciones0CHActual, val);
        }
        save(); render();
      }
      inp.addEventListener("change", handle0chMaxChange);
      inp.addEventListener("blur", handle0chMaxChange);
    });

    // Member VEL, RES%, DEF, REF, PER inputs
    document.querySelectorAll(".member-stat-input").forEach(inp => {
      inp.addEventListener("change", (e) => {
        const key = e.target.dataset.key;
        const type = e.target.dataset.type;
        const field = e.target.dataset.field;
        const val = parseInt(e.target.value) || 0;
        if(type === "player") {
          if(field === "velocidadManual") c.velocidadManual = Math.max(0, val);
          else if(field === "resistencia") c.resistenciaManual = Math.min(100, Math.max(0, val));
          else if(field === "defensaPasiva") c.defensaPasiva = Math.max(0, val);
          else if(field === "reflejos") c.reflejos = Math.min(6, Math.max(0, val));
          else if(field === "percepcion") c.percepcion = Math.min(6, Math.max(0, val));
        } else if(c.combatientesExtra[key]) {
          if(field === "velocidadManual") c.combatientesExtra[key].velocidadManual = Math.max(0, val);
          else if(field === "resistencia") c.combatientesExtra[key].resistencia = Math.min(100, Math.max(0, val));
          else if(field === "defensaPasiva") c.combatientesExtra[key].defensaPasiva = Math.max(0, val);
          else if(field === "reflejos") c.combatientesExtra[key].reflejos = Math.min(6, Math.max(0, val));
          else if(field === "percepcion") c.combatientesExtra[key].percepcion = Math.min(6, Math.max(0, val));
        }
        save(); render();
      });
    });

    // Member name editing
    document.querySelectorAll(".member-name-input").forEach(inp => {
      inp.addEventListener("change", (e) => {
        const key = e.target.dataset.key;
        const val = e.target.value.trim();
        if(key === "player") {
          c.nombre = val || "Shinobi";
        } else if(c.combatientesExtra[key]) {
          c.combatientesExtra[key].nombre = val || "Combatiente";
        }
        save(); renderSidebar();
      });
    });

    // Member VIT input
    document.querySelectorAll("[data-field='vit'][data-type]").forEach(inp => {
      inp.addEventListener("change", (e) => {
        const key = e.target.dataset.key;
        const type = e.target.dataset.type;
        const val = Math.max(0, parseInt(e.target.value) || 0);
        if(type === "player") {
          c.vitActual = val;
        } else if(c.combatientesExtra[key]) {
          c.combatientesExtra[key].vitActual = val;
        }
        save(); render();
      });
    });

    // Member CH input
    document.querySelectorAll("[data-field='ch'][data-type]").forEach(inp => {
      inp.addEventListener("change", (e) => {
        const key = e.target.dataset.key;
        const type = e.target.dataset.type;
        const val = Math.max(0, parseInt(e.target.value) || 0);
        if(type === "player") {
          c.chakraActual = val;
          c.chakraTouched = true;
        } else if(c.combatientesExtra[key]) {
          c.combatientesExtra[key].chActual = val;
        }
        save(); render();
      });
    });

    // Member VIT max input (enemies/allies only)
    document.querySelectorAll("[data-field='vitMax'][data-type]").forEach(inp => {
      inp.addEventListener("change", (e) => {
        const key = e.target.dataset.key;
        const type = e.target.dataset.type;
        if(type !== "player" && c.combatientesExtra[key]) {
          const val = Math.max(1, parseInt(e.target.value) || 1500);
          c.combatientesExtra[key].vitMax = val;
          c.combatientesExtra[key].vitActual = val; // actual va al nuevo max
        }
        save(); render();
      });
    });

    // Member CH max input (enemies/allies only)
    document.querySelectorAll("[data-field='chMax'][data-type]").forEach(inp => {
      inp.addEventListener("change", (e) => {
        const key = e.target.dataset.key;
        const type = e.target.dataset.type;
        if(type !== "player" && c.combatientesExtra[key]) {
          const val = Math.max(1, parseInt(e.target.value) || 650);
          c.combatientesExtra[key].chMax = val;
          c.combatientesExtra[key].chActual = val; // actual va al nuevo max
        }
        save(); render();
      });
    });

    // Remove member (deactivate)
    document.querySelectorAll(".member-remove-btn").forEach(btn => {
      btn.addEventListener("click", () => {
        const key = btn.dataset.key;
        if(c.combatientesExtra[key]) {
          c.combatientesExtra[key].activo = false;
          recalcEquipoAcciones(c);
          save(); render();
        }
      });
    });

    // Add member buttons
    document.querySelectorAll(".team-add-member-btn").forEach(btn => {
      btn.addEventListener("click", () => {
        const teamNum = parseInt(btn.dataset.team);
        const type = btn.dataset.type;
        const slotKey = type === "aliado" ? "ally-2" : "enemy-3";
        if(c.combatientesExtra[slotKey] && !c.combatientesExtra[slotKey].activo) {
          c.combatientesExtra[slotKey].activo = true;
          c.combatientesExtra[slotKey].nombre = type === "aliado" ? "Aliado 2" : "Enemigo 3";
          c.combatientesExtra[slotKey].vitMax = 1500;
          c.combatientesExtra[slotKey].vitActual = 1500;
          c.combatientesExtra[slotKey].chMax = 650;
          c.combatientesExtra[slotKey].chActual = 650;
          c.combatientesExtra[slotKey].acciones0CHMax = 2;
          c.combatientesExtra[slotKey].acciones0CHActual = 2;
        } else {
          const prefix = type === "aliado" ? "ally" : "enemy";
          const found = Object.keys(c.combatientesExtra).find(k => k.startsWith(prefix) && !c.combatientesExtra[k].activo);
          if(found) {
            c.combatientesExtra[found].activo = true;
            c.combatientesExtra[found].vitMax = 1500;
            c.combatientesExtra[found].vitActual = 1500;
            c.combatientesExtra[found].chMax = 650;
            c.combatientesExtra[found].chActual = 650;
            c.combatientesExtra[found].acciones0CHMax = 2;
            c.combatientesExtra[found].acciones0CHActual = 2;
          }
        }
        recalcEquipoAcciones(c);
        save(); render();
      });
    });

    // Extremidades: click para ciclar estados
    document.querySelectorAll("[data-action='cycleExt']").forEach(el => {
      el.addEventListener("click", (e) => {
        if(e.target.classList.contains("ext-turns-input")) return;
        const key = el.dataset.key;
        const type = el.dataset.type;
        const extKey = el.dataset.ext;
        let ext;
        if(type === "player") {
          ext = c.extremidades[extKey];
        } else {
          ext = c.combatientesExtra[key].extremidades[extKey];
        }
        if(ext.estado === "ok") {
          ext.estado = "inhabilitada";
          ext.turnos = 3;
        } else if(ext.estado === "inhabilitada") {
          ext.estado = "amputada";
          ext.turnos = 0;
        } else {
          ext.estado = "ok";
          ext.turnos = 0;
        }
        save(); render();
      });
    });

    // Extremidades: editar turnos de inhabilitada
    document.querySelectorAll(".ext-turns-input").forEach(input => {
      input.addEventListener("change", (e) => {
        const key = input.dataset.key;
        const type = input.dataset.type;
        const extKey = input.dataset.ext;
        let ext;
        if(type === "player") {
          ext = c.extremidades[extKey];
        } else {
          ext = c.combatientesExtra[key].extremidades[extKey];
        }
        ext.turnos = parseInt(e.target.value) || 0;
        save(); render();
      });
      input.addEventListener("click", (e) => e.stopPropagation());
    });

    // === FORM & LOG EVENTS ===

    // Evento DoT: agregar pending dot
    const addDotBtn = document.getElementById("addDotBtn");
    if(addDotBtn) {
      addDotBtn.addEventListener("click", () => {
        const tipo = document.getElementById("mLogDotType").value.trim();
        const dmg = parseInt(document.getElementById("mLogDotDmg").value) || 0;
        const dur = parseInt(document.getElementById("mLogDotDur").value) || 0;
        if(!tipo || dmg <= 0 || dur <= 0) return;
        pendingDotList.push({ tipo, dmg, dur });
        renderPendingDoTs();
        document.getElementById("mLogDotType").value = "";
        document.getElementById("mLogDotDmg").value = "";
        document.getElementById("mLogDotDur").value = "";
      });
    }

    // Auto-seleccionar target al cambiar ejecutor
    const mLogUserSelect = document.getElementById("mLogUser");
    if(mLogUserSelect) {
      mLogUserSelect.addEventListener("change", () => {
        const val = mLogUserSelect.value;
        const isPlayerOrAlly = (val === c.nombre) || (() => {
          for(const key of Object.keys(c.combatientesExtra)) {
            const cb = c.combatientesExtra[key];
            if(cb.activo && cb.nombre === val && cb.tipo === "aliado") return true;
          }
          return false;
        })();
        const targetRows = document.querySelectorAll("#mLogTargets .target-row");
        targetRows.forEach(row => {
          const chk = row.querySelector("input[type='checkbox']");
          if(!chk) return;
          const chkType = chk.dataset.type;
          // Primero desmarcar todo
          chk.checked = false;
          // Luego marcar solo al contrincante
          if(isPlayerOrAlly && chkType === "enemigo") {
            chk.checked = true;
          } else if(!isPlayerOrAlly && (chkType === "aliado" || chkType === "player")) {
            chk.checked = true;
          }
        });
      });
    }

    // Evento para registrar en historial
    document.getElementById("addManualLogBtn").addEventListener("click", () => {
      const usuario = document.getElementById("mLogUser").value.trim() || c.nombre;
      const habilidad = document.getElementById("mLogSkill").value.trim() || "Ataque Simple";
      const costeCh = parseFloat(document.getElementById("mLogCost").value) || 0;
      const curacion = parseFloat(document.getElementById("mLogHeal").value) || 0;
      
      const consumeAcc = document.getElementById("mLogConsumeAcc").value;
      const noCuenta = document.getElementById("mLogNoCuenta").value;

      const cdRondas = parseInt(document.getElementById("mLogCDRondas").value) || 0;
      const comentario = document.getElementById("mLogComment").value.trim();

      // Recoger daño por target
      const targetDmg = {};
      const targets = [];
      const targetRows = document.querySelectorAll("#mLogTargets .target-row");
      targetRows.forEach(row => {
        const chk = row.querySelector("input[type='checkbox']");
        const dmgInput = row.querySelector(".target-dmg-input");
        if(chk && chk.checked) {
          targets.push(chk.value);
          const val = parseFloat(dmgInput.value) || 0;
          if(val > 0) targetDmg[chk.value] = val;
        }
      });

      // Recoger DoTs temporales
      const pendingDoTs = [...pendingDotList];

      let cdRondaFin = 0;
      if(cdRondas > 0) {
        const rondaBase = c.rondaActual === "PREPARACION" ? 0 : parseInt(c.rondaActual);
        cdRondaFin = rondaBase + cdRondas;
      }

      if(editingLogId) {
        const index = c.log.findIndex(x => x.id === editingLogId);
        if(index !== -1) {
          c.log[index] = {
            id: editingLogId, ronda: c.rondaActual, usuario, targets, habilidad,
            costeCh, targetDmg, curacion,
            consumeAcc, noCuenta, cdRondas, cdRondaFin, comentario,
            pendingDoTs
          };
        }
        editingLogId = null;
        document.getElementById("addManualLogBtn").innerText = "Registrar Acción en Ronda";
      } else {
        c.log.push({
          id: uid(), ronda: c.rondaActual, usuario, targets, habilidad,
          costeCh, targetDmg, curacion,
          consumeAcc, noCuenta, cdRondas, cdRondaFin, comentario,
          pendingDoTs
        });
      }

      document.getElementById("mLogSkill").value = "";
      document.getElementById("mLogCost").value = "";
      document.getElementById("mLogHeal").value = "0";
      document.getElementById("mLogCDRondas").value = "0";
      document.getElementById("mLogComment").value = "";
      document.getElementById("mLogConsumeAcc").value = "si";
      document.getElementById("mLogNoCuenta").value = "normal";
      
      document.querySelectorAll("#mLogTargets .target-dmg-input").forEach(inp => inp.value = "");
      document.querySelectorAll("#mLogTargets input[type='checkbox']").forEach(chk => chk.checked = false);

      // Re-marcar contrincante según el ejecutor de esta acción
      const currIsPlayerOrAlly = (usuario === c.nombre) || (() => {
        for(const key of Object.keys(c.combatientesExtra)) {
          const cb = c.combatientesExtra[key];
          if(cb.activo && cb.nombre === usuario && cb.tipo === "aliado") return true;
        }
        return false;
      })();
      document.querySelectorAll("#mLogTargets .target-row").forEach(row => {
        const chk = row.querySelector("input[type='checkbox']");
        if(!chk) return;
        const chkType = chk.dataset.type;
        if(currIsPlayerOrAlly && chkType === "enemigo") chk.checked = true;
        else if(!currIsPlayerOrAlly && (chkType === "aliado" || chkType === "player")) chk.checked = true;
      });

      pendingDotList = [];
      renderPendingDoTs();

      lastExecutor = usuario;
      recalculateAndApplyLogEffects(c);
      save();
      render();
    });

    // Open in new tabs
    const openTechTabBtn = document.getElementById("openTechTabBtn");
    if(openTechTabBtn) openTechTabBtn.addEventListener("click", openTechniquesInNewTab);
    const copyTechBtn = document.getElementById("copyTechBtn");
    if(copyTechBtn) copyTechBtn.addEventListener("click", copyTechniques);
    const exportTechTXT = document.getElementById("exportTechTXT");
    if(exportTechTXT) exportTechTXT.addEventListener("click", exportTechniquesTXT);
    const exportTechCSV = document.getElementById("exportTechCSV");
    if(exportTechCSV) exportTechCSV.addEventListener("click", exportTechniquesCSV);
    const openStatsTabBtn = document.getElementById("openStatsTabBtn");
    if(openStatsTabBtn) openStatsTabBtn.addEventListener("click", openStatsInNewTab);
    const exportTxtBtn = document.getElementById("exportTxtBtn");
    if(exportTxtBtn) exportTxtBtn.addEventListener("click", exportCombatLogTXT);

    const exportJsonBtn = document.getElementById("exportJsonBtn");
    if(exportJsonBtn) exportJsonBtn.addEventListener("click", () => {
      const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(c, null, 2));
      const a = document.createElement('a');
      a.setAttribute("href", dataStr);
      a.setAttribute("download", `combate_${c.nombre.replace(/\s+/g, "_")}_ronda${c.rondaActual}.json`);
      document.body.appendChild(a);
      a.click();
      a.remove();
    });

    const importJsonBtn = document.getElementById("importJsonBtn");
    const importCombatJsonInput = document.getElementById("importCombatJsonInput");
    if(importJsonBtn) importJsonBtn.addEventListener("click", () => { importCombatJsonInput.click(); });
    if(importCombatJsonInput) importCombatJsonInput.addEventListener("change", (e) => {
      const file = e.target.files[0];
      if(!file) return;
      const reader = new FileReader();
      reader.onload = function(evt) {
        try {
          const imported = JSON.parse(evt.target.result);
          if(!imported.nombre) throw new Error("Formato no válido.");
          Object.assign(c, imported);
          save(); render();
          alert(`Combate de "${c.nombre}" importado (ronda ${c.rondaActual}).`);
        } catch(err) {
          alert("Error al importar: " + err.message);
        }
        e.target.value = "";
      };
      reader.readAsText(file);
    });

    // Control de Rondas
    document.getElementById("nextRoundBtn").addEventListener("click", () => {
      let nextRound;
      if(c.rondaActual === "PREPARACION") {
        nextRound = 1;
      } else {
        nextRound = parseInt(c.rondaActual) + 1;
      }
      
      c.rondaActual = nextRound;
      // Reset ACC compartida por equipo
      Object.keys(c.equipoAcciones).forEach(eq => {
        c.equipoAcciones[eq].actual = c.equipoAcciones[eq].max;
      });
      // Reset 0CH individual
      c.acciones0CHActual = c.acciones0CHMax;
      Object.keys(c.combatientesExtra).forEach(key => {
        c.combatientesExtra[key].acciones0CHActual = c.combatientesExtra[key].acciones0CHMax || 2;
      });
      // Auto-reset grid movesLeft
      if(window.NSHGrid && window.NSHGrid.resetMovesLeft) window.NSHGrid.resetMovesLeft();

      c.log.push({ id: uid(), isRoundHeader: true, ronda: c.rondaActual });
      
      recalculateAndApplyLogEffects(c);
      save(); 
      render();
    });

    document.getElementById("prevRoundBtn").addEventListener("click", () => {
      if(c.rondaActual === "PREPARACION") return;
      if(c.rondaActual === 1) {
        c.rondaActual = "PREPARACION";
      } else {
        c.rondaActual = parseInt(c.rondaActual) - 1;
      }
      if(window.NSHGrid && window.NSHGrid.resetMovesLeft) window.NSHGrid.resetMovesLeft();
      recalculateAndApplyLogEffects(c);
      save(); render();
    });

    document.getElementById("clearLogBtn").addEventListener("click", () => {
      if(confirm("¿Seguro que quieres limpiar todo el historial de combate y restaurar los recursos?")) {
        c.log = [];
        c.rondaActual = "PREPARACION";
        // Reset completo
        Object.keys(c.equipoAcciones).forEach(eq => {
          c.equipoAcciones[eq].actual = c.equipoAcciones[eq].max;
        });
        c.acciones0CHActual = c.acciones0CHMax;
        Object.keys(c.combatientesExtra).forEach(key => {
          c.combatientesExtra[key].acciones0CHActual = c.combatientesExtra[key].acciones0CHMax || 2;
        });
        recalculateAndApplyLogEffects(c);
        save(); render();
      }
    });

    const selectCD = document.getElementById("techCD");
    const inputCDRondas = document.getElementById("techCDRondas");
    if(selectCD && inputCDRondas) {
      selectCD.addEventListener("change", () => {
        if(selectCD.value === "si") {
          inputCDRondas.removeAttribute("disabled");
          inputCDRondas.focus();
        } else {
          inputCDRondas.setAttribute("disabled", "true");
          inputCDRondas.value = "";
        }
      });
    }

    // Crear/Editar Técnica
    document.getElementById("addTech").addEventListener("click", () => {
      const nombre = document.getElementById("techName").value.trim();
      const statUsada = document.getElementById("techStat").value;
      const clasificacion = document.getElementById("techClasificacion").value;
      const costoChakra = parseFloat(document.getElementById("techCost").value) || 0;
      const alcance = document.getElementById("techAlcance").value.trim();
      const consumeAccion = document.getElementById("techAccion").value;
      const requiereSellos = document.getElementById("techSellos").value;
      const cooldown = document.getElementById("techCD").value;
      const cooldownRondas = document.getElementById("techCDRondas").value.trim();
      const formula = document.getElementById("techFormula").value.trim();
      const descripcion = document.getElementById("techDescripcion").value.trim();

      // Indirecto (DoT de técnica)
      const dotTipo = document.getElementById("techDotTipo").value.trim();
      const dotDmg = parseFloat(document.getElementById("techDotDmg").value) || 0;
      const dotModo = document.getElementById("techDotModo").value;
      const dotDur = parseInt(document.getElementById("techDotDur").value) || 0;
      const indirecto = (dotTipo && dotDmg > 0 && dotDur > 0) ? { tipo: dotTipo, dmg: dotDmg, modo: dotModo, dur: dotDur } : null;

      if(!nombre){ alert("Escribe un nombre para la técnica."); return; }
      try{
        evalFormula(formula, formulaContext(c));
      }catch(e){
        alert(e.message);
        return;
      }

      if (editingTechId) {
        const index = c.tecnicas.findIndex(t => t.id === editingTechId);
        if (index !== -1) {
          c.tecnicas[index] = {
            id: editingTechId, nombre, statUsada, clasificacion, costoChakra,
            alcance, consumeAccion, requiereSellos, cooldown, cooldownRondas, formula, descripcion, indirecto
          };
        }
        editingTechId = null;
      } else {
        c.tecnicas.push({ 
          id: uid(), nombre, statUsada, clasificacion, costoChakra,
          alcance, consumeAccion, requiereSellos, cooldown, cooldownRondas, formula, descripcion, indirecto
        });
      }

      save();
      render();
      resetTechForm();
    });

    document.getElementById("cancelEditTech").addEventListener("click", () => {
      resetTechForm();
      render();
    });

    // Restaurar último ejecutor seleccionado
    if(lastExecutor) {
      const mUser = document.getElementById("mLogUser");
      if(mUser) {
        const opts = Array.from(mUser.options).map(o => o.value);
        if(opts.includes(lastExecutor)) {
          mUser.value = lastExecutor;
        }
      }
    }

    // Calculadora de Daño de Técnicas
    const calcTechBtn = document.getElementById("calcTechBtn");
    if(calcTechBtn) {
      calcTechBtn.addEventListener("click", () => {
        const formula = document.getElementById("calcTechFormula").value.trim();
        const stats = {
          NIN: (parseFloat(document.getElementById("calcNIN").value) || 2) * 100,
          TAI: (parseFloat(document.getElementById("calcTAI").value) || 2) * 100,
          GEN: (parseFloat(document.getElementById("calcGEN").value) || 2) * 100,
          INT: (parseFloat(document.getElementById("calcINT").value) || 2) * 100,
          FUE: (parseFloat(document.getElementById("calcFUE").value) || 2) * 100,
          AGI: (parseFloat(document.getElementById("calcAGI").value) || 2) * 100,
          SM: (parseFloat(document.getElementById("calcSM").value) || 2) * 100,
          ESTAMINA: (parseFloat(document.getElementById("calcEST").value) || 2) * 100,
          ARMA: parseFloat(document.getElementById("calcARMA").value) || 0
        };
        let dmg = 0;
        try {
          dmg = round2(evalFormula(formula, stats));
        } catch(e) {
          document.getElementById("calcTechDmgVal").textContent = "Error";
          document.getElementById("calcTechDmgVal").style.color = "var(--danger)";
          return;
        }
        document.getElementById("calcTechDmgVal").textContent = dmg;
        document.getElementById("calcTechDmgVal").style.color = "var(--vermillion)";
      });
    }

    // Calculadora de Daño Entrante
    const calcInBtn = document.getElementById("calcInBtn");
    if(calcInBtn) {
      calcInBtn.addEventListener("click", () => {
        const dmgEntrante = parseFloat(document.getElementById("calcInDmg").value) || 0;
        const defPct = parseFloat(document.getElementById("calcInDefPct").value) || 0;
        const defPasiva = parseFloat(document.getElementById("calcInDefPasiva").value) || 0;
        const resistencia = parseFloat(document.getElementById("calcInRes").value) || 0;
        let base = dmgEntrante;
        base = Math.max(0, base - defPct);
        base = Math.max(0, base - defPasiva);
        base = base * ((100 - resistencia) / 100);
        const final = Math.max(0, round2(base));
        document.getElementById("calcInDmgVal").textContent = final;
        document.getElementById("calcInDmgVal").style.color = "var(--vermillion)";
      });
    }
  }

  // Exportar e Importar
  document.getElementById("exportCharBtn").addEventListener("click", () => {
    const activeChar = getCurrent();
    if(!activeChar) {
      alert("No hay ningún personaje seleccionado para exportar.");
      return;
    }
    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(activeChar, null, 2));
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute("href", dataStr);
    downloadAnchor.setAttribute("download", `${activeChar.nombre.replace(/\s+/g, "_")}_nsh_backup.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
  });

  document.getElementById("importFileInput").addEventListener("change", (e) => {
    const file = e.target.files[0];
    if(!file) return;
    const reader = new FileReader();
    reader.onload = function(evt) {
      try {
        const importedChar = JSON.parse(evt.target.result);
        if(!importedChar.nombre || !importedChar.stats) {
          throw new Error("El formato del archivo no parece ser un personaje NSH compatible.");
        }
        importedChar.id = uid();
        state.characters.push(importedChar);
        state.currentId = importedChar.id;
        save();
        render();
        alert(`¡Personaje "${importedChar.nombre}" importado con éxito!`);
      } catch(err) {
        alert("Error al importar el personaje: " + err.message);
      }
      e.target.value = "";
    };
    reader.readAsText(file);
  });

  // Importar Enemigo (JSON)
  document.getElementById("importEnemyJsonInput").addEventListener("change", (e) => {
    const file = e.target.files[0];
    if(!file) return;
    const reader = new FileReader();
    reader.onload = function(evt) {
      try {
        const data = JSON.parse(evt.target.result);
        const c = getCurrent();
        if(!c) { alert("Seleccioná un personaje primero."); return; }
        // Find first inactive enemy slot
        const slotKey = Object.keys(c.combatientesExtra).find(k => k.startsWith("enemy") && !c.combatientesExtra[k].activo);
        if(!slotKey) { alert("No hay slots de enemigo disponibles. Eliminá uno primero."); return; }
        const enemy = c.combatientesExtra[slotKey];
        enemy.nombre = data.nombre || "Enemigo Importado";
        if(data.stats) {
          enemy.vitMax = (RANK_VIT[data.rango||"D"] || 1000) + ((data.stats.FUE || 2) * 150);
          enemy.vitActual = enemy.vitMax;
          enemy.chMax = ((data.stats.ESTAMINA || 2) * 100) + ((data.stats.SM || 2) * 50);
          enemy.chActual = enemy.chMax;
          enemy.resistencia = data.stats.FUE >= 5 ? 25 : (data.stats.FUE >= 4 ? 20 : (data.stats.FUE >= 3 ? 15 : 0));
          enemy.velocidadManual = 5 + (data.stats.AGI || 2);
        }
        if(data.vitMax) { enemy.vitMax = data.vitMax; enemy.vitActual = data.vitMax; }
        if(data.vitActual !== undefined) enemy.vitActual = data.vitActual;
        if(data.chMax) { enemy.chMax = data.chMax; enemy.chActual = data.chMax; }
        if(data.chActual !== undefined) enemy.chActual = data.chActual;
        if(data.resistencia !== undefined) enemy.resistencia = data.resistencia;
        if(data.velocidadManual !== undefined) enemy.velocidadManual = data.velocidadManual;
        if(data.defensaPasiva !== undefined) enemy.defensaPasiva = data.defensaPasiva;
        if(data.percepcion !== undefined) enemy.percepcion = data.percepcion;
        if(data.reflejos !== undefined) enemy.reflejos = data.reflejos;
        if(data.traits) enemy.traits = { ...enemy.traits, ...data.traits };
        enemy.activo = true;
        recalcEquipoAcciones(c);
        save(); render();
        alert(`¡Enemigo "${enemy.nombre}" importado en ${slotKey}!`);
      } catch(err) {
        alert("Error al importar enemigo: " + err.message);
      }
      e.target.value = "";
    };
    reader.readAsText(file);
  });

  // Importar Enemigo (CSV)
  document.getElementById("importEnemyCsvInput").addEventListener("change", (e) => {
    const file = e.target.files[0];
    if(!file) return;
    const reader = new FileReader();
    reader.onload = function(evt) {
      try {
        const c = getCurrent();
        if(!c) { alert("Seleccioná un personaje primero."); return; }
        const text = evt.target.result.trim();
        const lines = text.split(/\r?\n/);
        let stats = {};
        let name = "Enemigo CSV";
        let rango = "D";
        let vitMax, chMax, vitActual, chActual, resistencia, velocidadManual, defensaPasiva;
        
        // Try header-based CSV first
        const headerIdx = lines.findIndex(l => /stat/i.test(l));
        if(headerIdx !== -1) {
          for(let i = headerIdx + 1; i < lines.length; i++) {
            const parts = lines[i].split(/[;,]/).map(s => s.trim());
            if(parts.length >= 2) {
              const key = parts[0].toUpperCase();
              const val = parseFloat(parts[1]);
              if(key === "NOMBRE") name = parts[1];
              else if(key === "RANGO") rango = parts[1].toUpperCase();
              else if(key === "VITMAX") vitMax = val;
              else if(key === "VITACTUAL") vitActual = val;
              else if(key === "CHMAX") chMax = val;
              else if(key === "CHACTUAL") chActual = val;
              else if(key === "RESISTENCIA") resistencia = val;
              else if(key === "VELOCIDAD") velocidadManual = val;
              else if(key === "DEFENSA") defensaPasiva = val;
              else if(key === "PERCEPCION" || key === "PER") stats.PERCEPCION = val;
              else if(key === "REFLEJOS" || key === "REF") stats.REFLEJOS = val;
              else if(!isNaN(val)) stats[key] = val;
            }
          }
        } else {
          // Flat format: nombre,rango,NIN,TAI,GEN,INT,FUE,AGI,SM,ESTAMINA,ARMA,VIT,CH
          const parts = lines[0].split(/[;,]/).map(s => s.trim());
          if(parts.length >= 2) name = parts[0];
          if(parts.length >= 2) rango = parts[1] || "D";
          const statKeys = ["NIN","TAI","GEN","INT","FUE","AGI","SM","ESTAMINA","ARMA"];
          for(let i = 0; i < Math.min(statKeys.length, parts.length - 2); i++) {
            const v = parseFloat(parts[i + 2]);
            if(!isNaN(v)) stats[statKeys[i]] = v;
          }
          if(parts.length > 12) vitMax = parseFloat(parts[12]);
          if(parts.length > 13) chMax = parseFloat(parts[13]);
        }

        const slotKey = Object.keys(c.combatientesExtra).find(k => k.startsWith("enemy") && !c.combatientesExtra[k].activo);
        if(!slotKey) { alert("No hay slots de enemigo disponibles."); return; }
        const enemy = c.combatientesExtra[slotKey];
        enemy.nombre = name;
        if(vitMax) { enemy.vitMax = vitMax; enemy.vitActual = vitActual || vitMax; }
        else if(stats.FUE !== undefined || stats.NIN !== undefined) {
          enemy.vitMax = (RANK_VIT[rango] || 1000) + ((stats.FUE || 2) * 150);
          enemy.vitActual = enemy.vitMax;
        }
        if(chMax) { enemy.chMax = chMax; enemy.chActual = chActual || chMax; }
        else if(stats.ESTAMINA !== undefined) {
          enemy.chMax = ((stats.ESTAMINA || 2) * 100) + ((stats.SM || 2) * 50);
          enemy.chActual = enemy.chMax;
        }
        if(resistencia !== undefined) enemy.resistencia = resistencia;
        if(velocidadManual !== undefined) enemy.velocidadManual = velocidadManual;
        if(defensaPasiva !== undefined) enemy.defensaPasiva = defensaPasiva;
        if(stats.PERCEPCION !== undefined) enemy.percepcion = Math.min(3, Math.max(1, stats.PERCEPCION));
        if(stats.REFLEJOS !== undefined) enemy.reflejos = Math.min(3, Math.max(1, stats.REFLEJOS));
        enemy.activo = true;
        recalcEquipoAcciones(c);
        save(); render();
        alert(`¡Enemigo "${enemy.nombre}" importado desde CSV!`);
      } catch(err) {
        alert("Error al importar CSV: " + err.message);
      }
      e.target.value = "";
    };
    reader.readAsText(file);
  });

  function render(){
    // Check for round sync from grid new-tab
    try {
      const syncRaw = localStorage.getItem("nshrpg-grid-round-sync");
      if(syncRaw) {
        const sync = JSON.parse(syncRaw);
        const c = getCurrent();
        if(c && sync && sync.rondaActual && sync.ts > Date.now() - 5000) {
          if(c.rondaActual !== sync.rondaActual) {
            c.rondaActual = sync.rondaActual;
            Object.keys(c.equipoAcciones).forEach(eq => {
              c.equipoAcciones[eq].actual = c.equipoAcciones[eq].max;
            });
            c.acciones0CHActual = c.acciones0CHMax;
            Object.keys(c.combatientesExtra).forEach(key => {
              c.combatientesExtra[key].acciones0CHActual = c.combatientesExtra[key].acciones0CHMax || 2;
            });
            c.log.push({ id: uid(), isRoundHeader: true, ronda: c.rondaActual });
            recalculateAndApplyLogEffects(c);
            save();
          }
          localStorage.removeItem("nshrpg-grid-round-sync");
        }
      }
    } catch(e) {}
    renderSidebar();
    renderMain();
  }

  document.getElementById("newCharBtn").addEventListener("click", () => {
    const name = prompt("Nombre del nuevo shinobi:", "Nuevo Shinobi");
    if(name === null) return;
    const c = newCharacter(name || "Nuevo Shinobi");
    state.characters.push(c);
    state.currentId = c.id;
    save(); render();
  });

  // === TÉCNICAS: COPIAR / EXPORT ===

  function formatTechniqueText(t, c) {
    const d = computeDerived(c);
    const ctx = formulaContext(c);
    let dmg = "—";
    try { dmg = round2(evalFormula(t.formula, ctx)); } catch(e) { dmg = "err"; }
    const cd = t.cooldown === "si" ? `CD:${t.cooldownRondas||"?"}r` : "Sin CD";
    const acc = t.consumeAccion === "si" ? "Con Acción" : "Acción Libre";
    return `*${t.nombre} / -${dmg} / ${t.costoChakra} CH / ${cd} / ${t.alcance||"—"}, ${acc}`;
  }

  function copyTechniques() {
    const c = getCurrent();
    if(!c) return;
    if(!c.tecnicas.length) { alert("No hay técnicas."); return; }
    const text = c.tecnicas.map(t => formatTechniqueText(t, c)).join("\n");
    navigator.clipboard.writeText(text).then(() => {
      const btn = document.getElementById("copyTechBtn");
      if(btn) { btn.textContent = "✓"; setTimeout(() => { btn.textContent = "📋"; }, 1500); }
    }).catch(() => {
      prompt("Copiá manualmente:", text);
    });
  }

  function exportTechniquesTXT() {
    const c = getCurrent();
    if(!c) return;
    if(!c.tecnicas.length) { alert("No hay técnicas."); return; }
    let txt = `Técnicas de ${c.nombre}\nRango: ${c.rango}\n\n`;
    c.tecnicas.forEach(t => { txt += formatTechniqueText(t, c) + "\n"; });
    const blob = new Blob([txt], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `tecnicas_${c.nombre.replace(/\s+/g, "_")}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function exportTechniquesCSV() {
    const c = getCurrent();
    if(!c) return;
    if(!c.tecnicas.length) { alert("No hay técnicas."); return; }
    const d = computeDerived(c);
    const ctx = formulaContext(c);
    let csv = "Nombre,Stat,Clasificación,Fórmula,Daño,CH,CD Rondas,Alcance,Acción,Sellos,Descripción\n";
    c.tecnicas.forEach(t => {
      let dmg = "";
      try { dmg = round2(evalFormula(t.formula, ctx)); } catch(e) { dmg = "err"; }
      const row = [
        `"${t.nombre}"`, t.statUsada, t.clasificacion,
        `"${(t.formula||"").replace(/"/g,'""')}"`, dmg, t.costoChakra,
        t.cooldownRondas || "", `"${t.alcance||""}"`,
        t.consumeAccion === "si" ? "Sí" : "No",
        t.requiereSellos === "si" ? "Sí" : "No",
        `"${(t.descripcion||"").replace(/"/g,'""')}"`
      ];
      csv += row.join(",") + "\n";
    });
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `tecnicas_${c.nombre.replace(/\s+/g, "_")}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  // === CALCULADORAS RÁPIDAS ===

  function openTechniquesInNewTab() {
    const c = getCurrent();
    if(!c) return;
    const d = computeDerived(c);
    const ctx = formulaContext(c);
    const w = window.open('', '_blank');
    if(!w) { alert("El navegador bloqueó la nueva pestaña. Permití popups para este sitio."); return; }
    const techniques = c.tecnicas.map((t, ti) => {
      let dmg = "—";
      try { dmg = round2(evalFormula(t.formula, ctx)); } catch(e) { dmg = "err"; }
      const alcance = t.alcance ? (t.alcance.trim()) : "—";
      const cdText = (t.cooldown === "si") ? `CD: ${t.cooldownRondas || "?"}r` : "Sin CD";
      const accionText = (t.consumeAccion === "si") ? "Consume Acción" : "Acción Libre";
      const sellosText = (t.requiereSellos === "si") ? "Sí" : "No";
      const classColors = { ofensiva:"#c24545", defensiva:"#4fb8a1", anticipacion:"#c9a24b", combo:"#9a6fd6", suplementario:"#3f8fd1", contraataque:"#b3432e" };
      const dotRow = t.indirecto ? `<div style="font-size:11px;color:#c9a24b;margin-top:4px;">DoT: ${t.indirecto.tipo} ${t.indirecto.dmg}${t.indirecto.modo==='porcentaje'?'%VIT':''} × ${t.indirecto.dur}acc</div>` : "";
      const cd = t.cooldown === "si" ? `CD:${t.cooldownRondas||"?"}r` : "Sin CD";
      const acc = t.consumeAccion === "si" ? "Con Acción" : "Acción Libre";
      const copyText = `*${t.nombre} / -${dmg} / ${t.costoChakra} CH / ${cd} / ${alcance}, ${acc}`;
      const escapedCopy = escapeHtml(copyText).replace(/'/g, "&#39;");
      return `
        <div style="background:#1c2430; border:1px solid #2a3441; border-radius:10px; padding:14px; margin-bottom:10px;">
          <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap; margin-bottom:6px;">
            <span style="font-family:'IBM Plex Mono',monospace; font-size:10px; font-weight:600; padding:3px 8px; border-radius:5px; background:#12171f; color:#8f9baa; border:1px solid #2a3441;">${t.statUsada}</span>
            <span style="font-size:10px; font-weight:600; padding:3px 8px; border-radius:5px; text-transform:uppercase; letter-spacing:0.05em; background:${(classColors[t.clasificacion]||"#8f9baa")}22; color:${classColors[t.clasificacion]||"#8f9baa"}; border:1px solid ${(classColors[t.clasificacion]||"#8f9baa")}44;">${t.clasificacion}</span>
            <span style="font-weight:600; font-size:15px; color:#e8ecf1;">${escapeHtml(t.nombre)}</span>
            <button onclick="copyTech(${ti})" data-ccb="${ti}" title="Copiar técnica" style="background:none;border:1px solid #2a3441;color:#8f9baa;padding:3px 8px;border-radius:5px;font-size:12px;cursor:pointer;transition:all .15s;" onmouseover="this.style.borderColor='#c9a24b';this.style.color='#e8ecf1'" onmouseout="this.style.borderColor='#2a3441';this.style.color='#8f9baa'">📋</button>
            <span style="margin-left:auto; text-align:right;"><span style="font-family:'IBM Plex Mono'; font-size:22px; font-weight:600; color:#b3432e;">-${dmg}</span><span style="font-size:11px; color:#4fa3b8; margin-left:4px;">${t.costoChakra} CH</span></span>
          </div>
          <div style="font-family:'IBM Plex Mono'; font-size:11px; color:#5c6875; background:#12171f; padding:4px 8px; border-radius:4px; display:inline-block;">${escapeHtml(t.formula || "sin fórmula")}</div>
          <div style="display:flex; gap:12px; flex-wrap:wrap; font-size:11px; color:#8f9baa; border-top:1px solid #212a35; padding-top:8px; margin-top:8px;">
            <span><strong style="color:#5c6875;">Acción:</strong> ${accionText}</span>
            <span><strong style="color:#5c6875;">Sellos:</strong> ${sellosText}</span>
            <span><strong style="color:#5c6875;">CD:</strong> ${cdText}</span>
            <span><strong style="color:#5c6875;">Alcance:</strong> ${alcance}</span>
          </div>
          ${t.descripcion ? `<div style="font-size:10px; color:#8f9baa; padding:4px 0 0 0; border-top:1px solid #212a35; margin-top:6px; font-style:italic;">${escapeHtml(t.descripcion)}</div>` : ""}
          ${dotRow}
        </div>
      `;
    }).join("");

    w.document.write(`<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8"><title>Técnicas - ${escapeHtml(c.nombre)}</title>
      <link href="https://fonts.googleapis.com/css2?family=Shippori+Mincho:wght@500;700&family=IBM+Plex+Sans:wght@400;500;600&family=IBM+Plex+Mono:wght@400;500;600&display=swap" rel="stylesheet">
      <style>
        *{box-sizing:border-box;margin:0;padding:0;}
        body{background:#0c1016;color:#e8ecf1;font-family:'IBM Plex Sans',system-ui,sans-serif;padding:32px 40px;}
        h1{font-family:'Shippori Mincho',serif;font-size:28px;font-weight:700;margin-bottom:4px;}
        .subtitle{font-size:12px;color:#5c6875;margin-bottom:24px;}
        .stats-row{display:flex;gap:12px;flex-wrap:wrap;margin-bottom:20px;padding:12px;background:#12171f;border:1px solid #2a3441;border-radius:8px;}
        .stat-pill{font-family:'IBM Plex Mono';font-size:12px;padding:4px 10px;border-radius:6px;background:#1c2430;border:1px solid #2a3441;color:#8f9baa;}
        .stat-pill strong{color:#e8ecf1;}
        @media print{body{background:#fff;color:#000;} .stat-pill{background:#eee;border:#ccc;color:#333;} .stat-pill strong{color:#000;}}
      </style></head><body>
      <h1>Técnicas de ${escapeHtml(c.nombre)}</h1>
      <div class="subtitle">Rango ${c.rango} · ${c.tecnicas.length} técnica(s) · Generado desde NSH Shinobi Calc</div>
      <div class="stats-row">
        <span class="stat-pill"><strong>NIN:</strong> ${c.stats.NIN}</span>
        <span class="stat-pill"><strong>TAI:</strong> ${c.stats.TAI}</span>
        <span class="stat-pill"><strong>GEN:</strong> ${c.stats.GEN}</span>
        <span class="stat-pill"><strong>INT:</strong> ${c.stats.INT}</span>
        <span class="stat-pill"><strong>FUE:</strong> ${c.stats.FUE}</span>
        <span class="stat-pill"><strong>AGI:</strong> ${c.stats.AGI}</span>
        <span class="stat-pill"><strong>SM:</strong> ${c.stats.SM}</span>
        <span class="stat-pill"><strong>EST:</strong> ${c.stats.ESTAMINA}</span>
        <span class="stat-pill"><strong>ARMA:</strong> ${c.stats.ARMA}</span>
        <span class="stat-pill"><strong>VIT:</strong> ${d.vit}</span>
        <span class="stat-pill"><strong>CH:</strong> ${d.chakraMax}</span>
      </div>
      ${techniques || '<div style="color:#5c6875;text-align:center;padding:40px;border:1px dashed #2a3441;border-radius:10px;">No hay técnicas creadas.</div>'}
      <div style="text-align:center;margin-top:24px;"><button onclick="window.print()" style="padding:10px 20px;border-radius:6px;border:1px solid #2a3441;background:#1c2430;color:#e8ecf1;font-size:13px;cursor:pointer;">Imprimir / Guardar PDF</button></div>
      <script>
      var _techData=${JSON.stringify(c.tecnicas.map(t => {
        let dmg="—";try{dmg=round2(evalFormula(t.formula,ctx))}catch(e){dmg="err"}
        const alc=(t.alcance||"—").trim();
        const cd=t.cooldown==="si"?"CD:"+((t.cooldownRondas||"?")+"r"):"Sin CD";
        const acc=t.consumeAccion==="si"?"Con Acción":"Acción Libre";
        return "*"+t.nombre+" / -"+dmg+" / "+t.costoChakra+" CH / "+cd+" / "+alc+", "+acc;
      }))};
      function copyTech(i){
        var txt=_techData[i]||"";
        navigator.clipboard.writeText(txt).then(function(){
          var btns=document.querySelectorAll("[data-ccb]");
          btns.forEach(function(b){if(parseInt(b.dataset.ccb)===i){b.textContent="✓";setTimeout(function(){b.textContent="📋"},1500)}});
        }).catch(function(){prompt("Copiá:",txt)});
      }
      </script>
    </body></html>`);
    w.document.close();
  }

  function openStatsInNewTab() {
    const c = getCurrent();
    if(!c) return;
    const d = computeDerived(c);
    const w = window.open('', '_blank');
    if(!w) { alert("El navegador bloqueó la nueva pestaña. Permití popups para este sitio."); return; }

    const traitBadges = TRAIT_KEYS.filter(k => c.traits && c.traits[k]).map(k => {
      const colors = { fuerte0CH:"#e09333", fuerteGenjutsu:"#d0b0ff", debilidadPotencial:"#c24545", healer:"#4fb8a1", sensor:"#4fa3b8", dependeArma:"#ff9b8a", sin0CH:"#c24345", kuchiyose:"#c9a24b", contenidoLimitado:"#8f9baa", dojutsu:"#9b59b6" };
      let label = TRAIT_LABELS[k];
      if(k === "contenidoLimitado" && c.traits.contenidoLimitadoPts > 0) label += ` (${c.traits.contenidoLimitadoPts}pts)`;
      return `<span style="display:inline-block;font-size:11px;font-weight:600;padding:3px 10px;border-radius:5px;background:${colors[k]}22;color:${colors[k]};border:1px solid ${colors[k]}44;margin:2px;">${label}</span>`;
    }).join("");

    const extremidades = Object.entries(c.extremidades).map(([k, v]) => {
      const labels = { "brazo-izq":"Brazo Izq", "brazo-der":"Brazo Der", "pierna-izq":"Pierna Izq", "pierna-der":"Pierna Der" };
      const col = v.estado === "ok" ? "#4fb8a1" : (v.estado === "inhabilitada" ? "#c9a24b" : "#c24545");
      return `<span style="font-size:11px;padding:3px 8px;border-radius:4px;background:${col}22;color:${col};border:1px solid ${col}44;">${labels[k]}: ${v.estado.toUpperCase()}${v.turnos > 0 ? ' ('+v.turnos+'t)' : ''}</span>`;
    }).join(" ");

    w.document.write(`<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8"><title>Stats - ${escapeHtml(c.nombre)}</title>
      <link href="https://fonts.googleapis.com/css2?family=Shippori+Mincho:wght@500;700&family=IBM+Plex+Sans:wght@400;500;600&family=IBM+Plex+Mono:wght@400;500;600&display=swap" rel="stylesheet">
      <style>
        *{box-sizing:border-box;margin:0;padding:0;}
        body{background:#0c1016;color:#e8ecf1;font-family:'IBM Plex Sans',system-ui,sans-serif;padding:32px 40px;}
        h1{font-family:'Shippori Mincho',serif;font-size:32px;font-weight:700;margin-bottom:4px;}
        .rank{display:inline-block;font-family:'IBM Plex Mono';font-size:12px;font-weight:600;padding:3px 10px;border-radius:6px;margin-left:10px;}
        .section-title{font-size:11px;text-transform:uppercase;letter-spacing:0.16em;color:#5c6875;margin:20px 0 10px;padding-bottom:6px;border-bottom:1px solid #212a35;}
        .stats-grid{display:grid;grid-template-columns:repeat(5,1fr);gap:10px;}
        .stat-card{background:#161d27;border:1px solid #2a3441;border-radius:10px;padding:12px;}
        .stat-card label{font-family:'IBM Plex Mono';font-size:10px;letter-spacing:0.06em;color:#8f9baa;display:block;margin-bottom:4px;}
        .stat-card .val{font-family:'IBM Plex Mono';font-size:24px;font-weight:600;color:#e8ecf1;}
        .derived-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;}
        .derived-card{background:#1c2430;border:1px solid #2a3441;border-radius:10px;padding:14px;}
        .derived-card .dl{font-size:10px;text-transform:uppercase;letter-spacing:0.1em;color:#5c6875;margin-bottom:4px;}
        .derived-card .dv{font-family:'IBM Plex Mono';font-size:22px;font-weight:600;color:#e8ecf1;}
        .derived-card .dv .unit{font-size:12px;color:#8f9baa;margin-left:2px;}
        @media print{body{background:#fff;color:#000;} .stat-card,.derived-card{background:#f5f5f5;border:#ccc;} .stat-card .val,.derived-card .dv{color:#000;}}
      </style></head><body>
      <h1>${escapeHtml(c.nombre)} <span class="rank" style="background:var(--rank-${c.rango.toLowerCase()},#8a8f98);color:#0c1016;">${c.rango}</span></h1>
      <div class="section-title">Estadísticas Base</div>
      <div class="stats-grid">
        ${Object.entries(c.stats).filter(([k]) => k !== "ACCIONES").map(([k,v]) => `<div class="stat-card"><label>${k}</label><div class="val">${v}</div></div>`).join("")}
        <div class="stat-card"><label>ACCIONES</label><div class="val">${c.stats.ACCIONES || 3}</div></div>
      </div>
      <div class="section-title">Atributos Derivados</div>
      <div class="derived-grid">
        <div class="derived-card"><div class="dl">Vitalidad</div><div class="dv">${c.vitActual || d.vit}<span class="unit">/ ${d.vit}</span></div></div>
        <div class="derived-card"><div class="dl">Chakra Máximo</div><div class="dv">${d.chakraMax}<span class="unit">CH</span></div></div>
        <div class="derived-card"><div class="dl">Velocidad</div><div class="dv">${c.velActual || d.velocidad}<span class="unit">/ ${d.velocidad}</span></div></div>
        <div class="derived-card"><div class="dl">Resistencia</div><div class="dv">${c.resistenciaManual || 0}<span class="unit">%</span></div></div>
        <div class="derived-card"><div class="dl">Reflejos</div><div class="dv">${c.reflejos || d.reflejos}<span class="unit">REF</span></div></div>
        <div class="derived-card"><div class="dl">Percepción</div><div class="dv">${c.percepcion || d.percepcion}<span class="unit">PER</span></div></div>
        <div class="derived-card"><div class="dl">Defensa Pasiva</div><div class="dv">${c.defensaPasiva || 0}<span class="unit">DEF</span></div></div>
      </div>
      ${traitBadges ? `<div class="section-title">Traits Especiales</div><div style="margin-bottom:12px;">${traitBadges}</div>` : ""}
      <div class="section-title">Extremidades</div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px;">${extremidades}</div>
      <div style="text-align:center;margin-top:24px;"><button onclick="window.print()" style="padding:10px 20px;border-radius:6px;border:1px solid #2a3441;background:#1c2430;color:#e8ecf1;font-size:13px;cursor:pointer;">Imprimir / Guardar PDF</button></div>
    </body></html>`);
    w.document.close();
  }

  function exportCombatLogTXT() {
    try {
      const c = getCurrent();
      if(!c) { alert("No hay personaje seleccionado."); return; }
      if(!c.log || c.log.length === 0) { alert("El log de combate está vacío."); return; }

      let lines = [];
      lines.push("=== LOG DE COMBATE: " + c.nombre + " (Rango " + c.rango + ") ===");
      lines.push("Fecha: " + new Date().toLocaleDateString('es-AR') + " | Ronda actual: " + (c.rondaActual === "PREPARACION" ? "PREPARACIÓN" : "RONDA " + c.rondaActual));
      lines.push("");

      if(c.enemigosCaidos && c.enemigosCaidos.length > 0) {
        lines.push("--- ENEMIGOS CAÍDOS: " + c.enemigosCaidos.map(e => e.nombre + " (R" + (e.ronda||"?") + ")").join(", ") + " ---");
        lines.push("");
      }

      c.log.forEach(item => {
        if(item.isRoundHeader) {
          lines.push("--- " + (item.ronda === "PREPARACION" ? "Fase: PREPARACIÓN" : "RONDA " + item.ronda) + " ---");
        } else {
          let entry = item.usuario + " usó " + item.habilidad + " (CH: -" + (item.costeCh || 0);

          if(item.targetDmg && Object.keys(item.targetDmg).length > 0) {
            entry += " | Daño: " + Object.entries(item.targetDmg).map(([n,v]) => n + ": " + v).join(", ");
          } else if(item.targets && item.targets.length > 0 && item.danoCausado > 0) {
            entry += " | Daño: " + item.danoCausado + " (a todos)";
          }
          if(item.curacion > 0) entry += " | Curación: +" + item.curacion;
          if(item.cdRondas > 0) entry += " | CD: " + item.cdRondas + "r";
          if(item.pendingDoTs && item.pendingDoTs.length > 0) {
            entry += " | DoT: " + item.pendingDoTs.map(d => d.tipo + " " + d.dmg + "/t×" + d.dur).join(", ");
          }
          if(item.dotTicks && item.dotTicks.length > 0) {
            entry += " | Ticks: " + item.dotTicks.map(t => t.target + " -" + t.dmg + " (" + t.tipo + ")").join(", ");
          }
          if(c.enemigosCaidos && item.targetDmg) {
            const fallen = c.enemigosCaidos.filter(e => e.ronda === item.ronda && item.targetDmg[e.nombre] !== undefined);
            if(fallen.length > 0) entry += " | CAÍDO: " + fallen.map(e => e.nombre).join(", ");
          }
          if(item.comentario) entry += " (" + item.comentario + ")";
          entry += ")";
          lines.push(entry);
        }
      });

      lines.push("");
      lines.push("=== ESTADO FINAL ===");
      const eq1 = c.equipoAcciones && c.equipoAcciones["1"] ? c.equipoAcciones["1"].actual + "/" + c.equipoAcciones["1"].max : "?";
      const eq2 = c.equipoAcciones && c.equipoAcciones["2"] ? c.equipoAcciones["2"].actual + "/" + c.equipoAcciones["2"].max : "?";
      lines.push("VIT: " + (c.vitActual || 0) + " | CH: " + (c.chakraActual || 0) + " | ACC Eq1: " + eq1 + " | ACC Eq2: " + eq2);

      const blob = new Blob([lines.join("\n")], { type: "text/plain;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "log_combate_" + c.nombre.replace(/\s+/g, "_") + ".txt";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch(e) {
      console.error("Error al exportar TXT:", e);
      alert("Error al generar el archivo de texto: " + e.message);
    }
  }

  load();
  render();

  // Expose functions for grid.js cross-file access
  window._nshRecalc = recalculateAndApplyLogEffects;
  window._nshSave = save;
  window._nshRender = render;
  window._nshGetChar = getCurrent;
})();
