/* =========================================================
   Rutinas de gimnasio — app sin backend (localStorage)
   ========================================================= */
(function () {
  'use strict';

  /* ---------------- utilidades ---------------- */
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const DIAS = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'];
  const CORTO = { lunes: 'Lun', martes: 'Mar', miercoles: 'Mié', jueves: 'Jue', viernes: 'Vie', sabado: 'Sáb', domingo: 'Dom' };
  const LARGO = { lunes: 'Lunes', martes: 'Martes', miercoles: 'Miércoles', jueves: 'Jueves', viernes: 'Viernes', sabado: 'Sábado', domingo: 'Domingo' };
  const LABORABLES = ['lunes', 'martes', 'miercoles', 'jueves', 'viernes'];
  const DESCANSO = ['sabado', 'domingo'];
  const K_USUARIO = 'gimnasio.usuario';
  const K_RUTINAS = 'gimnasio.rutinas.v1';
  const APP_VERSION = 'v9';
  const kDatos = (u) => 'gimnasio.datos.' + u;
  // Nombres de ids retirados del catálogo, para mostrar historial viejo sin romper
  const NOMBRES_VIEJOS = {
    'press-pecho-maquina': 'Press de pecho en máquina',
    'press-inclinado-maquina': 'Press inclinado en máquina',
    'press-hombro-maquina': 'Press de hombro en máquina',
    'adductores': 'Aductores en máquina',
    'abductores': 'Abductores en máquina',
    'elevacion-piernas-suelo': 'Elevación de piernas tumbado en el suelo'
  };
  // Títulos de cada día antes de la rutina v9: las sesiones viejas guardan su tipo real
  // aunque el día haya cambiado de enfoque en la rutina nueva.
  const TITULOS_VIEJOS = {
    andres: {
      lunes: 'tren superior',
      martes: 'tren inferior',
      miercoles: 'abdomen y complemento',
      jueves: 'tren superior: espalda, hombros y brazos',
      viernes: 'glúteos'
    },
    faylith: {
      lunes: 'glúteos y femorales',
      martes: 'tren superior',
      miercoles: 'abdomen y bíceps',
      jueves: 'cuádriceps',
      viernes: 'glúteos'
    }
  };

  const fmt = (n) => {
    if (n === '' || n === null || n === undefined || isNaN(n)) return '';
    const v = Math.round(Number(n) * 100) / 100;
    return String(v).replace('.', ',');
  };
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fechaISO = (d) => {
    const x = new Date(d);
    return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0');
  };
  const hoyISO = () => fechaISO(new Date());
  const fechaLarga = (iso) => {
    const [y, m, d] = iso.split('-').map(Number);
    const f = new Date(y, m - 1, d);
    return f.toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });
  };
  const fechaCorta = (iso) => {
    const [, m, d] = iso.split('-').map(Number);
    return d + '/' + m;
  };

  /* ---------------- estado ---------------- */
  let rutinas = null;
  let usuario = null;
  let datos = null;
  let vista = 'dia';
  let diaSel = null;
  let ejSel = null;
  let refrescarVista = () => {};

  /* ---------------- almacenamiento ---------------- */
  function migrarDatos(d) {
    if (!d.sesiones) d.sesiones = {};
    if (!d.prog) d.prog = {};
    if (!d.ajustes) d.ajustes = { incremento: rutinas.config.incremento, descargaSemanas: rutinas.config.descargaSemanas };
    Object.keys(d.sesiones).forEach((f) => {
      const s = d.sesiones[f];
      if (!s || !s.ejercicios) return;
      if (!s.titulo) {
        const u = s.usuario || usuario;
        const info = rutinas.usuarios[u] && rutinas.usuarios[u].dias[s.dia];
        s.titulo = (TITULOS_VIEJOS[u] && TITULOS_VIEJOS[u][s.dia]) || (info && info.titulo) || '';
      }
    });
    d.v = 2;
    return d;
  }
  function cargarDatos(u) {
    try {
      const raw = localStorage.getItem(kDatos(u));
      if (raw) return migrarDatos(JSON.parse(raw));
    } catch (e) { /* datos corruptos: se empieza de cero */ }
    return { v: 2, sesiones: {}, prog: {}, ajustes: { incremento: rutinas.config.incremento, descargaSemanas: rutinas.config.descargaSemanas } };
  }
  function guardar() {
    if (!usuario || !datos) return;
    try { localStorage.setItem(kDatos(usuario), JSON.stringify(datos)); }
    catch (e) { toast('No se pudo guardar: almacenamiento lleno'); }
  }

  async function cargarRutinas() {
    try {
      const r = await (await fetch('rutinas.json', { cache: 'no-cache' })).json();
      localStorage.setItem(K_RUTINAS, JSON.stringify(r));
      return r;
    } catch (e) {
      const cache = localStorage.getItem(K_RUTINAS);
      if (cache) return JSON.parse(cache);
      throw e;
    }
  }

  /* ---------------- reglas de rutina ---------------- */
  function repsSpec(texto) {
    const t = String(texto || '').trim();
    const nums = (t.match(/\d+/g) || []).map(Number);
    let min = nums[0] || 0;
    let max = nums.length > 1 ? nums[1] : min;
    if (max < min) max = min;
    const unidad = /\d\s*s\b/i.test(t) && !/min/i.test(t) ? 'seg' : 'rep';
    let por = null;
    if (/por pierna/i.test(t)) por = 'pierna';
    else if (/por lado/i.test(t)) por = 'lado';
    return { min, max, unidad, por, texto: t };
  }

  function descansoSeg(texto) {
    const t = String(texto || '');
    const nums = (t.match(/\d+/g) || []).map(Number);
    if (!nums.length) return 90;
    if (/min/i.test(t)) return (nums.length > 1 ? nums[1] : nums[0]) * 60;
    return nums.length > 1 ? nums[1] : nums[0];
  }

  function cfg() {
    return Object.assign({}, rutinas.config, (datos && datos.ajustes) || {});
  }

  function redondearPeso(kg) {
    return Math.round(kg * 100) / 100;
  }

  function ejerciciosDelDia(dia) {
    const u = rutinas.usuarios[usuario];
    const d = u && u.dias[dia];
    return d ? d.ejercicios : null;
  }

  function listaEjerciciosUnicos() {
    const out = [];
    const seen = {};
    LABORABLES.forEach((dia) => {
      const lista = ejerciciosDelDia(dia) || [];
      lista.forEach((it) => { if (!seen[it.ej]) { seen[it.ej] = 1; out.push({ id: it.ej, nombre: (it.nombre || rutinas.ejercicios[it.ej].nombre) }); } });
    });
    return out;
  }

  /* ---------------- sesiones ---------------- */
  function fechaParaDia(dia) {
    // Siempre la semana calendario actual, de lunes a domingo
    const hoy = new Date();
    const dows = { domingo: 0, lunes: 1, martes: 2, miercoles: 3, jueves: 4, viernes: 5, sabado: 6 };
    const desdeLunes = (hoy.getDay() - 1 + 7) % 7;
    const lunes = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - desdeLunes);
    const idx = (dows[dia] - 1 + 7) % 7;
    const f = new Date(lunes.getFullYear(), lunes.getMonth(), lunes.getDate() + idx);
    return fechaISO(f);
  }

  function esFuturo(fecha) { return fecha > hoyISO(); }

  // Lunes de la semana a la que pertenece la fecha (para contar semanas entrenadas)
  function claveSemana(fecha) {
    const f = new Date(fecha.slice(0, 4), fecha.slice(5, 7) - 1, fecha.slice(8, 10));
    const desdeLunes = (f.getDay() - 1 + 7) % 7;
    return fechaISO(new Date(f.getFullYear(), f.getMonth(), f.getDate() - desdeLunes));
  }

  function nuevaSerie(it) {
    const spec = repsSpec(it.reps);
    const p = datos.prog[it.ej];
    const pesoBase = p && p.prox ? p.prox.peso : p && p.peso ? p.peso : '';
    const repsBase = p && p.prox ? p.prox.reps : spec.min;
    return { peso: pesoBase, reps: repsBase, ok: false };
  }

  function nuevoEstadoEjercicio(it) {
    return {
      series: Array.from({ length: it.series }, () => nuevaSerie(it)),
      tecnica: true,
      abierto: false,
      completo: false,
      sugerencia: null
    };
  }

  function asegurarSesion(fecha, dia) {
    const lista = ejerciciosDelDia(dia) || [];
    const infoDia = rutinas.usuarios[usuario] && rutinas.usuarios[usuario].dias[dia];
    const tituloDia = infoDia ? infoDia.titulo : '';
    let s = datos.sesiones[fecha];
    if (s && s.dia === dia && s.usuario === usuario && s.ejercicios) {
      // La rutina pudo cambiar: agrega ejercicios y series que falten sin tocar lo ya cargado.
      if (!s.titulo) s.titulo = tituloDia;
      lista.forEach((it) => {
        const est = s.ejercicios[it.ej];
        if (!est) {
          s.ejercicios[it.ej] = nuevoEstadoEjercicio(it);
          return;
        }
        if (!Array.isArray(est.series)) est.series = [];
        if (est.series.length < it.series) {
          while (est.series.length < it.series) est.series.push(nuevaSerie(it));
          // La rutina ahora pide más series: hay que marcar las nuevas antes de darlo por completo.
          if (est.completo) { est.completo = false; est.sugerencia = null; }
        }
      });
      return s;
    }
    s = { fecha, dia, usuario, titulo: tituloDia, vacia: true, ejercicios: {} };
    lista.forEach((it) => { s.ejercicios[it.ej] = nuevoEstadoEjercicio(it); });
    datos.sesiones[fecha] = s;
    return s;
  }

  function sesionActual() {
    if (!diaSel || DESCANSO.indexOf(diaSel) >= 0) return null;
    return asegurarSesion(fechaParaDia(diaSel), diaSel);
  }

  /* ---------------- progresión ---------------- */
  function estadoProg(ejId) {
    if (!datos.prog[ejId]) datos.prog[ejId] = { peso: 0, semanas: 0, semanaClave: null, prox: null, maxReps: 0, enDescarga: false };
    const p = datos.prog[ejId];
    // Dato guardado de versiones anteriores: se conserva y se adapta a la lógica nueva
    if (p.semanas === undefined) p.semanas = p.semanasTope || 0;
    if (p.semanaClave === undefined) p.semanaClave = null;
    if (p.enDescarga === undefined) p.enDescarga = !!(p.prox && p.prox.tipo === 'descarga');
    return p;
  }

  function calcularSugerencia(item, estado, fecha) {
    const spec = repsSpec(item.reps);
    const series = estado.series;
    const hechas = series.filter((s) => s.ok);
    if (hechas.length !== series.length || !series.length) return null;

    const pesos = hechas.map((s) => Number(s.peso)).filter((n) => !isNaN(n) && n > 0);
    const reps = hechas.map((s) => Number(s.reps)).filter((n) => !isNaN(n));
    if (!pesos.length || !reps.length) return null;

    const peso = pesos.reduce((a, b) => a + b, 0) / pesos.length;
    const minReps = Math.min.apply(null, reps);
    const maxReps = Math.max.apply(null, reps);
    // Sube solo si TODAS las series llegaron al tope (se compara con el mínimo de reps)
    const enTope = minReps >= spec.max && estado.tecnica !== false;
    const c = cfg();
    const p = estadoProg(item.ej);
    const clave = claveSemana(fecha || hoyISO());
    if (p.enDescarga && p.semanaDescarga === undefined) p.semanaDescarga = clave;

    // La semana de descarga no manda el peso base de la siguiente: se vuelve al de antes
    if (p.enDescarga) {
      const base = p.pesoAntesDescarga || p.peso;
      let s;
      if (clave === p.semanaDescarga) {
        // Misma semana: solo se reconfirma la descarga
        s = { tipo: 'descarga', peso: redondearPeso(base * 0.6), reps: spec.min, semanas: 0 };
      } else {
        s = { tipo: 'vuelta', peso: redondearPeso(base), reps: spec.min, minReps };
        p.enDescarga = false;
        p.peso = s.peso;
        p.semanas = 1;
        p.semanaClave = clave;
      }
      p.prox = s;
      estado.sugerencia = s;
      return s;
    }

    p.peso = redondearPeso(peso);
    p.maxReps = maxReps;

    // Semanas entrenadas desde la última descarga (cada N), sin depender de llegar al tope
    if (p.semanaClave !== clave) {
      p.semanas = (p.semanas || 0) + 1;
      p.semanaClave = clave;
    }

    let s;
    if (p.semanas >= c.descargaSemanas) {
      s = { tipo: 'descarga', peso: redondearPeso(peso * 0.6), reps: spec.min, semanas: p.semanas };
      p.semanas = 0;
      p.enDescarga = true;
      p.semanaDescarga = clave;
      p.pesoAntesDescarga = redondearPeso(peso);
    } else if (enTope) {
      s = { tipo: 'subida', peso: redondearPeso(peso + c.incremento), reps: spec.min, semanas: p.semanas };
    } else {
      // Mantiene el peso y pide una rep más sobre la serie más baja
      s = { tipo: 'mantener', peso: redondearPeso(peso), reps: Math.min(spec.max, minReps + 1), minReps, semanas: p.semanas };
    }
    p.prox = s;
    estado.sugerencia = s;
    return s;
  }

  function textoSugerencia(s, item) {
    if (!s) return '';
    const inc = fmt(cfg().incremento);
    if (s.tipo === 'subida') {
      return 'Todas las series llegaron al tope con buena técnica → la próxima semana subes a <b>' + fmt(s.peso) + ' kg × ' + s.reps + '</b> (menor aumento: ' + inc + ' kg).';
    }
    if (s.tipo === 'mantener') {
      return 'Todavía no llegas al tope en todas las series → mantienes <b>' + fmt(s.peso) + ' kg</b> y la próxima semana apuntas a <b>' + s.reps + ' reps</b> (una más que tu serie más baja).';
    }
    if (s.tipo === 'vuelta') {
      return 'Terminó la semana de descarga → la próxima semana vuelves a <b>' + fmt(s.peso) + ' kg × ' + s.reps + '</b> (el peso de la descarga no se tomó como base).';
    }
    return 'Llevas ' + (cfg().descargaSemanas) + ' semanas entrenadas desde la última descarga: toca <b>semana de descarga</b> → baja a <b>' + fmt(s.peso) + ' kg × ' + s.reps + '</b> y retomas la subida después.';
  }

  /* ---------------- animación de imágenes ---------------- */
  let observador = null;
  function prepararAnimaciones(raiz) {
    if (!observador) {
      observador = new IntersectionObserver((entradas) => {
        entradas.forEach((en) => {
          const el = en.target;
          if (en.isIntersecting) {
            if (el.dataset.pausado !== '1' && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) el.classList.add('animando');
          } else el.classList.remove('animando');
        });
      }, { rootMargin: '60px' });
    }
    $$('.thumb, .anim', raiz).forEach((el) => {
      if (el.dataset.listo) return;
      el.dataset.listo = '1';
      observador.observe(el);
    });
  }

  function pararAnimacion(btn) {
    const cont = btn.closest('.anim');
    const activo = cont.classList.contains('animando');
    cont.dataset.pausado = activo ? '1' : '0';
    cont.classList.toggle('animando', !activo);
    btn.textContent = activo ? '▶ Animar' : '⏸ Pausar';
  }

  /* ---------------- toast ---------------- */
  let toastTimer = null;
  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, 2600);
  }

  /* ---------------- temporizador ---------------- */
  const temp = { modo: 'descanso', total: 0, restante: 0, corriendo: false, id: null };

  function pintarTemporizador() {
    const bar = $('#temp-barra');
    const t = temp.modo === 'plancha' ? temp.total - temp.restante : temp.restante;
    const m = Math.floor(Math.max(0, t) / 60), s = Math.max(0, t) % 60;
    $('#temp-tiempo').textContent = m + ':' + String(s).padStart(2, '0');
    $('#temp-modo').textContent = temp.modo === 'plancha' ? 'Plancha' : 'Descanso';
    bar.style.width = (temp.total ? Math.max(0, Math.min(100, (temp.restante / temp.total) * 100)) : 0) + '%';
    $('#temp-nota').textContent = temp.modo === 'plancha' ? 'aguanta hasta el final' : 'empieza la próxima serie';
    $('#temp-pausa').textContent = temp.corriendo ? 'Pausa' : 'Seguir';
    $('#timer-dot').hidden = !temp.corriendo;
  }

  function tic() {
    if (!temp.corriendo) return;
    temp.restante -= 1;
    if (temp.restante <= 0) {
      temp.restante = 0;
      temp.corriendo = false;
      clearInterval(temp.id);
      temp.id = null;
      const el = $('#temporizador');
      el.classList.add('terminado');
      beep();
      if (navigator.vibrate) navigator.vibrate([180, 90, 180]);
      toast(temp.modo === 'plancha' ? '¡Plancha terminada!' : '¡Descanso terminado!');
      setTimeout(() => el.classList.remove('terminado'), 1200);
    }
    pintarTemporizador();
  }

  function iniciarTemporizador(modo, seg) {
    const el = $('#temporizador');
    el.hidden = false;
    el.classList.toggle('plancha', modo === 'plancha');
    temp.modo = modo;
    temp.total = Math.max(5, Math.round(seg));
    temp.restante = temp.total;
    temp.corriendo = true;
    clearInterval(temp.id);
    temp.id = setInterval(tic, 1000);
    pintarTemporizador();
  }

  function ajustarTemp(delta) {
    if (temp.modo === 'plancha') {
      temp.total = Math.max(5, temp.total + delta);
      temp.restante = Math.min(temp.total, Math.max(0, temp.restante + delta));
    } else {
      temp.restante = Math.max(0, temp.restante + delta);
      if (temp.restante > temp.total) temp.total = temp.restante;
    }
    pintarTemporizador();
  }

  function cerrarTemporizador() {
    clearInterval(temp.id);
    temp.id = null;
    temp.corriendo = false;
    $('#temporizador').hidden = true;
    $('#timer-dot').hidden = true;
  }

  function beep() {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const ctx = new AC();
      const osc = ctx.createOscillator(), gain = ctx.createGain();
      osc.type = 'sine'; osc.frequency.value = 880;
      gain.gain.setValueAtTime(0.0001, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.9);
      osc.connect(gain).connect(ctx.destination);
      osc.start(); osc.stop(ctx.currentTime + 0.95);
      setTimeout(() => ctx.close(), 1200);
    } catch (e) { /* sin audio */ }
  }

  /* ---------------- cabecera y barra de días ---------------- */
  function pintarCabecera() {
    const nombre = rutinas.usuarios[usuario].nombre;
    $('#usuario-nombre').textContent = nombre;
    $('#usuario-inicial').textContent = nombre.charAt(0).toUpperCase();
    document.body.dataset.usuario = usuario;
    const dia = diaSel;
    $('#dia-titulo').textContent = LARGO[dia];
    const d = rutinas.usuarios[usuario].dias[dia];
    $('#dia-subtitulo').textContent = DESCANSO.indexOf(dia) >= 0 ? 'descanso' : d ? d.titulo : '';
  }

  function pintarDias() {
    const nav = $('#barra-dias');
    nav.innerHTML = LABORABLES.concat(['sabado', 'domingo']).map((dia) => {
      const esDescanso = DESCANSO.indexOf(dia) >= 0;
      const fecha = fechaParaDia(dia);
      let estado = '';
      if (!esDescanso) {
        const lista = ejerciciosDelDia(dia) || [];
        const s = datos.sesiones[fecha];
        if (s && s.usuario === usuario) {
          // Cuenta solo los ejercicios de la rutina actual de ese día.
          const tot = lista.length;
          const ok = lista.filter((it) => s.ejercicios[it.ej] && s.ejercicios[it.ej].completo).length;
          estado = ok ? ok + '/' + tot : '—';
        } else estado = '—';
      } else estado = '—';
      const esHoy = fecha === hoyISO();
      return '<button type="button" class="dia-chip' + (dia === diaSel ? ' activo' : '') + (esDescanso ? ' descanso' : '') + (esHoy ? ' hoy' : '') + '" data-dia="' + dia + '" title="' + esc(fechaLarga(fecha)) + '">' +
        '<b>' + CORTO[dia] + '</b><span class="dia-num">' + Number(fecha.slice(8, 10)) + '</span><span class="dia-estado">' + (esDescanso ? 'desc' : estado) + '</span></button>';
    }).join('');
  }

  /* ---------------- vista: día ---------------- */
  function htmlResumen(sesion, lista) {
    let tot = 0, hechas = 0, completos = 0;
    lista.forEach((it) => {
      const e = sesion.ejercicios[it.ej];
      tot += it.series;
      hechas += e.series.filter((s) => s.ok).length;
      if (e.completo) completos++;
    });
    const pct = tot ? Math.round((hechas / tot) * 100) : 0;
    return '<section class="resumen-dia">' +
      '<div class="resumen-cab">' +
        '<div class="resumen-info">' +
          '<span class="eyebrow">Resumen de hoy</span>' +
          '<div class="resumen-titulo"><b data-res-completos>' + completos + ' de ' + lista.length + '</b><span>ejercicios</span></div>' +
          '<div class="resumen-sub" data-res-series>' + hechas + ' de ' + tot + ' series · ' + fechaLarga(sesion.fecha) + '</div>' +
        '</div>' +
        '<div class="resumen-aro" style="--p:' + pct + '"><span><b data-res-pct>' + pct + '</b><small>%</small></span></div>' +
      '</div>' +
      '<div class="progreso-grande"><i style="width:' + pct + '%"></i></div>' +
      '<div class="rapidos">' +
        '<span class="rapidos-tit">Descanso rápido</span>' +
        '<div class="rapidos-chips">' +
          [60, 90, 120, 180].map((s) => {
            const m = Math.floor(s / 60), r = s % 60;
            return '<button type="button" data-temp="' + s + '">' + m + ':' + String(r).padStart(2, '0') + '</button>';
          }).join('') +
        '</div>' +
        '<button class="btn-plancha" type="button" data-plancha="45">⏱ Plancha · 45 s</button>' +
      '</div>' +
      '</section>';
  }

  function htmlEjercicio(item, sesion) {
    const e = rutinas.ejercicios[item.ej];
    const spec = repsSpec(item.reps);
    const est = sesion.ejercicios[item.ej];
    const nombre = item.nombre || e.nombre;
    const hechas = est.series.filter((s) => s.ok).length;
    const pct = item.series ? Math.round((hechas / item.series) * 100) : 0;
    const img0 = 'img/ex/' + e.db + '_0.webp';
    const img1 = 'img/ex/' + e.db + '_1.webp';
    const alt = item.alt || e.alt;
    const porMancuerna = e.pesoPor === 'mancuerna';
    const desc = item.series + ' × ' + item.reps + ' · descanso ' + item.descanso + (porMancuerna ? ' · peso por mancuerna' : '');
    const futuro = esFuturo(sesion.fecha);
    const dis = futuro ? ' disabled' : '';

    let cuerpo = '';
    cuerpo += '<div class="anim" data-anim="' + esc(item.ej) + '">' +
      '<img class="f1" src="' + img0 + '" alt="Posición inicial de ' + esc(nombre) + '" loading="lazy">' +
      '<img class="f2" src="' + img1 + '" alt="Posición final de ' + esc(nombre) + '" loading="lazy">' +
      '<div class="anim-barra"><button class="anim-btn" type="button" data-anim-btn>⏸ Pausar</button>' +
      '<button class="anim-btn" type="button" data-temp-ej>⏱ Descanso ' + esc(item.descanso) + '</button></div>' +
      '</div>';

    if (futuro) cuerpo += '<p class="nota-aviso">ℹ <span>Día futuro: puedes ver la rutina, pero todavía no puedes registrar.</span></p>';

    if (e.destacada) cuerpo += '<p class="nota-especial">⚠ ' + esc(e.nota) + '</p>';
    if (e.nota) cuerpo += '<p class="nota-tec"><b>Técnica:</b> ' + esc(e.nota) + (e.notaExtra ? ' ' + esc(e.notaExtra) : '') + '</p>';
    if (e.aviso) cuerpo += '<p class="nota-aviso">ℹ <span>' + esc(e.aviso) + '</span></p>';

    if (alt) {
      cuerpo += '<button class="btn-alt" type="button" data-alt>Ver alternativa</button>' +
        '<div class="alt-contenido" hidden><b>Alternativa:</b> ' + esc(alt) + '</div>';
    }

    cuerpo += '<div class="seccion-titulo">Series · ' + (porMancuerna ? 'peso por mancuerna y reps reales' : 'peso y reps reales') + '</div><div class="series">';
    est.series.forEach((s, i) => {
      cuerpo += '<div class="serie' + (s.ok ? ' ok' : '') + '" data-serie="' + i + '">' +
        '<div class="serie-n">' + (i + 1) + '</div>' +
        '<label class="campo"><input type="number" inputmode="decimal" step="any" min="0" data-campo="peso" data-i="' + i + '"' + dis + ' value="' + (s.peso === '' || s.peso == null || isNaN(Number(s.peso)) ? '' : Number(s.peso)) + '" placeholder="' + (porMancuerna ? 'peso c/u' : 'peso') + '"><span>kg</span></label>' +
        '<label class="campo"><input type="number" inputmode="numeric" step="1" min="0" data-campo="reps" data-i="' + i + '"' + dis + ' value="' + (s.reps === '' || s.reps == null || isNaN(Number(s.reps)) ? '' : Number(s.reps)) + '" placeholder="reps"><span>' + (spec.unidad === 'seg' ? 's' : 'reps') + '</span></label>' +
        '<button class="check-serie' + (s.ok ? ' ok' : '') + '" type="button" data-check="' + i + '"' + dis + ' aria-pressed="' + (s.ok ? 'true' : 'false') + '" aria-label="Marcar serie ' + (i + 1) + ' como hecha">✓</button>' +
        '</div>';
    });
    cuerpo += '</div>';

    cuerpo += '<div class="ex-acciones">' +
      '<button class="btn ' + (est.completo ? 'btn-ok' : 'btn-primario') + '" type="button" data-completo' + dis + '>' + (est.completo ? '✓ Ejercicio hecho' : 'Marcar completo') + '</button>' +
      '<button class="btn" type="button" data-temp-ej2>⏱ Descanso</button>' +
      '</div>';

    if (est.tecnica === undefined) est.tecnica = true;
    cuerpo += '<label class="tecnica-fila"' + '>' +
      '<input type="checkbox" data-tecnica style="width:22px;height:22px;accent-color:var(--ok)"' + (est.tecnica ? ' checked' : '') + dis + '> ' +
      '<span>La técnica estuvo bien en todas las series</span></label>';

    if (est.sugerencia) cuerpo += '<div class="sugerencia' + (est.sugerencia.tipo === 'descarga' ? ' descarga' : '') + '">📈 ' + textoSugerencia(est.sugerencia, item) + '</div>';

    return '<article class="ex' + (est.abierto ? ' abierto' : '') + (est.completo ? ' completo' : '') + '" data-ej="' + esc(item.ej) + '">' +
      '<button class="ex-cabecera" type="button" data-abrir>' +
      '<span class="thumb"><img class="f1" src="' + img0 + '" alt="" loading="lazy"><img class="f2" src="' + img1 + '" alt="" loading="lazy"></span>' +
      '<span class="ex-info">' +
      '<span class="ex-nombre">' + esc(nombre) + '</span>' +
      '<span class="ex-meta"><span class="badge">' + esc(e.musculo) + '</span><span>' + esc(desc) + '</span></span>' +
      '<span class="ex-progreso"><i style="width:' + pct + '%"></i></span>' +
      '</span>' +
      '<span class="chev"><svg viewBox="0 0 24 24" width="20" height="20"><path d="M7 10l5 5 5-5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg></span>' +
      '</button>' +
      '<div class="ex-cuerpo">' + cuerpo + '</div>' +
      '</article>';
  }

  function pintarDia() {
    const cont = $('#vista');
    const dia = diaSel;
    pintarCabecera();
    pintarDias();

    if (DESCANSO.indexOf(dia) >= 0) {
      const esHoy = fechaParaDia(dia) === hoyISO();
      cont.innerHTML = '<div class="descanso-vista">' +
        '<svg viewBox="0 0 64 64" width="76" height="76"><path d="M14 40c6-10 12-14 18-14s12 4 18 14" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round"/><circle cx="32" cy="16" r="7"/><path d="M8 48h48" stroke="currentColor" stroke-width="4" stroke-linecap="round"/></svg>' +
        '<h2>Descanso</h2><p>' + (esHoy ? 'Hoy no toca entrenar.' : 'Este día es de descanso.') + ' Recupera: duerme bien, hidrátate y come proteína.</p>' +
        '<p style="color:var(--txt-3)">Puedes mirar tu progreso o el historial abajo.</p></div>';
      return;
    }

    const lista = ejerciciosDelDia(dia);
    const fecha = fechaParaDia(dia);
    const sesion = asegurarSesion(fecha, dia);
    if (!lista || !lista.length) { cont.innerHTML = '<div class="vacio"><h2>Sin rutina cargada</h2></div>'; return; }

    cont.innerHTML = htmlResumen(sesion, lista) +
      '<div class="seccion-titulo">Ejercicios de ' + LARGO[dia].toLowerCase() + '</div>' +
      lista.map((it) => htmlEjercicio(it, sesion)).join('');
    guardar();
    prepararAnimaciones(cont);
    refrescarVista = pintarDia;
  }

  function actualizarProgresoDia() {
    const sesion = sesionActual();
    if (!sesion) return;
    const lista = ejerciciosDelDia(diaSel) || [];
    let tot = 0, hechas = 0, completos = 0;
    lista.forEach((it) => {
      const e = sesion.ejercicios[it.ej];
      tot += it.series;
      const h = e.series.filter((s) => s.ok).length;
      hechas += h;
      if (e.completo) completos++;
      const card = $('.ex[data-ej="' + it.ej + '"]');
      if (card) {
        const barra = card.querySelector('.ex-progreso i');
        if (barra) barra.style.width = Math.round((h / it.series) * 100) + '%';
        card.classList.toggle('completo', e.completo);
        const btn = card.querySelector('[data-completo]');
        if (btn) { btn.textContent = e.completo ? '✓ Ejercicio hecho' : 'Marcar completo'; btn.classList.toggle('btn-ok', e.completo); btn.classList.toggle('btn-primario', !e.completo); }
      }
    });
    const resumen = $('.resumen-dia');
    if (resumen) {
      const pct = tot ? Math.round((hechas / tot) * 100) : 0;
      const aro = resumen.querySelector('.resumen-aro');
      if (aro) aro.style.setProperty('--p', pct);
      const pctEl = resumen.querySelector('[data-res-pct]');
      if (pctEl) pctEl.textContent = pct;
      const compEl = resumen.querySelector('[data-res-completos]');
      if (compEl) compEl.textContent = completos + ' de ' + lista.length;
      const serEl = resumen.querySelector('[data-res-series]');
      if (serEl) serEl.textContent = hechas + ' de ' + tot + ' series · ' + fechaLarga(sesion.fecha);
      const barra = resumen.querySelector('.progreso-grande i');
      if (barra) barra.style.width = pct + '%';
    }
    pintarDias();
  }

  /* ---------------- vista: progreso ---------------- */
  function puntosHistorial(ejId) {
    const fechas = Object.keys(datos.sesiones).sort();
    const out = [];
    fechas.forEach((f) => {
      const s = datos.sesiones[f];
      if (s.usuario !== usuario) return;
      const e = s.ejercicios[ejId];
      if (!e) return;
      const ok = e.series.filter((x) => x.ok);
      if (!ok.length) return;
      const pesos = ok.map((x) => Number(x.peso)).filter((n) => n > 0);
      const reps = ok.map((x) => Number(x.reps)).filter((n) => !isNaN(n));
      out.push({
        fecha: f,
        peso: pesos.length ? Math.max.apply(null, pesos) : 0,
        reps: reps.length ? Math.max.apply(null, reps) : 0,
        hechas: ok.length,
        total: e.series.length
      });
    });
    return out;
  }

  function graficaSVG(pts) {
    const W = 600, H = 220, pl = 40, pr = 40, pt = 16, pb = 30;
    const iw = W - pl - pr, ih = H - pt - pb;
    const pesos = pts.map((p) => p.peso), reps = pts.map((p) => p.reps);
    const escala = (arr) => {
      let mn = Math.min.apply(null, arr), mx = Math.max.apply(null, arr);
      if (arr.length === 1 || mn === mx) {
        const delta = Math.max(1, Math.abs(mx) * 0.15);
        return [Math.max(0, mn - delta), mx + delta];
      }
      const pad = (mx - mn) * 0.18;
      return [Math.max(0, mn - pad), mx + pad];
    };
    const [p0, p1] = escala(pesos);
    const [r0, r1] = escala(reps);
    const X = (i) => pl + (pts.length === 1 ? iw / 2 : (i / (pts.length - 1)) * iw);
    const Yp = (v) => pt + ih - ((v - p0) / (p1 - p0)) * ih;
    const Yr = (v) => pt + ih - ((v - r0) / (r1 - r0)) * ih;
    let g = '';
    for (let i = 0; i <= 3; i++) {
      const y = pt + (ih / 3) * i;
      g += '<line x1="' + pl + '" y1="' + y + '" x2="' + (W - pr) + '" y2="' + y + '" stroke="var(--line)" stroke-width="1"/>';
      g += '<text x="' + (pl - 6) + '" y="' + (y + 4) + '" text-anchor="end" fill="var(--acc)" font-size="11">' + fmt(Math.round((p1 - ((p1 - p0) / 3) * i) * 10) / 10) + '</text>';
      g += '<text x="' + (W - pr + 6) + '" y="' + (y + 4) + '" text-anchor="start" fill="var(--ok)" font-size="11">' + fmt(Math.round((r1 - ((r1 - r0) / 3) * i) * 10) / 10) + '</text>';
    }
    const pathP = pts.map((p, i) => (i ? 'L' : 'M') + X(i) + ' ' + Yp(p.peso)).join(' ');
    const pathR = pts.map((p, i) => (i ? 'L' : 'M') + X(i) + ' ' + Yr(p.reps)).join(' ');
    let dots = '';
    pts.forEach((p, i) => {
      dots += '<circle cx="' + X(i) + '" cy="' + Yp(p.peso) + '" r="4" fill="var(--acc)" stroke="var(--bg)" stroke-width="2"/>';
      dots += '<circle cx="' + X(i) + '" cy="' + Yr(p.reps) + '" r="3" fill="var(--ok)" stroke="var(--bg)" stroke-width="2"/>';
    });
    let labels = '';
    const paso = Math.ceil(pts.length / 6);
    pts.forEach((p, i) => {
      if (i % paso !== 0 && i !== pts.length - 1) return;
      labels += '<text x="' + X(i) + '" y="' + (H - 8) + '" text-anchor="middle" fill="var(--txt-3)" font-size="11">' + fechaCorta(p.fecha) + '</text>';
    });
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Gráfica de avance">' + g +
      '<path d="' + pathP + '" fill="none" stroke="var(--acc)" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<path d="' + pathR + '" fill="none" stroke="var(--ok)" stroke-width="2" stroke-dasharray="5 4" stroke-linecap="round" stroke-linejoin="round"/>' +
      dots + labels + '</svg>';
  }

  function pintarProgreso() {
    const lista = listaEjerciciosUnicos();
    if (!ejSel || !lista.some((x) => x.id === ejSel)) ejSel = lista.length ? lista[0].id : null;
    const cont = $('#vista');
    let html = '<div class="seccion-titulo">Ejercicio</div><div class="selector-ej">' +
      lista.map((x) => '<button type="button" class="chip-ej' + (x.id === ejSel ? ' activo' : '') + '" data-ejsel="' + esc(x.id) + '">' + esc(x.nombre) + '</button>').join('') +
      '</div>';

    if (!ejSel) { cont.innerHTML = html; return; }
    const pts = puntosHistorial(ejSel);
    const p = datos.prog[ejSel] || {};
    if (!pts.length) {
      html += '<div class="vacio"><h2>Sin datos todavía</h2><p>Termina tu primera serie de este ejercicio y acá vas a ver la gráfica.</p></div>';
    } else {
      const primero = pts[0], ultimo = pts[pts.length - 1];
      const delta = ultimo.peso && primero.peso ? ultimo.peso - primero.peso : 0;
      html += '<div class="stats">' +
        '<div class="stat"><b>' + fmt(ultimo.peso) + '</b><span>peso actual (kg)</span></div>' +
        '<div class="stat"><b>' + pts.length + '</b><span>sesiones</span></div>' +
        '<div class="stat"><b>' + (delta > 0 ? '+' : '') + fmt(delta) + '</b><span>vs. inicio (kg)</span></div>' +
        '</div>';
      html += '<div class="grafica">' + graficaSVG(pts) +
        '<div class="leyenda"><span><i style="background:var(--acc)"></i>Peso (kg)</span><span><i style="background:var(--ok)"></i>Mejores reps</span></div></div>';
      if (p.prox) {
        html += '<div class="sugerencia' + (p.prox.tipo === 'descarga' ? ' descarga' : '') + '">📈 <b>Próxima semana:</b> ' +
          (p.prox.tipo === 'descarga' ? 'semana de descarga → ' : '') + fmt(p.prox.peso) + ' kg × ' + p.prox.reps +
          (p.semanas ? ' · semanas entrenadas: ' + p.semanas + '/' + cfg().descargaSemanas : '') + '</div>';
      }
      const ult = pts[pts.length - 1];
      html += '<div class="bloque"><div class="dato-linea"><span>Última sesión</span><b>' + fechaLarga(ult.fecha) + '</b></div>' +
        '<div class="dato-linea"><span>Series hechas</span><b>' + ult.hechas + ' de ' + ult.total + '</b></div>' +
        '<div class="dato-linea"><span>Mejores reps</span><b>' + ult.reps + '</b></div>' +
        '<div class="dato-linea"><span>Semanas desde la descarga</span><b>' + (p.semanas || 0) + ' / ' + cfg().descargaSemanas + '</b></div></div>';
    }
    cont.innerHTML = html;
    refrescarVista = pintarProgreso;
  }

  /* ---------------- vista: historial ---------------- */
  function pintarHistorial() {
    const conDatos = (s) => Object.keys(s.ejercicios || {}).some((k) => (s.ejercicios[k].series || []).some((x) => x.ok));
    const fechas = Object.keys(datos.sesiones).filter((f) => {
      const s = datos.sesiones[f];
      if (s.usuario !== usuario) return false;
      if (s.vacia === false) return true;
      if (s.vacia === true) return false;
      return conDatos(s);
    }).sort().reverse();
    const cont = $('#vista');
    if (!fechas.length) {
      cont.innerHTML = '<div class="vacio"><h2>Todavía sin historial</h2><p>Cuando marques tus series en la pestaña Día, van a aparecer acá.</p></div>';
      refrescarVista = pintarHistorial;
      return;
    }
    let totalSeries = 0;
    fechas.forEach((f) => {
      const s = datos.sesiones[f];
      totalSeries += Object.keys(s.ejercicios).reduce((a, k) => a + s.ejercicios[k].series.filter((x) => x.ok).length, 0);
    });
    let html = '<div class="stats">' +
      '<div class="stat"><b>' + fechas.length + '</b><span>entrenos</span></div>' +
      '<div class="stat"><b>' + totalSeries + '</b><span>series totales</span></div>' +
      '<div class="stat"><b>' + (fechas.length ? Math.round(totalSeries / fechas.length) : 0) + '</b><span>series / entreno</span></div>' +
      '</div><div class="seccion-titulo">Entrenos</div>';

    html += fechas.map((f) => {
      const s = datos.sesiones[f];
      const claves = Object.keys(s.ejercicios);
      const hechas = claves.reduce((a, k) => a + s.ejercicios[k].series.filter((x) => x.ok).length, 0);
      const tot = claves.reduce((a, k) => a + s.ejercicios[k].series.length, 0);
      const completos = claves.filter((k) => s.ejercicios[k].completo).length;
      const dows = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'];
      const diaSemana = LARGO[dows[new Date(f.slice(0, 4), f.slice(5, 7) - 1, f.slice(8, 10)).getDay()]];
      const diaRutina = rutinas.usuarios[usuario].dias[s.dia];
      const tituloSesion = s.titulo || (diaRutina && diaRutina.titulo);
      const sub = tituloSesion ? (LARGO[s.dia] + ' · ' + tituloSesion) : diaSemana;
      return '<div class="sesion" data-fecha="' + f + '">' +
        '<button class="sesion-cab" type="button" data-sesion>' +
        '<span><span class="sesion-fecha">' + fechaLarga(f) + '</span><br><span class="sesion-dia">' + sub + '</span></span>' +
        '<span class="sesion-dato"><b>' + hechas + '/' + tot + '</b>series · ' + completos + '/' + claves.length + ' ej.</span>' +
        '</button>' +
        '<div class="sesion-cuerpo">' + claves.map((k) => {
          const e = s.ejercicios[k];
          const ok = e.series.filter((x) => x.ok);
          const pesos = ok.map((x) => Number(x.peso)).filter((n) => n > 0);
          const reps = ok.map((x) => Number(x.reps)).filter((n) => !isNaN(n));
          const nombre = (rutinas.ejercicios[k] && rutinas.ejercicios[k].nombre) || NOMBRES_VIEJOS[k] || k;
          const resumen = ok.length
            ? (pesos.length ? fmt(Math.max.apply(null, pesos)) + ' kg × ' : '') + (reps.length ? Math.max.apply(null, reps) : '')
            : 'sin series';
          return '<div class="sesion-ej"><span>' + esc(nombre) + (e.completo ? ' ✓' : '') + '</span><span>' + ok.length + '/' + e.series.length + ' · ' + resumen + '</span></div>';
        }).join('') + '</div></div>';
    }).join('');

    cont.innerHTML = html;
    refrescarVista = pintarHistorial;
  }

  /* ---------------- vista: ajustes ---------------- */
  function pintarAjustes() {
    const c = cfg();
    const incrementos = rutinas.config.incrementosPosibles;
    const semanas = [6, 7, 8];
    const nSesiones = Object.keys(datos.sesiones).filter((f) => datos.sesiones[f].usuario === usuario).length;
    let bytes = 0;
    try { bytes = JSON.stringify(datos).length; } catch (e) {}
    const cont = $('#vista');
    cont.innerHTML =
      '<div class="bloque"><h3>Usuario</h3><p>Los datos se guardan por separado en este dispositivo.</p>' +
      '<div class="acciones"><button class="btn btn-ancho" type="button" data-cambiar-usuario>Cambiar usuario (ahora: ' + esc(rutinas.usuarios[usuario].nombre) + ')</button></div></div>' +

      '<div class="bloque"><h3>Incremento de peso</h3><p>Es el aumento que se sugiere la semana siguiente cuando todas las series llegan al tope del rango con buena técnica.</p>' +
      '<div class="segmentado">' + incrementos.map((n) => '<button type="button" class="' + (Number(c.incremento) === Number(n) ? 'activo' : '') + '" data-inc="' + n + '">' + fmt(n) + ' kg</button>').join('') + '</div></div>' +

      '<div class="bloque"><h3>Semana de descarga</h3><p>Después de tantas semanas entrenadas seguidas desde la última descarga, se sugiere bajar el peso una semana.</p>' +
      '<div class="segmentado">' + semanas.map((n) => '<button type="button" class="' + (Number(c.descargaSemanas) === Number(n) ? 'activo' : '') + '" data-desc="' + n + '">' + n + ' semanas</button>').join('') + '</div></div>' +

      '<div class="bloque"><h3>Respaldo</h3><p>Exporta tus datos a un archivo y vuelve a importarlos si cambias de celular o borras el navegador.</p>' +
      '<div class="acciones"><button class="btn btn-ancho btn-primario" type="button" data-exportar>⬇ Exportar datos</button>' +
      '<button class="btn btn-ancho" type="button" data-importar>⬆ Importar respaldo</button></div></div>' +

      '<div class="bloque"><h3>Versión de la app</h3><p>Si la app se ve desactualizada, fuerza la actualización: borra la caché vieja y vuelve a cargar la última versión publicada. Tus datos no se borran.</p>' +
      '<div class="acciones"><button class="btn btn-ancho" type="button" data-actualizar>↻ Buscar actualización</button></div></div>' +

      '<div class="bloque"><h3>Esta copia</h3>' +
      '<div class="dato-linea"><span>Versión</span><b>' + APP_VERSION + '</b></div>' +
      '<div class="dato-linea"><span>Entrenos guardados</span><b>' + nSesiones + '</b></div>' +
      '<div class="dato-linea"><span>Ejercicios en la rutina</span><b>' + listaEjerciciosUnicos().length + '</b></div>' +
      '<div class="dato-linea"><span>Tamaño de los datos</span><b>' + (bytes / 1024).toFixed(1) + ' kB</b></div>' +
      '<div class="dato-linea"><span>Imágenes</span><b>free-exercise-db</b></div></div>' +

      '<div class="bloque"><h3>Zona peligrosa</h3><p>Borra el historial, los pesos y las sugerencias de este usuario.</p>' +
      '<div class="acciones"><button class="btn btn-ancho btn-peligro" type="button" data-borrar>Borrar datos de ' + esc(rutinas.usuarios[usuario].nombre) + '</button></div></div>';
    refrescarVista = pintarAjustes;
  }

  /* ---------------- actualización forzada ---------------- */
  function actualizarApp() {
    toast('Buscando actualización…');
    const destino = location.pathname + '?v=' + Date.now();
    setTimeout(async () => {
      try {
        if ('serviceWorker' in navigator) {
          const regs = await navigator.serviceWorker.getRegistrations();
          await Promise.all(regs.map((r) => r.unregister()));
        }
      } catch (e) {}
      try {
        if (window.caches) {
          const claves = await caches.keys();
          await Promise.all(claves.map((k) => caches.delete(k)));
        }
      } catch (e) {}
      location.replace(destino);
    }, 350);
  }

  /* ---------------- exportar / importar ---------------- */
  function exportar() {
    const payload = { v: 1, app: 'gimnasio-rutinas', fecha: new Date().toISOString(), usuario: usuario, datos: datos };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'respaldo-' + usuario + '-' + hoyISO() + '.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    toast('Respaldo descargado');
  }

  function importar(file) {
    const lector = new FileReader();
    lector.onload = () => {
      try {
        const obj = JSON.parse(lector.result);
        const nuevos = obj && obj.datos ? obj.datos : obj;
        if (!nuevos || !nuevos.sesiones) throw new Error('formato');
        if (!confirm('Esto reemplaza todos los datos actuales de ' + rutinas.usuarios[usuario].nombre + ' por los del archivo. ¿Continuar?')) return;
        datos = migrarDatos({
          v: 2,
          sesiones: nuevos.sesiones || {},
          prog: nuevos.prog || {},
          ajustes: Object.assign({ incremento: rutinas.config.incremento, descargaSemanas: rutinas.config.descargaSemanas }, nuevos.ajustes || {})
        });
        guardar();
        toast('Datos importados');
        render();
      } catch (e) {
        alert('No se pudo leer el archivo. Asegúrate de que sea el JSON exportado desde esta app.');
      }
    };
    lector.readAsText(file);
  }

  /* ---------------- render ---------------- */
  function render() {
    document.body.dataset.usuario = usuario || '';
    if (usuario) {
      pintarCabecera();
      if (vista === 'dia') pintarDia();
      else if (vista === 'progreso') pintarProgreso();
      else if (vista === 'historial') pintarHistorial();
      else pintarAjustes();
    }
    $$('#tabs .tab').forEach((b) => b.classList.toggle('activo', b.dataset.vista === vista));
    $('#pantalla-usuario').hidden = !!usuario;
    $('#app').hidden = !usuario;
  }

  /* ---------------- eventos ---------------- */
  function eventos() {
    // selector de usuario
    $('#pantalla-usuario').addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-usuario]');
      if (!b) return;
      usuario = b.dataset.usuario;
      localStorage.setItem(K_USUARIO, usuario);
      datos = cargarDatos(usuario);
      if (!diaSel) diaSel = DIAS[new Date().getDay()];
      vista = 'dia';
      render();
    });

    $('#btn-usuario').addEventListener('click', () => {
      usuario = null;
      localStorage.removeItem(K_USUARIO);
      render();
    });

    // tabs
    $('#tabs').addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-vista]');
      if (!b) return;
      vista = b.dataset.vista;
      render();
      $('#vista').focus({ preventScroll: true });
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });

    // días
    $('#barra-dias').addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-dia]');
      if (!b) return;
      diaSel = b.dataset.dia;
      vista = 'dia';
      render();
    });

    // temporizador
    $('#btn-timer-top').addEventListener('click', () => {
      if ($('#temporizador').hidden) iniciarTemporizador('descanso', 120);
      else $('#temporizador').scrollIntoView({ block: 'nearest' });
    });
    $('#temp-pausa').addEventListener('click', () => {
      if (temp.corriendo) { temp.corriendo = false; clearInterval(temp.id); temp.id = null; }
      else { temp.corriendo = true; temp.id = setInterval(tic, 1000); }
      pintarTemporizador();
    });
    $('#temp-menos').addEventListener('click', () => ajustarTemp(-15));
    $('#temp-mas').addEventListener('click', () => ajustarTemp(15));
    $('#temp-cerrar').addEventListener('click', cerrarTemporizador);

    // vista principal (delegación)
    $('#vista').addEventListener('click', (ev) => {
      const t = ev.target;

      const diaTemp = t.closest('[data-temp]');
      if (diaTemp) { iniciarTemporizador('descanso', Number(diaTemp.dataset.temp)); return; }
      const plancha = t.closest('[data-plancha]');
      if (plancha) { iniciarTemporizador('plancha', Number(plancha.dataset.plancha)); return; }

      const chipEj = t.closest('[data-ejsel]');
      if (chipEj) { ejSel = chipEj.dataset.ejsel; pintarProgreso(); return; }

      const sesionBtn = t.closest('[data-sesion]');
      if (sesionBtn) { sesionBtn.parentElement.classList.toggle('abierta'); return; }

      const inc = t.closest('[data-inc]');
      if (inc) { datos.ajustes.incremento = Number(inc.dataset.inc); guardar(); pintarAjustes(); toast('Incremento: ' + fmt(inc.dataset.inc) + ' kg'); return; }
      const desc = t.closest('[data-desc]');
      if (desc) { datos.ajustes.descargaSemanas = Number(desc.dataset.desc); guardar(); pintarAjustes(); toast('Descarga cada ' + desc.dataset.desc + ' semanas'); return; }
      if (t.closest('[data-exportar]')) { exportar(); return; }
      if (t.closest('[data-importar]')) { $('#archivo-importar').click(); return; }
      if (t.closest('[data-actualizar]')) { actualizarApp(); return; }
      if (t.closest('[data-cambiar-usuario]')) { usuario = null; localStorage.removeItem(K_USUARIO); render(); return; }
      if (t.closest('[data-borrar]')) {
        if (confirm('Se borran TODOS los datos de ' + rutinas.usuarios[usuario].nombre + ' en este dispositivo. ¿Seguro?')) {
          datos = { v: 2, sesiones: {}, prog: {}, ajustes: { incremento: rutinas.config.incremento, descargaSemanas: rutinas.config.descargaSemanas } };
          guardar(); render(); toast('Datos borrados');
        }
        return;
      }

      // ---- tarjetas de ejercicio ----
      const card = t.closest('.ex');
      if (!card) return;
      const ejId = card.dataset.ej;
      const item = (ejerciciosDelDia(diaSel) || []).find((x) => x.ej === ejId);
      if (!item) return;
      const sesion = sesionActual();
      const est = sesion.ejercicios[ejId];

      if (t.closest('[data-abrir]')) {
        est.abierto = !est.abierto;
        card.classList.toggle('abierto', est.abierto);
        guardar();
        if (est.abierto) prepararAnimaciones(card);
        return;
      }
      const alt = t.closest('[data-alt]');
      if (alt) {
        const caja = card.querySelector('.alt-contenido');
        caja.hidden = !caja.hidden;
        alt.textContent = caja.hidden ? 'Ver alternativa' : 'Ocultar alternativa';
        return;
      }
      const animBtn = t.closest('[data-anim-btn]');
      if (animBtn) { pararAnimacion(animBtn); return; }
      if (t.closest('[data-temp-ej]') || t.closest('[data-temp-ej2]')) {
        iniciarTemporizador('descanso', descansoSeg(item.descanso));
        return;
      }
      if (esFuturo(sesion.fecha) && (t.closest('[data-check]') || t.closest('[data-completo]'))) {
        toast('Este día es futuro: puedes verlo, pero todavía no puedes registrar.');
        return;
      }
      const check = t.closest('[data-check]');
      if (check) {
        const i = Number(check.dataset.check);
        const serie = est.series[i];
        serie.ok = !serie.ok;
        sesion.vacia = false;
        if (serie.ok && (serie.peso === '' || serie.peso == null)) serie.peso = (datos.prog[ejId] && datos.prog[ejId].peso) || '';
        guardar();
        const fila = check.closest('.serie');
        fila.classList.toggle('ok', serie.ok);
        check.classList.toggle('ok', serie.ok);
        check.setAttribute('aria-pressed', serie.ok ? 'true' : 'false');
        if (serie.ok) iniciarTemporizador('descanso', descansoSeg(item.descanso));
        recalcular(item, est, sesion.fecha);
        actualizarProgresoDia();
        return;
      }
      if (t.closest('[data-completo]')) {
        const yaEstaba = est.completo;
        sesion.vacia = false;
        est.series.forEach((s) => { s.ok = true; });
        est.completo = !yaEstaba;
        if (!est.completo) est.sugerencia = null;
        else recalcular(item, est, sesion.fecha);
        guardar();
        const y = window.scrollY;
        pintarDia();
        window.scrollTo(0, y);
        toast(est.completo ? 'Ejercicio marcado como completo' : 'Ejercicio desmarcado');
        return;
      }
    });

    $('#vista').addEventListener('input', (ev) => {
      const inp = ev.target;
      if (!inp.dataset || !inp.dataset.campo) return;
      const card = inp.closest('.ex');
      if (!card) return;
      const sesion = sesionActual();
      if (!sesion) return;
      if (esFuturo(sesion.fecha)) return;
      const est = sesion.ejercicios[card.dataset.ej];
      if (!est) return;
      const i = Number(inp.dataset.i);
      const val = inp.value === '' ? '' : Number(inp.value);
      est.series[i][inp.dataset.campo] = val;
      sesion.vacia = false;
      if (inp.dataset.campo === 'reps') est.sugerencia = null;
      guardar();
    });

    $('#vista').addEventListener('change', (ev) => {
      const cb = ev.target;
      if (!cb.dataset || cb.dataset.tecnica === undefined) return;
      const card = cb.closest('.ex');
      const sesion = sesionActual();
      if (!card || !sesion) return;
      if (esFuturo(sesion.fecha)) return;
      const est = sesion.ejercicios[card.dataset.ej];
      est.tecnica = cb.checked;
      sesion.vacia = false;
      const item = (ejerciciosDelDia(diaSel) || []).find((x) => x.ej === card.dataset.ej);
      if (est.completo && item) { est.sugerencia = null; recalcular(item, est, sesion.fecha); const y = window.scrollY; pintarDia(); window.scrollTo(0, y); }
      guardar();
    });

    $('#archivo-importar').addEventListener('change', (ev) => {
      if (ev.target.files && ev.target.files[0]) importar(ev.target.files[0]);
      ev.target.value = '';
    });
  }

  function recalcular(item, est, fecha) {
    if (!est.completo) { est.sugerencia = null; return; }
    const s = calcularSugerencia(item, est, fecha);
    if (s) {
      const card = $('.ex[data-ej="' + item.ej + '"]');
      if (card) {
        let caja = card.querySelector('.sugerencia');
        if (!caja) {
          caja = document.createElement('div');
          card.querySelector('.ex-cuerpo').appendChild(caja);
        }
        caja.className = 'sugerencia' + (s.tipo === 'descarga' ? ' descarga' : '');
        caja.innerHTML = '📈 ' + textoSugerencia(s, item);
      }
    }
    guardar();
  }

  /* ---------------- arranque ---------------- */
  async function iniciar() {
    eventos();
    try {
      rutinas = await cargarRutinas();
    } catch (e) {
      document.body.innerHTML = '<div class="vacio"><h2>No se pudo cargar la rutina</h2><p>Necesitas conexión la primera vez. Recarga la página.</p></div>';
      return;
    }
    const u = localStorage.getItem(K_USUARIO);
    if (u && rutinas.usuarios[u]) {
      usuario = u;
      datos = cargarDatos(u);
      diaSel = DIAS[new Date().getDay()];
    }
    render();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar);
  else iniciar();
})();
