// Lê o arquivo do cartão de condutor (.ddd, .c1b, .tgd, .esm). Tudo acontece no celular: nada é enviado.
// Formato: Reg. (UE) 2016/799, Anexo I C, Apêndices 1, 2 e 7. O cartão guarda as horas em UTC.
// Não confere a assinatura digital: serve para preencher o diário, não como prova.

import * as R from './regras.js';

const REP = 0, DISP = 1, TRAB = 2, COND = 3;
const u16 = (b, p) => b[p] << 8 | b[p + 1];
const u24 = (b, p) => b[p] << 16 | b[p + 1] << 8 | b[p + 2];
const u32 = (b, p) => u16(b, p) * 65536 + u16(b, p + 2);
const minutos = s => Math.floor(s / 60);

const NACOES = { 1: 'Áustria', 2: 'Albânia', 3: 'Andorra', 6: 'Bélgica', 7: 'Bulgária', 10: 'Suíça', 12: 'República Checa', 13: 'Alemanha', 14: 'Dinamarca', 15: 'Espanha', 16: 'Estónia', 17: 'França', 18: 'Finlândia', 19: 'Liechtenstein', 21: 'Reino Unido', 23: 'Grécia', 24: 'Hungria', 25: 'Croácia', 26: 'Itália', 27: 'Irlanda', 30: 'Luxemburgo', 31: 'Lituânia', 32: 'Letónia', 34: 'Mónaco', 37: 'Noruega', 38: 'Países Baixos', 39: 'Portugal', 40: 'Polónia', 41: 'Roménia', 44: 'Suécia', 45: 'Eslováquia', 46: 'Eslovénia' };

function blocos(b) {
  const f = new Map();
  let i = 0;
  while (i + 5 <= b.length) {
    const id = u16(b, i), tipo = b[i + 2], n = u16(b, i + 3);
    if (i + 5 + n > b.length) break;
    // 0 = dados da 1.ª geração, 2 = da 2.ª; 1 e 3 são assinaturas. Fica a geração mais nova.
    if (tipo === 2 || (tipo === 0 && !f.has(id))) f.set(id, { g2: tipo === 2, d: b.subarray(i + 5, i + 5 + n) });
    i += 5 + n;
  }
  return f;
}

/** Atividades por ordem: { de, ate, a, dupla } em minutos UTC. */
function atividades(d) {
  const tam = d.length - 4, dias = new Map();
  let p = u16(d, 0);
  const fim = u16(d, 2), byte = k => d[4 + (k % tam)], par = k => byte(k) << 8 | byte(k + 1);
  if (tam < 14 || p >= tam || fim >= tam) throw new Error('vazio');
  for (let voltas = 0; voltas < 1000; voltas++) {
    const n = par(p + 2), dia = minutos(par(p + 4) * 65536 + par(p + 6));
    if (n < 12 || n > 2892) break;
    const l = [];
    for (let k = 12; k + 1 < n; k += 2) {
      const v = par(p + k), fora = v >> 13 & 1, dupla = v >> 14 & 1;
      // cartão fora do tacógrafo e sem entrada manual: período desconhecido, conta como repouso
      l.push({ de: dia + (v & 2047), a: fora && !dupla ? REP : v >> 11 & 3, dupla: !fora && !!dupla });
    }
    if (dia > 0 && dia % 1440 === 0) dias.set(dia, l.filter(x => x.de < dia + 1440));
    if (p === fim) break;
    p = (p + n) % tam;
  }
  const ordem = [...dias.keys()].sort((x, y) => x - y), sai = [];
  ordem.forEach((dia, i) => dias.get(dia).forEach((x, k, l) => {
    const ultimo = i === ordem.length - 1 && k === l.length - 1;
    sai.push({ ...x, ate: ultimo ? null : k < l.length - 1 ? l[k + 1].de : dia + 1440 }); // null: não se sabe até quando
  }));
  return sai.filter(x => x.ate == null || x.ate > x.de);
}

function veiculos({ g2, d }) {
  const n = g2 ? 48 : 31, l = [];
  for (let p = 2; p + n <= d.length; p += n) {
    const de = u32(d, p + 6), ate = u32(d, p + 10), a = u24(d, p), b = u24(d, p + 3);
    if (!de || de === 0xFFFFFFFF) continue;
    const mat = String.fromCharCode(...d.subarray(p + 16, p + 29)).replace(/[^\x21-\x7E ]/g, '').trim();
    l.push({ de: minutos(de), ate: ate && ate !== 0xFFFFFFFF ? minutos(ate) : null, km0: a === 0xFFFFFF ? null : a, km1: b === 0xFFFFFF ? null : b, mat });
  }
  return l.sort((x, y) => x.de - y.de);
}

function locais({ g2, d }) {
  const n = g2 ? 21 : 10, l = [];
  for (let p = g2 ? 2 : 1; p + n <= d.length; p += n) {
    const t = u32(d, p);
    if (t && t !== 0xFFFFFFFF) l.push({ t: minutos(t), fim: (d[p + 4] & 1) === 1, pais: NACOES[d[p + 5]] ?? '', km: u24(d, p + 7) });
  }
  return l.sort((x, y) => x.t - y.t);
}

/** Lança erro com uma frase para mostrar quando o arquivo não serve. */
export function lerCartao(conteudo) {
  const f = blocos(new Uint8Array(conteudo));
  if (!f.has(0x0504)) throw new Error('Este arquivo não é de um cartão de condutor.');
  let atos;
  try { atos = atividades(f.get(0x0504).d); } catch { atos = []; }
  if (!atos.length) throw new Error('O arquivo do cartão não tem atividades.');
  return { atos, veiculos: f.has(0x0505) ? veiculos(f.get(0x0505)) : [], locais: f.has(0x0506) ? locais(f.get(0x0506)) : [] };
}

/** Junta as atividades em jornadas, separadas por 7 h ou mais sem trabalho (um repouso de 8:53 ainda separa; as 3 h do 3 + 9, não). */
export function jornadas({ atos, veiculos: vs, locais: ls }) {
  const js = [];
  let j = null;
  for (const x of atos) {
    if (x.a === REP) continue;
    if (!j || x.de - j.ate >= 420) js.push(j = { de: x.de, ate: x.de, atos: [], aberta: false });
    j.atos.push(x);
    if (x.ate == null) j.aberta = true; else j.ate = x.ate;
  }
  const soma = (l, a) => l.reduce((n, x) => n + (x.a === a && x.ate != null ? x.ate - x.de : 0), 0);
  js.forEach((j, i) => {
    j.conducao = soma(j.atos, COND); j.martelos = soma(j.atos, TRAB); j.disponivel = soma(j.atos, DISP);
    const emDupla = j.atos.reduce((n, x) => n + (x.dupla && x.ate != null ? x.ate - x.de : 0), 0);
    j.condutores = emDupla > (j.conducao + j.martelos + j.disponivel) / 2 ? 2 : 1;
    j.repouso = i + 1 < js.length ? js[i + 1].de - j.ate : null;
    j.matriculas = [...new Set(vs.filter(v => v.de < j.ate && (v.ate ?? v.de) > j.de).map(v => v.mat))].filter(Boolean);
    // país e contador que o condutor confirmou ao começar e ao acabar o dia
    const ini = ls.find(l => !l.fim && l.t > (js[i - 1]?.ate ?? 0) && l.t >= j.de - 180 && l.t <= j.de + 60);
    const fim = ls.filter(l => l.fim && l.t >= j.ate - 60 && l.t < (js[i + 1]?.de ?? Infinity)).at(-1);
    j.paisDe = ini?.pais ?? ''; j.paisAte = fim?.pais ?? '';
    // com mais de um veículo os contadores não se seguem: não inventa um total
    const um = j.matriculas.length === 1, km = l => um && l && l.km !== 0xFFFFFF ? l.km : null;
    j.km0 = km(ini); j.km1 = km(fim);
  });
  return js;
}

const hm = m => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');

function repousoDe(j) {
  const h = j.repouso;
  if (h == null) return '';
  if (h >= R.LIMITES.semanalRegular) return 's45';
  if (h >= R.LIMITES.semanalReduzido) return 's24';
  // conta a parte do repouso que cabe nas 24 h (30 h com 2 condutores) desde o início da jornada
  const cabe = Math.min(h, (j.condutores === 2 ? 1800 : 1440) - (j.ate - j.de));
  if (cabe >= 660) return 'd11';
  if (cabe < 540) return '';
  let antes = j.de, pausa = 0;
  for (const x of j.atos) { pausa = Math.max(pausa, x.de - antes); antes = x.ate ?? x.de; }
  return pausa >= 180 ? 'd39' : 'd9';
}

/**
 * Passa o cartão para as páginas. Não grava nada: devolve o que há para gravar.
 * Só preenche o que está vazio ou o que já tinha vindo do cartão. O que foi escrito à mão fica.
 * lido e agora em minutos UTC.
 */
export function trazer(leitura, { dias, partida, lido, agora }) {
  const js = jornadas(leitura);
  if (!js.length) throw new Error('O arquivo do cartão não tem jornadas.');
  const data = j => R.instante(R.lisboa(j.de)).data, primeira = data(js[0]);
  const ultima = js.at(-1), fresco = agora - lido <= 3 * 1440;
  const desde = partida.data || R.somarDias(R.segundaDe(data(ultima)), -7);
  const mapa = new Map(dias.map(d => [R.idDe(d), d])), mudadas = new Map(), usados = new Set();
  const r = { novas: 0, completadas: 0, diferentes: 0 };
  for (const j of js) {
    const dia = data(j);
    if (dia < desde) continue;
    const hora = R.instante(R.lisboa(j.de)).hora;
    const id = [dia, dia + '_2'].find(i => { const d = mapa.get(i); return !usados.has(i) && (!d?.inicio || Math.abs(R.lerHora(d.inicio) - R.lerHora(hora)) <= 180); });
    if (!id) { r.diferentes++; continue; }
    usados.add(id);
    const fechada = !j.aberta && (j.repouso != null || lido - j.ate >= 420), rep = repousoDe(j);
    const v = {
      inicio: hora, fim: fechada ? R.instante(R.lisboa(j.ate)).hora : '', conducao: hm(j.conducao), martelos: hm(j.martelos),
      matricula: j.matriculas.length === 1 ? j.matriculas[0] : '', kmSaida: j.km0 == null ? '' : String(j.km0), kmChegada: fechada && j.km1 != null ? String(j.km1) : '',
      saida: j.paisDe, chegada: fechada ? j.paisAte : '', repouso: rep, semanalHoras: rep[0] === 's' ? hm(j.repouso) : '',
    };
    const velha = mapa.get(id), d = structuredClone(velha ?? R.paginaNova(id, [])), dc = { ...d.doCartao };
    let mudou = !velha;
    for (const [k, novo] of Object.entries(v)) {
      if (novo === '' || (d[k] !== '' && d[k] !== dc[k])) continue;
      if (d[k] !== novo) { d[k] = novo; mudou = true; }
      dc[k] = novo;
    }
    if (j.condutores === 2 && d.condutores !== 2 && !velha) d.condutores = 2;
    if (!mudou) continue;
    d.doCartao = dc;
    mudadas.set(id, d);
    if (velha) r.completadas++; else r.novas++;
  }
  // Ponto de partida: só se faltar, se o cartão for recente e se ele cobrir a semana de trás.
  const semAntes = R.somarDias(desde, -7);
  let novaPartida = null;
  if (!partida.data && fresco && primeira < semAntes) {
    const antes = js.filter(j => data(j) < desde);
    let red = 0;
    for (const j of [...antes].reverse()) { const x = repousoDe(j); if (x[0] === 's') break; if (x === 'd9') red++; }
    novaPartida = { data: desde, semana: '00:00', anterior: hm(antes.filter(j => data(j) >= semAntes).reduce((n, j) => n + j.conducao, 0)), dez: 0, reduzidos: Math.min(3, red) };
  }
  const ate = leitura.atos.at(-1).ate ?? (leitura.atos.at(-1).a === REP ? Math.max(lido, leitura.atos.at(-1).de) : leitura.atos.at(-1).de), corte = ate - 60 * 1440;
  const cartao = { de: Math.max(corte, leitura.atos[0].de), ate, t: leitura.atos.filter(x => x.a >= TRAB && x.ate != null && x.ate > corte).map(x => [x.de, x.ate]) };
  return { ...r, paginas: [...mudadas.values()], partida: novaPartida, cartao, desde, fresco, ultima: R.lisboa(ultima.ate) };
}

/** Quando o cartão foi lido, em minutos UTC. O nome de costume é C_AAAAMMDD_HHMM_…; sem ele, vale a data do arquivo. */
export function lidoEm(nome, modificado, agora) {
  const m = /C_(\d{4})(\d\d)(\d\d)_(\d\d)(\d\d)/.exec(nome ?? '');
  const t = m ? Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5]) / 6e4 : Math.floor((modificado || agora * 6e4) / 6e4);
  return Math.min(t, agora);
}
