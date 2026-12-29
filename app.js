// Mi inventario. Todo vive en este móvil: no se usa internet.
const VERSION = '1.1';
const $ = s => document.querySelector(s), app = $('#app');
const esc = t => String(t ?? '').replace(/[&<>"']/g, x => '&#' + x.charCodeAt(0) + ';');
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

/* ---------- datos ----------
   prods: fichas { id: { c: código, n: nombre, p: precio o null } }. El nombre se escribe una vez y vale para todas las carpetas.
   carpetas: [{ id, n, items: [{ id, q }] }] */
let D = { v: 1, carpetas: [], prods: {}, ultima: null };
const CLAVE = 'inventario';
const enApp = navigator.userAgent.includes('MiInventario');
const nativo = (que, dato = '') => prompt('inventario:' + que, dato); // lo atiende MainActivity.cs

function sanear(o) {
  if (!o || typeof o !== 'object' || !Array.isArray(o.carpetas) || !o.prods) return null;
  const r = { v: 1, carpetas: [], prods: {}, ultima: null };
  for (const [id, p] of Object.entries(o.prods)) if (p && typeof p.n === 'string' && p.n.trim()) r.prods[id] = { c: String(p.c ?? ''), n: p.n.slice(0, 120), p: Number.isFinite(p.p) && p.p >= 0 ? p.p : null };
  for (const c of o.carpetas) if (c && c.n) {
    const vistos = new Set(), items = (Array.isArray(c.items) ? c.items : []).filter(i => i && r.prods[i.id] && !vistos.has(i.id) && vistos.add(i.id)).map(i => ({ id: i.id, q: redondea(+i.q || 0) }));
    r.carpetas.push({ id: String(c.id || uid()), n: String(c.n).slice(0, 60), items });
  }
  r.ultima = r.carpetas.some(c => c.id === o.ultima) ? o.ultima : r.carpetas[0]?.id ?? null;
  return r;
}
function leerDatos() {
  try { const t = enApp ? nativo('leer') : localStorage.getItem(CLAVE); const d = t && sanear(JSON.parse(t)); if (d) D = d; } catch { }
}
function guardar() {
  const t = JSON.stringify(D);
  try { if (enApp) { if (nativo('guardar', t) !== 'ok') throw 0; } else localStorage.setItem(CLAVE, t); return true; }
  catch { aviso('No se ha podido guardar. ¿Queda espacio en el móvil?'); return false; }
}
const carpeta = () => D.carpetas.find(c => c.id === actual);
const porCodigo = c => c ? Object.entries(D.prods).find(([, p]) => p.c === c)?.[0] : undefined;

/* ---------- números ---------- */
const redondea = v => Math.max(0, Math.min(9999999, Math.round(v * 1000) / 1000));
const num = v => String(v).replace('.', ',');
const aNum = t => { const s = String(t).trim().replace(/\s/g, '').replace(',', '.'); return /^\d+(\.\d+)?$|^\.\d+$/.test(s) ? redondea(+s) : null; }; // null si no es un número
const euros = v => v.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: 'always' }) + ' €';
const cuenta = (n, uno, varios) => `${num(n)} ${n === 1 ? uno : varios}`;
const resumen = c => {
  const uds = redondea(c.items.reduce((a, i) => a + i.q, 0)), val = c.items.reduce((a, i) => a + i.q * (D.prods[i.id].p ?? 0), 0);
  return `${cuenta(c.items.length, 'producto', 'productos')}, ${cuenta(uds, 'unidad', 'unidades')}${val ? `, ${euros(val)}` : ''}`;
};

/* ---------- código de barras dibujado (EAN-13 y UPC) ---------- */
const EL = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'], EP = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];
const eanValido = c => /^\d{13}$/.test(c) && [...c].reduce((a, d, i) => a + d * (i % 2 ? 3 : 1), 0) % 10 === 0;
function barras(c) {
  if (!eanValido(c)) return '';
  const neg = s => s.replace(/./g, b => b === '0' ? '1' : '0'), rev = s => [...s].reverse().join('');
  let s = '101', d = '';
  for (let i = 1; i < 7; i++) s += EP[c[0]][i - 1] === 'L' ? EL[c[i]] : rev(neg(EL[c[i]]));
  s += '01010'; for (let i = 7; i < 13; i++) s += neg(EL[c[i]]); s += '101';
  [...s].forEach((b, i) => { if (b === '1') d += `M${i} 0h1v40h-1z`; });
  return `<svg class="barras" viewBox="0 0 95 40" preserveAspectRatio="none" aria-hidden="true"><path d="${d}"/></svg>`;
}
const LOGO = barras('8412345678905');

/* ---------- pantallas ---------- */
let vista = 'inicio', actual = null, busca = '', orden = 'reciente';
const ICO = {
  atras: '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>', sig: '<svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg>', cerrar: '<svg viewBox="0 0 24 24"><path d="M5 5l14 14M19 5L5 19"/></svg>',
  camara: '<svg viewBox="0 0 24 24"><path d="M3 8h4l1.500-2.500h7L17 8h4v11H3z"/><circle cx="12" cy="13" r="3.600"/></svg>', luz: '<svg viewBox="0 0 24 24"><path d="M13 3L5 14h6l-1 7 8-11h-6z"/></svg>',
  mas: '<svg viewBox="0 0 24 24"><path d="M12 4v16M4 12h16"/></svg>', lupa: '<svg viewBox="0 0 24 24"><circle cx="10.500" cy="10.500" r="6.500"/><path d="M15.500 15.500L21 21"/></svg>', menu: '<svg viewBox="0 0 24 24"><path d="M4 7h16M4 12h16M4 17h16"/></svg>',
  abierta: '<svg viewBox="0 0 24 24"><path d="M3 6.500V19h18V8.500h-9L10 6.500zM3 11.500h18"/></svg>',
  carpeta: '<svg class="carp" viewBox="0 0 24 24"><path d="M2 5.500C2 4.700 2.700 4 3.500 4H9l2 2h9.500c.8 0 1.500.7 1.500 1.500v11c0 .8-.7 1.500-1.500 1.500h-17C2.700 20 2 19.300 2 18.500z"/><path class="r" d="M6 11v6M8 11v6M11 11v6M12.500 11v6M15 11v6M18 11v6"/></svg>'
};
const cab = (t, vuelve, der = '') => `<header><button class="ico" id="atras" aria-label="${vuelve}">${ICO.atras}</button><h1>${esc(t)}</h1>${der}</header>`;
const en = (s, f) => app.querySelectorAll(s).forEach(b => b.onclick = e => f(b, e));

function ir(v) {
  if (vista === 'camara' && v !== 'camara') apagar();
  vista = v; cerrar(); app.className = v;
  ({ inicio: pInicio, carpetas: pCarpetas, carpeta: pCarpeta, camara: pCamara, exportar: pExportar })[v]();
}
// Botón de volver de Android. Devuelve true si ya no hay nada que cerrar
function atras() {
  if (!$('#modal').hidden) { const f = alVolver; cerrar(); f?.(); return false; }
  const a = { carpetas: 'inicio', carpeta: 'carpetas', camara: 'carpeta', exportar: 'carpeta' }[vista];
  if (!a) return true;
  ir(a); return false;
}

function pInicio() {
  const c = D.carpetas.find(x => x.id === D.ultima), n = new Set(D.carpetas.flatMap(x => x.items.map(i => i.id))).size;
  app.innerHTML = `<div class="portada"><button class="ico blanco" id="ajustes" aria-label="Copia de seguridad">${ICO.menu}</button>${LOGO}<h1>Mi inventario</h1><p>${D.carpetas.length ? `${cuenta(D.carpetas.length, 'carpeta', 'carpetas')} y ${cuenta(n, 'producto', 'productos')}` : 'Crea una carpeta y empieza a escanear'}</p></div>
  <div class="hoja"><button class="grande" id="inv">${ICO.abierta}<span><b>Ir a inventario</b>Tus carpetas y productos</span></button>
  ${c ? `<h2>Última carpeta abierta</h2><button class="fila" id="ult"><span><b>${esc(c.n)}</b><small>${resumen(c)}</small></span>${ICO.sig}</button>` : ''}</div>`;
  en('#inv', () => ir('carpetas')); en('#ult', () => { actual = c.id; busca = ''; ir('carpeta'); }); en('#ajustes', ajustes);
}

function pCarpetas() {
  app.innerHTML = cab('Inventario', 'Volver al inicio') + `<div class="rejilla">${D.carpetas.map(c => `<button data-c="${esc(c.id)}">${ICO.carpeta}<b>${esc(c.n)}</b><small>${cuenta(c.items.length, 'producto', 'productos')}</small></button>`).join('')}<button class="nueva" id="nueva">${ICO.mas}Nueva carpeta</button></div>`;
  en('#atras', () => ir('inicio')); en('[data-c]', b => { actual = D.ultima = b.dataset.c; busca = ''; guardar(); ir('carpeta'); });
  en('#nueva', () => nombrar('Nueva carpeta', '', 'Crear carpeta', n => { const c = { id: uid(), n, items: [] }; D.carpetas.push(c); actual = D.ultima = c.id; busca = ''; guardar(); ir('carpeta'); }));
}
function nombrar(titulo, valor, boton, f) {
  abrir(`<h2>${titulo}</h2><label>Nombre<input id="nom" maxlength="60" autocomplete="off" value="${esc(valor)}" placeholder="Por ejemplo, Tornillería"></label><button class="naranja" id="si">${boton}</button><button class="texto" data-x>Cancelar</button>`);
  const listo = () => { const n = $('#nom').value.trim(); if (!n) return aviso('Ponle un nombre a la carpeta'); if (D.carpetas.some(c => c.n.toLowerCase() === n.toLowerCase() && c.n !== valor)) return aviso('Ya hay una carpeta con ese nombre'); cerrar(); f(n); };
  $('#si').onclick = listo; $('#nom').onkeydown = e => { if (e.key === 'Enter') listo(); }; $('#nom').focus();
}

function pCarpeta() {
  const c = carpeta(); if (!c) return ir('carpetas');
  app.innerHTML = cab(c.n, 'Volver a las carpetas', `<button class="ico" id="mas" aria-label="Opciones de la carpeta">${ICO.menu}</button>`) + `<div class="barra"><label class="busca">${ICO.lupa}<input id="busca" type="search" aria-label="Buscar producto" placeholder="Buscar por nombre o código" autocomplete="off" value="${esc(busca)}"></label><p id="res"></p></div><div class="lista" id="lista"></div><button class="disparo" id="cam" aria-label="Abrir la cámara y escanear">${ICO.camara}</button>`;
  en('#atras', () => ir('carpetas')); en('#cam', () => ir('camara')); en('#mas', opciones);
  $('#busca').oninput = e => { busca = e.target.value; pintaLista(); }; pintaLista();
}
const sinTildes = t => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
let tGuarda;
function pintaLista() {
  const c = carpeta(), t = sinTildes(busca.trim()); let l = c.items.filter(i => { const p = D.prods[i.id]; return !t || sinTildes(p.n).includes(t) || p.c.toLowerCase().includes(t); });
  if (orden === 'nombre') l = [...l].sort((a, b) => D.prods[a.id].n.localeCompare(D.prods[b.id].n, 'es', { numeric: true }));
  $('#res').textContent = resumen(c);
  $('#lista').innerHTML = l.map(i => { const p = D.prods[i.id]; return `<div class="prod" data-id="${esc(i.id)}"><button class="dato"><b>${esc(p.n)}</b><small>${esc(p.c) || 'Sin código'}${p.p !== null ? ` · ${euros(p.p)}` : ''}</small></button><button class="paso" data-d="-1" aria-label="Quitar uno de ${esc(p.n)}">−</button><span class="cant">${num(i.q)}</span><button class="paso" data-d="1" aria-label="Añadir uno de ${esc(p.n)}">+</button></div>`; }).join('')
    || `<p class="vacia">${t ? 'No hay ningún producto con ese nombre o código.' : 'Carpeta vacía. Pulsa la cámara y escanea el primer producto.'}</p>`;
  $('#lista').onclick = e => {
    const f = e.target.closest('[data-id]'), b = e.target.closest('button'); if (!f || !b) return;
    const i = c.items.find(x => x.id === f.dataset.id);
    if (!b.dataset.d) return ficha({ id: i.id, item: i });
    i.q = redondea(i.q + +b.dataset.d); f.querySelector('.cant').textContent = num(i.q); $('#res').textContent = resumen(c);
    clearTimeout(tGuarda); tGuarda = setTimeout(guardar, 250);
  };
}
function opciones() {
  const c = carpeta();
  abrir(`<h2>${esc(c.n)}</h2><button class="verde" id="exp">Exportar a CSV</button><button id="mano">Añadir producto sin código</button><button id="ord">Ordenar por ${orden === 'nombre' ? 'último añadido' : 'nombre'}</button><button id="ren">Cambiar el nombre de la carpeta</button><button class="rojo" id="bor">Eliminar la carpeta</button><button class="texto" data-x>Cerrar</button>`);
  $('#exp').onclick = () => { if (!c.items.length) return aviso('Esta carpeta está vacía'); ir('exportar'); };
  $('#mano').onclick = () => ficha({ codigo: '' }); $('#ord').onclick = () => { orden = orden === 'nombre' ? 'reciente' : 'nombre'; cerrar(); pintaLista(); };
  $('#ren').onclick = () => nombrar('Cambiar el nombre', c.n, 'Guardar', n => { c.n = n; guardar(); ir('carpeta'); });
  $('#bor').onclick = () => confirmar(`¿Eliminar «${esc(c.n)}»?`, c.items.length ? `Se borran sus cantidades (${cuenta(c.items.length, 'producto', 'productos')}). Los nombres de los productos se recuerdan.` : 'La carpeta está vacía.', 'Eliminar', () => { D.carpetas = D.carpetas.filter(x => x !== c); if (D.ultima === c.id) D.ultima = D.carpetas[0]?.id ?? null; guardar(); ir('carpetas'); aviso('Carpeta eliminada'); });
}
function confirmar(t, p, boton, f) { abrir(`<h2>${t}</h2><p>${p}</p><button class="rojo lleno" id="si">${boton}</button><button class="texto" data-x>Cancelar</button>`); $('#si').onclick = () => { cerrar(); f(); }; }

/* ---------- ficha: cantidad, nombre y precio ----------
   Llega de la cámara o de un código escrito (codigo), o de tocar un producto de la lista (id + item) */
function ficha({ codigo, id, item }) {
  const c = carpeta(), edita = !!item, deCamara = !edita && codigo !== ''; id ??= porCodigo(codigo);
  const p = id ? D.prods[id] : null, ya = !edita && id ? c.items.find(i => i.id === id) : null, cod = p ? p.c : codigo, nuevo = !p;
  const caja = (nom, lab, val, ph) => `<label>${lab}<input id="${nom}" autocomplete="off" value="${esc(val)}" placeholder="${ph}"${nom === 'pre' ? ' inputmode="decimal"' : ' maxlength="120" autocapitalize="sentences" enterkeyhint="done"'}></label>`;
  abrir(`<div class="arriba">${edita ? '<h2>Editar producto</h2>' : nuevo ? `<p class="aviso2">${cod ? 'Producto nuevo' : 'Producto sin código'}</p>` : '<p class="ok">Producto reconocido</p>'}${!edita && p ? `<h2>${esc(p.n)}</h2>` : ''}${cod ? `<div class="cod">${edita ? barras(cod) : ''}<span>${esc(cod)}</span></div>` : ''}</div>
  ${edita || nuevo ? caja('nom', 'Nombre', p?.n ?? '', 'Escribe qué es') : ''}
  <div class="campo"><label for="cant">${edita ? 'Cantidad' : '¿Cuántos hay?'}</label><div class="cuantos"><button id="menos" aria-label="Menos">−</button><input id="cant" inputmode="decimal" autocomplete="off" value="${edita ? num(item.q) : ''}" placeholder="1"><button id="masuno" aria-label="Más">+</button></div><p id="nota"></p></div>
  ${edita || nuevo ? caja('pre', 'Precio en euros (opcional)', p?.p != null ? num(p.p) : '', 'Sin precio') : ''}
  ${edita ? '<button class="verde" id="ok">Guardar cambios</button><button class="texto rojo" id="quita">Quitar de la carpeta</button><button class="texto" data-x>Cancelar</button>'
      : deCamara ? '<button class="naranja" id="ok2">Guardar y escanear otro</button><button class="verde" id="ok">Guardar y ver la carpeta</button><button class="texto" id="desc">Descartar</button>'
        : '<button class="naranja" id="ok">Guardar</button><button class="texto" data-x>Cancelar</button>'}`, 'baja', deCamara ? seguir : null);
  const q = $('#cant'), vale = () => q.value.trim() === '' ? (edita ? null : 1) : aNum(q.value);
  const nota = () => { const v = vale(); $('#nota').textContent = v === null ? 'Escribe un número, por ejemplo 12 o 2,5.' : ya ? `Ya hay ${num(ya.q)}. Con estos serán ${num(redondea(ya.q + v))}.` : !edita && q.value === '' ? 'Si no tocas nada, se guarda 1.' : ''; };
  const suma = d => { const v = vale() ?? 0; q.value = num(Math.max(edita ? 0 : 1, redondea(v + d))); nota(); };
  $('#menos').onclick = () => suma(-1); $('#masuno').onclick = () => suma(1); q.oninput = nota; q.onfocus = () => q.select(); nota();
  if (nuevo && $('#nom')) $('#nom').focus();
  const guarda = sigue => {
    const v = vale(), nom = $('#nom')?.value.trim(), tp = $('#pre')?.value.trim() ?? '', pre = tp === '' ? null : aNum(tp);
    if ($('#nom') && !nom) { aviso('Escribe el nombre del producto'); return $('#nom').focus(); }
    if (v === null) { aviso('Revisa la cantidad'); return q.focus(); }
    if (tp !== '' && pre === null) { aviso('Revisa el precio'); return $('#pre').focus(); }
    let i = id;
    if (nuevo) { i = uid(); D.prods[i] = { c: cod, n: nom, p: pre }; } else if (edita) Object.assign(p, { n: nom, p: pre });
    if (edita) item.q = v; else if (ya) { ya.q = redondea(ya.q + v); c.items = [ya, ...c.items.filter(x => x !== ya)]; } else c.items.unshift({ id: i, q: v });
    if (!guardar()) return;
    const n = D.prods[i].n; cerrar(); if (!edita) vibra(40);
    if (sigue) seguir(); else ir('carpeta');
    aviso(edita ? 'Cambios guardados' : `Guardado: ${n}, ${num(v)}`);
  };
  $('#ok').onclick = () => guarda(false); if ($('#ok2')) $('#ok2').onclick = () => guarda(true);
  if ($('#desc')) $('#desc').onclick = () => { cerrar(); seguir(); };
  if ($('#nom')) $('#nom').onkeydown = e => { if (e.key === 'Enter') $('#nom').blur(); };
  if ($('#quita')) $('#quita').onclick = () => confirmar(`¿Quitar «${esc(p.n)}»?`, 'Se quita de esta carpeta. El nombre se recuerda por si lo vuelves a escanear.', 'Quitar', () => { c.items = c.items.filter(x => x !== item); guardar(); ir('carpeta'); aviso('Producto quitado'); });
}

/* ---------- cámara: pantalla (la lectura está en lector.js) ---------- */
function pCamara() {
  app.innerHTML = `<video id="video" playsinline muted autoplay></video><div class="visor"><header><button class="ico blanco" id="atras" aria-label="Cerrar la cámara">${ICO.cerrar}</button><p>${esc(carpeta().n)}</p><button class="ico blanco luz" id="zoom" aria-label="Acercar" hidden>1×</button><button class="ico blanco luz" id="luz" aria-label="Linterna" aria-pressed="false" hidden>${ICO.luz}</button></header><div class="medio"><p id="guia">Apunta al código de barras</p><div class="marco"><i></i></div></div>${enApp ? '' : '<label class="borde foto">Leer una foto<input type="file" id="foto" accept="image/*"></label>'}<button class="borde" id="mano">Escribir el código a mano</button></div>`;
  en('#atras', () => ir('carpeta')); en('#mano', escribir); en('#luz', cambiaLuz); en('#zoom', cambiaZoom); if (!enApp) $('#foto').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) leerFoto(f); };
  encender();
}
function escribir() {
  pausar();
  abrir(`<h2>Escribir el código</h2><label>Número que hay bajo las barras<input id="cod" inputmode="numeric" maxlength="60" autocomplete="off"></label><button class="naranja" id="si">Seguir</button><button class="texto" data-x>Cancelar</button>`, '', seguir);
  const listo = () => { const t = normaliza($('#cod').value); if (!t) return aviso('Escribe el código'); if (/^\d{13}$/.test(t) && !eanValido(t)) return confirmarCodigo(t); cerrar(); ficha({ codigo: t }); };
  const confirmarCodigo = t => { abrir(`<h2>¿Seguro que es ese?</h2><p>${t} no cuadra: suele ser un número mal copiado.</p><button class="naranja" id="rev">Corregirlo</button><button id="igual">Usarlo igualmente</button>`, '', seguir); $('#rev').onclick = () => { escribir(); $('#cod').value = t; }; $('#igual').onclick = () => { cerrar(); ficha({ codigo: t }); }; };
  $('#si').onclick = listo; $('#cod').onkeydown = e => { if (e.key === 'Enter') listo(); }; $('#cod').focus();
}

/* ---------- exportar ---------- */
let paraExcel = true;
const archivo = (n, ext) => n.replace(/[\\/:*?"<>|]+/g, ' ').trim().replace(/\s+/g, ' ') + '.' + ext;
function csv(c) {
  const celda = t => /[;"\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
  // Excel convierte los códigos largos en 8,41E+12 y se come los ceros de delante. Con ="…" los deja como texto
  const cod = t => t && paraExcel && /^\d+$/.test(t) ? `"=""${t}"""` : celda(t);
  return '\ufeff' + ['Código;Producto;Cantidad;Precio', ...c.items.map(i => { const p = D.prods[i.id]; return [cod(p.c), celda(p.n), num(i.q), p.p === null ? '' : num(p.p)].join(';'); })].join('\r\n') + '\r\n';
}
function pExportar() {
  const c = carpeta(), n = archivo(c.n, 'csv'), v = c.items.slice(0, 50);
  app.innerHTML = cab('Exportar a CSV', 'Volver a la carpeta') + `<div class="expo"><p><b>${esc(n)}</b><br>${resumen(c)}</p><div class="tabla"><table><thead><tr><th>Código</th><th>Producto</th><th>Cant.</th><th>Precio</th></tr></thead><tbody>${v.map(i => { const p = D.prods[i.id]; return `<tr><td>${esc(p.c)}</td><td>${esc(p.n)}</td><td>${num(i.q)}</td><td>${p.p === null ? '' : num(p.p)}</td></tr>`; }).join('')}</tbody></table>${c.items.length > 50 ? `<p>Y ${c.items.length - 50} más.</p>` : ''}</div></div>
  <div class="pie"><label class="marca"><input type="checkbox" id="xls" ${paraExcel ? 'checked' : ''}><span>Preparar los códigos para Excel<small>Quítalo si vas a cargarlo en otro programa</small></span></label><button class="naranja" id="comp">Compartir el archivo</button><button class="verde" id="arch">Guardar en el móvil</button></div>`;
  en('#atras', () => ir('carpeta')); $('#xls').onchange = e => { paraExcel = e.target.checked; };
  en('#comp', () => sacar('compartir', n, 'text/csv', csv(c))); en('#arch', () => sacar('archivar', n, 'text/csv', csv(c)));
}
async function sacar(como, nombre, tipo, texto) {
  if (enApp) return nativo(como, JSON.stringify({ nombre, tipo, texto })) === 'ok' || aviso('No se ha podido crear el archivo');
  const f = new File([texto], nombre, { type: tipo });
  if (como === 'compartir' && navigator.canShare?.({ files: [f] })) try { return await navigator.share({ files: [f] }); } catch (e) { if (e.name === 'AbortError') return; }
  if (window.claude?.use) { // página privada de Claude: descarga con su propio permiso
    const d = await claude.use('downloads'); if (!d) return aviso('Aquí no se pueden descargar archivos');
    try { await d.save({ filename: nombre, data: new Blob([texto], { type: tipo }) }); } catch { aviso('No se ha descargado'); } return;
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([texto], { type: tipo })); a.download = nombre; a.click();
}

/* ---------- copia de seguridad ---------- */
function ajustes() {
  abrir(`<h2>Copia de seguridad</h2><p>Todo se guarda solo en este móvil. Si se pierde o se rompe, solo podrás recuperarlo con una copia.</p><button class="verde" id="comp">Enviar una copia</button><button id="arch">Guardar una copia en el móvil</button><button id="rec">Recuperar una copia</button><button class="texto" data-x>Cerrar</button><p class="ver">Mi inventario ${VERSION}, ${estadoLector}</p>`);
  const h = new Date(), f = `Copia inventario ${h.getFullYear()}-${String(h.getMonth() + 1).padStart(2, 0)}-${String(h.getDate()).padStart(2, 0)}.json`, t = () => JSON.stringify(D);
  $('#comp').onclick = () => sacar('compartir', f, 'application/json', t()); $('#arch').onclick = () => sacar('archivar', f, 'application/json', t());
  $('#rec').onclick = () => { if (enApp) return nativo('abrir'); const i = document.createElement('input'); i.type = 'file'; i.onchange = async () => recibe(await i.files[0].text()); i.click(); };
}
function recibe(t) { // contenido del archivo elegido
  let d = null; try { d = sanear(JSON.parse(t)); } catch { }
  if (!d) return aviso('Ese archivo no es una copia de Mi inventario');
  confirmar('¿Recuperar esta copia?', `Tiene ${cuenta(d.carpetas.length, 'carpeta', 'carpetas')} y ${cuenta(Object.keys(d.prods).length, 'producto', 'productos')}. Sustituye a todo lo que hay ahora en el móvil.`, 'Recuperar', () => { D = d; actual = null; guardar(); ir('inicio'); aviso('Copia recuperada'); });
}

/* ---------- ventanas y avisos ---------- */
let alVolver = null, tAviso;
function abrir(html, clase = '', volver = null) {
  const m = $('#modal'); alVolver = volver; m.className = clase; m.innerHTML = `<div role="dialog" aria-modal="true">${html}</div>`; m.hidden = false; m.firstChild.scrollTop = 0;
  m.querySelectorAll('[data-x]').forEach(b => b.onclick = () => { const f = alVolver; cerrar(); f?.(); });
}
function cerrar() { alVolver = null; $('#modal').hidden = true; $('#modal').innerHTML = ''; }
function aviso(t) { const a = $('#aviso'); a.textContent = t; a.className = 'si'; clearTimeout(tAviso); tAviso = setTimeout(() => a.className = '', 2000); }
function vibra(ms) { try { navigator.vibrate?.(ms); } catch { } }

// Versión web: se guarda en el móvil para que funcione sin internet
if (!enApp && !window.claude && navigator.serviceWorker && location.protocol === 'https:') { navigator.serviceWorker.register('sw.js').catch(() => { }); navigator.storage?.persist?.().catch(() => { }); }
leerDatos(); ir('inicio');
