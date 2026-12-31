// Lê o arquivo do cartão de condutor (.ddd, .c1b, .tgd, .esm). Tudo acontece no celular: nada é enviado.
// Formato: Reg. (UE) 2016/799, Anexo I C, Apêndices 1, 2 e 7. O cartão guarda as horas em UTC.
// Não confere a assinatura digital: serve para preencher o diário, não como prova.

import * as R from './regras.js';
import { ehZip, abrirZip } from './zip.js';

const REP = 0, DISP = 1, TRAB = 2, COND = 3;
const u16 = (b, p) => b[p] << 8 | b[p + 1];
const u24 = (b, p) => b[p] << 16 | b[p + 1] << 8 | b[p + 2];
const u32 = (b, p) => u16(b, p) * 65536 + u16(b, p + 2);
const minutos = s => Math.floor(s / 60);

const NACOES = { 1: 'Áustria', 2: 'Albânia', 3: 'Andorra', 6: 'Bélgica', 7: 'Bulgária', 10: 'Suíça', 12: 'República Checa', 13: 'Alemanha', 14: 'Dinamarca', 15: 'Espanha', 16: 'Estónia', 17: 'França', 18: 'Finlândia', 19: 'Liechtenstein', 21: 'Reino Unido', 23: 'Grécia', 24: 'Hungria', 25: 'Croácia', 26: 'Itália', 27: 'Irlanda', 30: 'Luxemburgo', 31: 'Lituânia', 32: 'Letónia', 34: 'Mónaco', 37: 'Noruega', 38: 'Países Baixos', 39: 'Portugal', 40: 'Polónia', 41: 'Roménia', 44: 'Suécia', 45: 'Eslováquia', 46: 'Eslovénia' };

function blocos(b) {
  const f = { 1: new Map(), 2: new Map() }; // por geração
  let i = 0;
  while (i + 5 <= b.length) {
    const id = u16(b, i), tipo = b[i + 2], n = u16(b, i + 3);
    if (i + 5 + n > b.length) break;
    // 0 = dados da 1.ª geração, 2 = da 2.ª; 1 e 3 são assinaturas
    if (tipo === 2 || tipo === 0) f[tipo === 2 ? 2 : 1].set(id, { g2: tipo === 2, d: b.subarray(i + 5, i + 5 + n) });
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
  // tem de chegar ao registro mais novo sem passar duas vezes pelo mesmo sítio: se não chega, faltam dias e as contas sairiam folgadas
  for (let andou = 0, anterior = 0; ;) {
    const n = par(p + 2), dia = minutos(par(p + 4) * 65536 + par(p + 6));
    andou += n;
    // tamanho, data ou hora que não podem existir: não se adivinha, porque um bloco a menos daria horas a mais
    if (n < 14 || n % 2 || n > 2892 || andou > tam || dia % 1440 || dia <= anterior) throw new Error('incompleto');
    anterior = dia;
    const l = [];
    for (let k = 12; k + 1 < n; k += 2) {
      const v = par(p + k), fora = v >> 13 & 1, dupla = v >> 14 & 1;
      if ((v & 2047) >= 1440 || dia + (v & 2047) < (l.at(-1)?.de ?? 0)) throw new Error('incompleto');
      // cartão fora do tacógrafo e sem entrada manual: período desconhecido, conta como repouso
      l.push({ de: dia + (v & 2047), a: fora && !dupla ? REP : v >> 11 & 3, dupla: !fora && !!dupla });
    }
    dias.set(dia, l);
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
  if (![1, 2].some(g => f[g].has(0x0504))) throw new Error('Este arquivo não é de um cartão de condutor.');
  // um tacógrafo antigo só escreve na parte da 1.ª geração: vale a parte que tiver o dado mais novo
  let atos = [], qual = 2, incompleto = false;
  for (const g of [2, 1]) {
    if (!f[g].has(0x0504)) continue;
    try { const a = atividades(f[g].get(0x0504).d); if (a.length && (!atos.length || a.at(-1).de > atos.at(-1).de)) { atos = a; qual = g; } }
    catch (e) { incompleto ||= e.message === 'incompleto'; }
  }
  if (!atos.length) throw new Error(incompleto ? 'O arquivo do cartão está incompleto. Leia o cartão outra vez.' : 'O arquivo do cartão não tem atividades.');
  const parte = id => f[qual].get(id) ?? f[3 - qual].get(id), vs = parte(0x0505), ls = parte(0x0506);
  return { atos, veiculos: vs ? veiculos(vs) : [], locais: ls ? locais(ls) : [] };
}

const NOME = /\.(ddd|c1b|tgd|esm)$/i, MAXIMO = 4e6;
/** Abre o arquivo escolhido: o do cartão, ou um .zip com um ou mais. De vários, vale o que tem a atividade mais nova. */
export async function abrir(conteudo, nome) {
  if (!ehZip(conteudo)) {
    if (conteudo.byteLength > MAXIMO) throw new Error('Este arquivo não é de um cartão de condutor.');
    return { leitura: lerCartao(conteudo), nome };
  }
  const l = await abrirZip(conteudo, n => NOME.test(n), MAXIMO);
  if (!l.length) throw new Error('Este zip não tem nenhum arquivo de cartão de condutor (.ddd).');
  let melhor = null, erro = null;
  for (const { nome, dados } of l) {
    try { const leitura = lerCartao(dados.buffer), t = [leitura.atos.at(-1).de, horaDoNome(nome) ?? 0]; if (!melhor || t[0] > melhor.t[0] || (t[0] === melhor.t[0] && t[1] > melhor.t[1])) melhor = { leitura, nome, t }; }
    catch (e) { erro ??= e; }
  }
  if (!melhor) throw erro;
  return { leitura: melhor.leitura, nome: melhor.nome };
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
    j.matriculas = [...new Set(vs.filter((v, k) => v.de < j.ate && (v.ate ?? vs[k + 1]?.de ?? Infinity) > j.de).map(v => v.mat))].filter(Boolean);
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

/** "sem" = trabalhou uma parte sem o cartão: uma pausa de 3 h que ele mostra pode não ter sido pausa. */
function repousoDe(j, sem = false) {
  const h = j.repouso;
  if (h == null) return '';
  if (h >= R.LIMITES.semanalRegular) return 's45';
  if (h >= R.LIMITES.semanalReduzido) return 's24';
  // conta a parte do repouso que cabe nas 24 h (30 h com 2 condutores) desde o início da jornada
  const cabe = Math.min(h, (j.condutores === 2 ? 1800 : 1440) - (j.ate - j.de));
  if (cabe >= 660) return 'd11';
  if (cabe < 540) return '';
  let antes = j.atos[0].de, pausa = 0;
  for (const x of j.atos) { pausa = Math.max(pausa, x.de - antes); antes = x.ate ?? x.de; }
  return pausa >= 180 && !sem ? 'd39' : 'd9';
}

/** O último momento que o próprio arquivo mostra: até aí se sabe, depois não. */
function ultimoSinal({ atos, veiculos: vs, locais: ls }, agora) {
  return Math.min(agora, Math.max(atos.at(-1).de, ...vs.slice(-3).flatMap(v => [v.de, v.ate ?? 0]), ...ls.slice(-3).map(l => l.t)));
}
const PROVA = ['inicio', 'fim', 'conducao', 'martelos'];

/** Até onde o cartão sabe o que se passou numa jornada ainda aberta: o fim do último bloco, ou o começo do que está a correr. */
const sabidoAte = j => j.aberta ? Math.max(j.ate, j.atos.at(-1).de) : j.ate;
/** Uma pausa de tempo zero: ele disse que voltou dela, sem saber quando. A partir de "desde", o cartão já não o pode desmentir. */
const voltouDe = ([a, b], desde) => a === b && a >= desde - 5;
/**
 * As pausas de uma jornada seguida ao vivo: até onde o cartão sabe, valem as dele; daí em diante, as marcadas no aplicativo.
 * Uma pausa que ficou aberta e que o cartão mostra que já acabou deixa de travar a contagem, mesmo com o fim já posto.
 * Se o cartão acaba com ele parado e nada diz o contrário, está em pausa desde aí. Com "tarde" (o arquivo foi trazido bem depois de
 * lido, e entretanto pode ter voltado ao trabalho), só se sabe até à leitura: a pausa fecha aí, e "lida" diz que foi o cartão que a
 * fechou (pausaLida na página). Uma leitura mais nova pode esticar essa, nunca as que ele marcou. Com ate = onde o cartão o mostra a
 * parar (trabalhou sem ele), essa pausa também sai: já não há quem a prove.
 */
function pausasCertas(j, d, ate, terminou, tarde) {
  const l = [], sabe = sabidoAte(j), marcadas = d.pausas ?? [], dele = marcadas.find(([a, b]) => a === sabe && b === d.pausaLida), velha = dele?.[1] <= ate ? dele : null;
  let antes = j.de, pausa = null;
  for (const x of j.atos) if (x.a >= TRAB) { if (x.de > antes) l.push([antes, x.de]); antes = Math.max(antes, x.ate ?? x.de); }
  if (sabe > antes) l.push([antes, sabe]);
  // 5 min de folga: o toque no celular e o tacógrafo nunca batem certo. Se o cartão mostra que recomeçou depois do toque, não há folga
  const depois = marcadas.filter(p => p !== dele).filter(([a, b]) => b == null ? a >= (j.aberta ? sabe : sabe - 5) : b > sabe || (!j.aberta && voltouDe([a, b], sabe))).map(([a, b]) => a === b ? [a, b] : [Math.max(a, sabe), b]);
  if (!terminou && !j.aberta && ate > sabe && !depois.some(([a]) => a <= ate)) pausa = [sabe, depois.length || tarde ? ate : null];
  else pausa = velha ?? null;
  return { pausas: [...l, ...(pausa ? [pausa] : []), ...depois], lida: pausa?.[1] ?? null };
}

/**
 * Ele diz que não voltou a trabalhar desde "desde", a hora em que o cartão o mostra a parar. Com 7 h ou mais, ou já com outra
 * jornada começada, esta acabou aí; com menos, está em pausa. Devolve a página como deve ficar.
 */
export function ficouParado(dia, desde, agora, outra = false) {
  const d = { ...structuredClone(dia), pausas: [...(dia.pausas ?? []).filter(([a]) => a < desde), [desde, null]] };
  delete d.pausaLida; delete d.voltou;
  if (!d.fim && (outra || agora - desde >= 420)) d.fim = R.instante(desde).hora;
  return d;
}
/** Ele diz que voltou depois de "desde": se uma leitura mais nova ainda o mostrar parado desde aí, trabalhou sem o cartão. */
export const voltouAoTrabalho = (dia, desde) => ({ ...structuredClone(dia), voltou: desde });

/** Um acerto como [minuto, tempo, atividade]: os dois totais em separado, se foram escritos em minutos diferentes. */
const partes = x => x.partes ? [[...x.partes[0], COND], [...x.partes[1], TRAB]] : [[x.em, x.total, null]];
/** Condução ou martelos (sem atividade, os dois) que o cartão mostra nesta jornada até ao minuto t. */
const ateAo = (j, t, a) => j.atos.reduce((n, y) => n + (y.a >= TRAB && (a == null || y.a === a) && y.de < t ? Math.min(y.ate ?? t, t) - y.de : 0), 0);

/** Condução + martelos na página, sem o que veio de um cartão: onde ele não escreveu, vale o desta jornada. */
const escritos = (d, j) => ['conducao', 'martelos'].reduce((n, k) => n + ((d[k] !== d.doCartao?.[k] ? R.lerDuracao(d[k]) : null) ?? j[k]), 0);

/**
 * Trabalhou sem o cartão depois da hora em que este o mostra a parar? Dizem-no os totais que ele escreveu ou confirmou, a resposta
 * "Sim, voltei" ou o toque em "Voltei ao trabalho". Se sim, daí em diante o cartão não prova nada: nem pausa, nem fim, nem totais.
 */
function semCartao(d, j, ate) {
  const total = j.conducao + j.martelos, fim = R.jornada(d).fim;
  if (j.aberta || (fim != null && fim <= j.ate + 5)) return false; // ele diz que acabou onde o cartão diz
  return (d.acerto && Math.max(...partes(d.acerto).map(p => p[0])) > j.ate && d.acerto.total > total) || escritos(d, j) > total + (d.vivo && !(fim != null && d.acerto?.em >= fim) ? 0 : 5) || (d.voltou === j.ate && ate > (d.pausaLida ?? j.ate))
    || (d.pausas ?? []).some(p => voltouDe(p, j.ate) && p[0] <= ate) || (d.pausas ?? []).some(([, b]) => b != null && b !== d.pausaLida && b > j.ate + 5 && b <= ate && b - j.ate < 420);
}
/**
 * O que ele confirmou a mais do que o cartão mostra nesse mesmo minuto (antes de pôr o cartão, por exemplo). Cada total compara-se
 * no minuto em que foi escrito. Até 5 min é diferença de relógios.
 */
function aMais(d, j, visto) {
  const x = d?.acerto; if (!x || x.em > visto) return 0;
  const n = partes(x).reduce((n, [t, v, a]) => n + v - ateAo(j, Math.min(t, visto), a), 0);
  return n > 5 ? n : 0;
}

/**
 * Passa o cartão para as páginas. Não grava nada: devolve o que há para gravar. Traz todas as jornadas do cartão.
 * Só preenche o que está vazio ou o que já tinha vindo do cartão. O que foi escrito à mão fica, mas a página
 * guarda ao lado ("provado") o que o cartão mostra, para as contas não darem mais do que ele permite.
 * lido e agora em minutos UTC; lido = null quando não se sabe. "atual" = os blocos do último cartão trazido:
 * um arquivo mais antigo só preenche vazios.
 * parado = { id, desde }: o cartão acaba com ele parado e já passou tempo desde a leitura. Só ele sabe se voltou ao trabalho;
 * enquanto não disser, conta-se que sim.
 */
export function trazer(leitura, { dias, partida, lido, agora, atual = null }) {
  // se o cartão começa a meio de uma jornada, essa fica de fora: não se sabe quando começou
  const js = jornadas(leitura).filter((j, i) => i || j.de > leitura.atos[0].de);
  if (!js.length) throw new Error('O arquivo do cartão não tem jornadas.');
  const data = j => R.instante(j.de).data, primeira = data(js[0]), semHora = lido == null;
  lido = Math.max(lido ?? 0, ultimoSinal(leitura, agora));
  const ultima = js.at(-1), fresco = agora - lido <= 3 * 1440, trabalho = leitura.atos.filter(x => x.a >= TRAB && x.ate != null);
  const fimAtos = leitura.atos.at(-1), ate = fimAtos.ate ?? (fimAtos.a === REP ? Math.max(lido, fimAtos.de) : fimAtos.de);
  // também compara o último trabalho: a data de um arquivo copiado ou renomeado não diz quando o cartão foi lido
  const antigo = !!atual && (ate < atual.ate || (trabalho.at(-1)?.ate ?? 0) < (atual.t.at(-1)?.[1] ?? 0));
  const tarde = agora - ate > 5;
  const mapa = new Map(dias.map(d => [R.idDe(d), d])), mudadas = new Map(), usados = new Set();
  const r = { novas: 0, completadas: 0, diferentes: 0, divergentes: 0, semHora: semHora && !js.at(-1).aberta && lido - js.at(-1).ate < 420 };
  for (const j of js) {
    const dia = data(j);
    const hora = R.instante(j.de).hora, parou = !j.aberta && (j.repouso != null || lido - j.ate >= 420);
    if (antigo && !parou) continue; // nessa altura a jornada ia a meio: já há dados mais novos
    // a 2.ª página do dia só serve se a 1.ª já for de uma jornada que acabou antes desta: senão seria a mesma jornada, contada duas vezes
    const p1 = mapa.get(dia), p2 = mapa.get(dia + '_2'), cabe = d => d?.inicio ? Math.abs(R.lerHora(d.inicio) - R.lerHora(hora)) <= 180 : !d || (R.soDescanso(d) ?? Infinity) >= j.de, fim1 = p1 ? R.jornada(p1).fim : null;
    // nem a 1.ª serve se nela só há um repouso marcado antes desta jornada, ou se a 2.ª já tem este início
    const id = !usados.has(dia) && cabe(p1) && (p1?.inicio || !p2?.inicio || !cabe(p2)) ? dia : !usados.has(dia + '_2') && cabe(p2) && (usados.has(dia) || p2?.inicio || (fim1 != null && fim1 <= j.de)) ? dia + '_2' : null;
    if (!id) { r.diferentes++; continue; }
    usados.add(id);
    const velha = mapa.get(id), comInicio = velha && { ...velha, inicio: R.lerHora(velha.inicio) == null ? hora : velha.inicio }, fimDele = velha ? R.jornada(comInicio).fim : null;
    const fora = !!velha && semCartao(comInicio, j, ate), sabe = fora ? j.ate : ate; // até onde este cartão serve de prova
    const fechada = parou && !fora; // o fim, os Kms e o local do cartão são os de onde ele parou, e não os da jornada
    // até "visto", o cartão mostra o que ele fez (com um bloco ainda a correr, é até à leitura)
    const visto = j.aberta ? Math.max(lido, sabidoAte(j)) : j.ate, mais = aMais(velha, j, visto);
    // se ele acabou depois do que o cartão mostra, o repouso começou aí. Trabalhou sem o cartão e não se sabe até quando: não se sabe o repouso
    const real = j.repouso != null && fimDele > j.ate + 5 && fimDele < j.ate + j.repouso ? { ...j, ate: fimDele, repouso: j.repouso - (fimDele - j.ate) } : fora ? { ...j, repouso: null } : { ...j };
    // e acaba quando começou a jornada seguinte, que nas páginas pode ser antes do que o cartão mostra
    if (real.repouso != null) for (const x of dias) { const i = R.idDe(x) === id ? null : R.jornada(x).inicio; if (i > real.ate && i < real.ate + real.repouso - 5) real.repouso = i - real.ate; }
    // se começou antes, as 24 h contam daí
    const inicioDele = velha ? R.jornada(comInicio).inicio : null; if (inicioDele < j.de - 5 && inicioDele != null) real.de = inicioDele;
    const rep = repousoDe(real, fora || mais > 0 || (velha && Math.max(escritos(velha, j), velha.acerto?.total ?? 0) > j.conducao + j.martelos + 5));
    if (parou && fora && fimDele == null && !antigo) r.semFim = dia;
    const v = {
      inicio: hora, fim: fechada ? R.instante(j.ate).hora : '', conducao: hm(j.conducao), martelos: hm(j.martelos),
      matricula: j.matriculas.length === 1 ? j.matriculas[0] : '', kmSaida: j.km0 == null ? '' : String(j.km0), kmChegada: fechada && j.km1 != null ? String(j.km1) : '',
      saida: j.paisDe, chegada: fechada ? j.paisAte : '', repouso: rep, semanalHoras: rep[0] === 's' ? hm(real.repouso) : '',
    };
    const d = structuredClone(velha ?? R.paginaNova(id, [])), dc = { ...d.doCartao };
    // trabalhou sem o cartão, ou a página já tem o fim e o cartão foi lido antes dele: os totais do cartão são só até ali
    const parcial = fora || (velha && fimDele > Math.max(j.ate, sabe)), aMao = ['conducao', 'martelos'].some(k => d[k] !== '' && d[k] !== dc[k]);
    let mudou = !velha;
    // o que outra leitura tinha posto e já não tem prova sai: o repouso, se mudou a hora do fim; os Kms e o local, se trabalhou depois
    if (!antigo) for (const k of ['repouso', 'semanalHoras', ...(fora ? ['kmChegada', 'chegada'] : [])]) if (dc[k] && d[k] === dc[k] && v[k] === '') { d[k] = ''; delete dc[k]; mudou = true; }
    for (const [k, novo] of Object.entries(v)) {
      if (parcial && (aMao || antigo) && (k === 'conducao' || k === 'martelos')) continue; // não se juntam aos que ele escreveu, que são da jornada toda
      if (novo === '' || (d[k] !== '' && (antigo || d[k] !== dc[k]))) continue;
      if (d[k] !== novo) { d[k] = novo; mudou = true; }
      dc[k] = novo;
    }
    if (j.condutores === 2 && d.condutores !== 2 && !velha) d.condutores = 2;
    const provado = { ...d.provado }, semProva = fora && !antigo && !!(dc.fim || provado.fim); if (semProva) { delete provado.fim; delete dc.fim; }
    for (const k of PROVA) if (v[k] !== '' && !(antigo && provado[k])) provado[k] = v[k];
    const outraProva = semProva || PROVA.some(k => (provado[k] ?? '') !== (d.provado?.[k] ?? ''));
    // a contagem ao vivo acerta-se pelo cartão. Já fechada: o total é o dele até onde ele chega.
    // numa página fechada e escrita à mão, os dois totais são os da jornada até à hora do fim (se essa hora já passou)
    const cheia = aMao && !velha.vivo && fimDele != null && fimDele <= agora + 5 && ['conducao', 'martelos'].every(k => R.lerDuracao(d[k]) != null);
    const aberta = j === ultima && !fechada && !d.fim && !antigo, em = cheia ? Math.max(sabidoAte(j), fimDele) : aberta || (j.aberta && !antigo && R.jornada(d).fim < sabidoAte(j)) ? sabidoAte(j) : Math.max(j.ate, Math.min(sabe, R.jornada(d).fim ?? j.ate));
    // a página já tem o fim, mas o cartão ainda não mostra a jornada acabada: se ele mudar o fim para mais tarde, conta-se daqui até lá
    const porAcabar = !!velha && !aberta && !fechada && !antigo;
    // vale o cartão, mais o que ele confirmou ou escreveu além dele. Um acerto feito à mão mais tarde fica, se não for menos do que o cartão prova
    const depois = velha && !antigo ? R.comODepois(comInicio, sabidoAte(j), t => ateAo(j, t)) : null;
    const doCard = Math.max(j.conducao + j.martelos + mais, depois ?? 0), escrito = porAcabar && aMao && (cheia || !parcial) ? R.tempoTrabalho(d) ?? 0 : 0, total = escrito > doCard + 5 ? escrito : doCard, meu = d.acerto;
    const fica = antigo || (meu && ((meu.em === em && meu.total === total) || ((meu.em > visto || fora) && meu.em >= em && meu.total >= total)));
    const seguir = aberta || depois != null || (!antigo && (parcial && !cheia ? !aMao : porAcabar)); // com um total por escrever e o fim depois da leitura, não se sabe o que falta
    // fechou a página à mão, com os totais dele por confirmar: só se supõe que são os da jornada até esse minuto, nesta leitura e nas seguintes
    const suposto = !aberta && aMao && (!velha?.vivo || !!meu?.suposto);
    if ((seguir || velha?.vivo || (velha && !velha.fim)) && !fica) { d.acerto = { em, total, ...(suposto ? { suposto: true } : {}) }; mudou = true; }
    if (seguir && !d.vivo) { d.vivo = true; mudou = true; } // daí até ao fim conta tudo como trabalho, até ele escrever os dois totais
    if (aberta || (velha?.vivo && d.pausas && !antigo)) {
      const { pausas, lida } = pausasCertas(j, d, sabe, !aberta, tarde);
      if (JSON.stringify([pausas, lida]) !== JSON.stringify([d.pausas ?? [], d.pausaLida ?? null])) { d.pausas = pausas; if (lida == null) delete d.pausaLida; else d.pausaLida = lida; mudou = true; }
    }
    // sem a hora da leitura (ate = j.ate) não há pausa para fechar, mas a dúvida é a mesma
    if (aberta && !j.aberta && tarde && !fora && d.voltou !== j.ate && (ate > j.ate ? d.pausaLida === ate : true) && !(d.pausas ?? []).some(([, b]) => b == null || b > Math.max(ate, j.ate))) r.parado = { id, desde: j.ate };
    if (!mudou && !outraProva) continue;
    d.doCartao = dc; d.provado = provado;
    mudadas.set(id, d);
    if (!velha) r.novas++; else if (mudou) r.completadas++;
    if (velha && outraProva && R.divergencias(d)?.em.includes('trabalho')) r.divergentes++;
  }
  // Ponto de partida: a primeira segunda-feira que tem no cartão a semana de trás inteira. Só se faltar e se o cartão
  // for recente: com um arquivo velho faltariam dias nesta semana, e o saldo sairia maior do que o real.
  const desde = R.somarDias(R.segundaDe(primeira), 14), semAntes = R.somarDias(desde, -7);
  let novaPartida = null;
  if (!partida.data && !antigo && fresco && desde <= R.somarDias(R.segundaDe(data(ultima)), -7)) {
    const antes = js.filter(j => data(j) < desde);
    let red = 0;
    for (const j of [...antes].reverse()) { const x = repousoDe(j); if (x[0] === 's') break; if (x === 'd9') red++; }
    novaPartida = { data: desde, semana: '00:00', anterior: hm(antes.filter(j => data(j) >= semAntes).reduce((n, j) => n + j.conducao, 0)), dez: 0, reduzidos: Math.min(3, red) };
  }
  const corte = ate - 60 * 1440;
  const cartao = { de: Math.max(corte, leitura.atos[0].de), ate, t: trabalho.filter(x => x.ate > corte).map(x => [x.de, x.ate]), disponivel: leitura.atos.filter(x => x.a === DISP && x.ate > corte).map(x => [x.de, x.ate]), ultimo: [sabidoAte(ultima), ultima.aberta], jornadas: js.filter(j => j.ate > corte).map(j => [j.de, sabidoAte(j)]) };
  return { ...r, paginas: [...mudadas.values()], partida: novaPartida, cartao: antigo ? null : cartao, antigo, fresco, ultima: ultima.ate };
}

/** A data e a hora escritas no nome, como se fossem UTC: C_AAAAMMDD_HHMM_… ou NÚMERO_AAAAMMDD_HHMMSS_vu. */
function horaDoNome(nome) {
  const m = /(?:^|[_-])(20\d\d)(\d\d)(\d\d)[_-](\d\d)([0-5]\d)(?:[0-5]\d)?(?!\d)/.exec(nome ?? '');
  if (!m || +m[4] > 23 || !R.dataValida(`${m[1]}-${m[2]}-${m[3]}`)) return null;
  return Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5]) / 6e4;
}
/**
 * Quando o cartão foi lido, em minutos UTC, ou null se o nome não o diz: a data do arquivo muda ao copiar e não serve.
 * O nome leva a hora do celular, que ao ler podia estar noutro país. Conta a mais cedo das possíveis (1 h à frente de
 * Portugal, ou a diferença deste celular): assim o repouso nunca parece maior do que foi.
 */
export function lidoEm(nome, modificado, agora, desvio = t => -new Date(t * 6e4).getTimezoneOffset()) {
  const t = horaDoNome(nome);
  if (t == null) return null;
  return Math.min(t - Math.max(R.desvioLisboa(t) + 60, desvio(t)), agora, modificado > 0 ? Math.floor(modificado / 6e4) : Infinity);
}
