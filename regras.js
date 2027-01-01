// Contas do diário: horas, amplitude, condução, repousos e feriados.
// Sem tela nem armazenamento aqui, para poder ser testado sozinho.
// Base: Reg. (CE) 561/2006, arts. 4.º, 6.º e 8.º.
// As páginas guardam a hora de Portugal continental, em qualquer país: é assim que o Tachogram conta.
// As contas são feitas em minutos UTC, para saírem certas também nas noites em que a hora muda.

export const LIMITES = {
  diaria: 9 * 60, diariaMax: 10 * 60, dezPorSemana: 2,
  semanal: 56 * 60, bissemanal: 90 * 60, reduzidos: 3,
  semanalRegular: 45 * 60, semanalReduzido: 24 * 60, noite: 10 * 60,
};

const DIA = 1440;
const pad = n => String(n).padStart(2, '0');

// ---------- horas e durações ----------

/** Enquanto se digita: "1221" vira "12:21". */
export function formatarDigitado(texto) {
  const d = String(texto ?? '').replace(/\D/g, '').slice(0, 4);
  return d.length <= 2 ? d : d.slice(0, -2) + ':' + d.slice(-2);
}

/** Ao sair do campo: "9" vira "09:00", "629" vira "06:29". */
export function completar(texto) {
  const d = String(texto ?? '').replace(/\D/g, '').slice(0, 4);
  if (!d) return '';
  if (d.length <= 2) return pad(+d) + ':00';
  return pad(+d.slice(0, -2)) + ':' + d.slice(-2);
}

/** O mesmo para a condução e os martelos de um dia: "30" são 30 minutos, porque 30 horas não cabem num dia. */
export function completarDia(texto) {
  const d = String(texto ?? '').replace(/\D/g, '');
  return d.length === 2 && +d > 15 && +d < 60 ? '00:' + d : completar(texto);
}

/** "6:29" → 389. Vazio ou inválido → null. */
export function lerDuracao(texto) {
  const m = /^(\d{1,3}):(\d{2})$/.exec(String(texto ?? '').trim());
  if (!m || +m[2] > 59) return null;
  return +m[1] * 60 + +m[2];
}

export function lerHora(texto) {
  const v = lerDuracao(texto);
  return v == null || v >= DIA ? null : v;
}

export function fmtDuracao(min) {
  if (min == null) return '–';
  const a = Math.abs(Math.round(min));
  return (min < 0 ? '−' : '') + Math.floor(a / 60) + ':' + pad(a % 60);
}

// ---------- datas ("AAAA-MM-DD") ----------

export const numDia = iso => { const [a, m, d] = iso.split('-').map(Number); return Date.UTC(a, m - 1, d) / 864e5; };
export const isoDe = n => new Date(n * 864e5).toISOString().slice(0, 10);
export const somarDias = (iso, n) => isoDe(numDia(iso) + n);
/** 0 = segunda … 6 = domingo */
export const diaSemana = iso => (numDia(iso) + 3) % 7;
export const segundaDe = iso => somarDias(iso, -diaSemana(iso));
export function dataValida(iso) {
  return /^\d{4}-\d{2}-\d{2}$/.test(iso ?? '') && !Number.isNaN(numDia(iso)) && isoDe(numDia(iso)) === iso;
}
/** Minutos a somar ao UTC para ter a hora de Portugal: 60 do último domingo de março ao último de outubro. */
export function desvioLisboa(utc) {
  const ano = new Date(utc * 6e4).getUTCFullYear();
  const muda = mes => { const u = Date.UTC(ano, mes - 1, 31) / 864e5; return (u - (u + 4) % 7) * DIA + 60; };
  return utc >= muda(3) && utc < muda(10) ? 60 : 0;
}
export const lisboa = utc => utc + desvioLisboa(utc);
/** Hora de Portugal → UTC. Numa noite de outubro, da 01:00 às 02:00, a hora existe duas vezes: devolve as duas. */
const emUtc = local => { const c = [local - 60, local].filter(u => lisboa(u) === local); return c.length ? c : [local]; };
export const utcDe = (data, min) => emUtc(numDia(data) * DIA + min)[0];
export const horaRepetida = utc => utc != null && emUtc(lisboa(utc)).length > 1;
/** Instante em minutos UTC → { data, hora } na hora de Portugal. */
export function instante(utc) {
  const abs = lisboa(utc), n = Math.floor(abs / DIA);
  return { data: isoDe(n), hora: pad(Math.floor((abs - n * DIA) / 60)) + ':' + pad((abs - n * DIA) % 60) };
}
/** A próxima meia-noite de Portugal. */
const meiaNoite = utc => emUtc((Math.floor(lisboa(utc) / DIA) + 1) * DIA)[0];
export const agoraAbs = (ms = Date.now()) => Math.floor(ms / 6e4);

// ---------- páginas ----------
// Uma página por jornada, na data em que ela começou. Raramente começam duas no mesmo dia: a segunda leva "_2".

export const idDe = d => d.data + (d.parte === 2 ? '_2' : '');
export const lerId = id => ({ data: id.slice(0, 10), parte: id.endsWith('_2') ? 2 : 1 });
export const idValido = id => /^.{10}(_2)?$/.test(id ?? '') && dataValida(id.slice(0, 10));
export const porId = (a, b) => idDe(a) < idDe(b) ? -1 : 1;

/** Uma página só com CMR, notas ou Kms não é uma jornada. */
export const temTrabalho = d => !!(d.inicio || d.fim || d.fimAberto || tempoTrabalho(d) || d.pausas?.length || prova(d).inicio); // também a que só tem pausas marcadas ou só o cartão mostra
/** A jornada anterior e a seguinte a uma página. As contas de horas passam por cima das páginas sem trabalho. */
export function vizinhas(dias, id) {
  const l = dias.filter(temTrabalho).sort(porId);
  return { antes: l.filter(d => idDe(d) < id).at(-1), depois: l.find(d => idDe(d) > id) };
}

/** A jornada que está a decorrer: a última começada, se ainda não tem fim. */
export function emCurso(dias, agora) {
  const u = dias.filter(d => jornada(d).inicio <= agora && jornada(d).inicio != null).sort(porId).at(-1);
  return u && jornada(u).fim == null && agora < jornada(u).fimJanela ? u : null;
}

/** O fim já marcado, visto deste minuto: na hora repetida de outubro, se a segunda ainda não chegou, foi a primeira. */
const fimJa = (j, agora) => j.fim > agora && horaRepetida(j.fim) ? j.fim - 60 : j.fim;
/** Em que página entra o toque em "Agora". Devolve { id } ou { erro }. */
export function ondeMarcar(campo, idTela, dias, agora) {
  const pagina = id => dias.find(d => idDe(d) === id), hoje = instante(agora).data;
  if (campo === 'fim') {
    const t = pagina(idTela), j = t && jornada(t);
    // na página que está na tela, também serve para corrigir um fim já marcado
    if (j?.inicio != null && agora >= j.inicio && agora < j.fimJanela && agora <= ultimaHora(j.inicio) && !dias.some(d => jornada(d).inicio > j.inicio)) return { id: idTela };
    const c = emCurso(dias, agora);
    if (c && agora > ultimaHora(jornada(c).inicio)) return { erro: `A jornada que começou às ${c.inicio} já vai no dia seguinte e passou dessa hora. Escreva à mão a hora em que terminou.` };
    return c ? { id: idDe(c) } : { erro: 'Não há jornada aberta. Marque primeiro a hora em que iniciou.' };
  }
  const quando = d => jornada(d).inicio ?? soDescanso(d); // sem a hora do início, a página conta desde que ele marcou o repouso
  const ult = dias.filter(d => quando(d) != null && quando(d) <= agora).sort(porId).at(-1), fim = ult && (soDescanso(ult) ?? fimJa(jornada(ult), agora));
  if (fim != null && fim <= agora && agora - fim < 420)
    return { erro: `Você terminou às ${instante(fim).hora}, há ${fmtDuracao(agora - fim)}. Se foi só uma pausa, apague a hora do fim. Se é outra jornada, escreva a hora à mão.` };
  // com a jornada ainda aberta, só nos primeiros 15 min é que o toque corrige o início: depois apagava o que já trabalhou
  const aberta = ult && fim == null ? jornada(ult).inicio : null;
  if (aberta != null && (ult.data === hoje ? agora - aberta > 15 : agora - aberta < 420))
    return { erro: `A jornada que começou às ${instante(aberta).hora} está sem a hora do fim. Se já acabou, escreva essa hora e toque aqui outra vez. Se só voltou de uma pausa, não marque um início novo.` };
  const p1 = pagina(hoje), semFim = ult && fim == null && ult.data !== hoje ? ult.data : null;
  const id = p1 && (soDescanso(p1) != null || (p1.inicio && jornada(p1).fim != null && fimJa(jornada(p1), agora) <= agora)) ? hoje + '_2' : hoje;
  const la = pagina(id); // já tem a hora do fim: um início novo apagava o que está escrito, ou juntava duas jornadas numa
  if (la && lerHora(la.fim) != null) return { erro: lerHora(la.inicio) == null
    ? `A página de hoje tem a hora do fim, ${la.fim}, sem a hora do início. Escreva a que horas começou essa jornada e toque aqui outra vez. Se foi engano, apague a hora do fim.`
    : `A página de hoje já tem uma jornada das ${la.inicio} às ${la.fim}. Para não apagar essas horas, escreva a nova à mão.` };
  return { id, semFim };
}

// ---------- o repouso a correr ----------

/** Quanto tem de durar cada repouso, em minutos. No 3 + 9, as 3 h já foram durante a jornada: no fim faltam as 9. */
export const ALVO = { d11: 660, d39: 540, d9: 540, s45: LIMITES.semanalRegular, s24: LIMITES.semanalReduzido };
/** Sem a hora do início, o fim escrito pode ser de hoje ou de amanhã. "descanso" é o minuto em que ele tocou no repouso: enquanto bater com a hora do fim, sabe-se. */
export const soDescanso = d => lerHora(inicioDe(d)) == null && Number.isFinite(d.descanso) && instante(d.descanso).hora === d.fim ? d.descanso : null;
/** Desde quando está em repouso depois desta jornada: nunca antes do que as contas dizem, nem do último trabalho que o cartão mostra até "ate". null = não se sabe. */
function desdeQuando(d, cartao, ate) {
  if (trabalhoAberto(d)) return null;
  const { inicio, fim } = jornada(paraContas(d)), desde = inicio == null ? soDescanso(d) : fim == null ? null : Math.max(jornada(d).inicio == null ? fim : jornada(d).fim ?? fim, fim);
  if (desde == null) return null;
  const [em, aberto] = cartao?.ultimo ?? [];
  return aberto && em > desde && em < ate ? null : blocosDe(cartao).reduce((n, [a, b]) => a < ate ? Math.max(n, Math.min(b, ate)) : n, desde);
}
/**
 * O repouso que está a correr: o que ele marcou na última jornada, contado desde o fim dela. null = não há, já começou outra jornada,
 * não se sabe quando acabou, ou já passou um dia inteiro depois de completo. "peloCartao" = o cartão mostra trabalho já depois da hora do fim.
 */
export function repousoEmCurso(dias, agora, cartao = null) {
  const comecou = d => { const i = jornada(paraContas(d)).inicio ?? soDescanso(d); return i == null || i <= agora; };
  const u = dias.filter(temTrabalho).sort(porId).reverse().find(comecou), alvo = ALVO[u?.repouso], escrito = alvo ? desdeQuando({ ...u, inicio: u.inicio || prova(u).inicio, doCartao: null, provado: null, soEscrito: true }) : null, desde = alvo ? desdeQuando(u, cartao, agora) : null;
  if (desde == null || (desde > agora && !horaRepetida(desde)) || agora - desde > alvo + DIA) return null;
  return { id: idDe(u), tipo: u.repouso, desde, alvo, feito: Math.max(0, agora - desde), acaba: desde + alvo, falta: desde + alvo - agora, peloCartao: desde - escrito > 5 };
}
/** Quando fecham as 24 h de uma jornada. Se começou na hora que se repete em outubro não se sabe em qual das duas: vale a mais tarde. */
const fecho24 = inicio => emUtc(lisboa(inicio)).at(-1) + DIA;
/** O mesmo para uma página: se o cartão mostra que começou mais tarde do que está escrito, vale a hora do cartão, para não fechar cedo demais. */
const fechoDe = d => { const a = jornada(d).inicio, b = jornada({ ...d, inicio: prova(d).inicio }).inicio; return fecho24(Math.max(a, b ?? a)); };
/** As próximas 05:00 do relógio, se for de madrugada; senão, o próprio minuto. Nas noites em que a hora muda não basta somar. */
const aposAs5 = utc => relogioDe(utc) < 300 ? emUtc(Math.floor(lisboa(utc) / DIA) * DIA + 300)[0] : utc;
/**
 * Com a jornada de "inicio" a "fim" e o repouso a acabar em "acaba", quando pode começar outra sem somar no limite noturno.
 * Em cada 24 h com trabalho noturno: só quando fecharem. Nas outras: só importa não começar entre as 0 e as 5 h.
 * "outras" = as de jornadas mais antigas, ainda abertas (ver "outras24"). "manda" = as 24 h que obrigam a esperar.
 */
export function voltaSemSomar(inicio, fim, acaba, outras = [], fecha = fecho24(inicio)) {
  const esta = { inicio, fecha, noturna: tocaNoite(inicio, Math.max(fim, inicio + 1)) };
  let volta = acaba, manda = null, livre5 = false;
  for (let x; (x = [esta, ...outras].find(y => y.fecha > volta && (y.noturna || relogioDe(volta) < 300)));) {
    volta = x.noturna ? x.fecha : Math.min(aposAs5(volta), x.fecha); manda = x; livre5 = volta < x.fecha;
  }
  return { fecha: esta.fecha, noturna: esta.noturna, livre5, volta, manda, esta };
}
/** As 24 h das jornadas de trás ainda abertas em "de", para a jornada "dia", de "inicio" a "fim". null = falta a hora do início de uma delas. */
function outras24(dias, dia, inicio, fim, de) {
  const sai = []; let deNoite = tocaNoite(inicio, Math.max(fim, inicio + 1));
  for (const p of dias.filter(x => temTrabalho(x) && idDe(x) < idDe(dia) && x.data >= somarDias(dia.data, -3)).sort(porId).reverse()) {
    const c = paraContas(p), j = jornada(c), fecha = j.inicio == null ? null : fechoDe(c);
    if (j.inicio == null || duvidaInicio(p)) { if (Math.min(inicio, utcDe(p.data, DIA - 1)) + DIA > de) return null; continue; } // começou nesse dia, o mais tarde às 23:59
    deNoite ||= tocaNoite(j.inicio, Math.max(j.fim ?? Math.min(inicio, j.inicio + j.lim.a9), j.inicio + 1));
    if (fecha > de) sai.push({ inicio: j.inicio, fecha, noturna: deNoite });
  }
  return sai;
}
/** Ainda há repousos reduzidos para gastar depois desta jornada? null = não se sabe quantos já usou. Com 2 condutores o repouso é sempre de 9 h. */
export function haReduzido(dias, partida, dia) {
  if (dia.condutores === 2) return true;
  const { n, minimo } = reduzidosPior(dias, partida, dia);
  return (n ?? minimo) >= LIMITES.reduzidos ? false : n == null ? null : true;
}
/** Parando em "fim" a jornada em curso: a volta com 11 h e, se ainda houver reduzidos, com 9. null = falta a hora do início de uma jornada de trás. */
export function voltaSeParar(dias, partida, dia, fim) {
  const c = paraContas(dia), { inicio } = jornada(c), fecha = fechoDe(c), outras = outras24(dias, dia, inicio, fim, fim + 540);
  return outras && { v11: voltaSemSomar(inicio, fim, fim + 660, outras, fecha), v9: haReduzido(dias, partida, dia) ? voltaSemSomar(inicio, fim, fim + 540, outras, fecha) : null };
}
/** O 3 + 9 só vale com 3 h de pausa seguidas: as que o cartão mostra, as que ele marcou ou, sem nada disso, se cabem nas horas da página. Têm sempre de caber com os totais. Sem eles nem pausas à vista, não vale. */
const cabem3h = d => {
  const p = paraContas(d), j = jornada(p), { inicio, fim } = j;
  const livre = j.amplitude - (lerDuracao(p.conducao) ?? NaN) - (lerDuracao(p.martelos) ?? NaN);
  if (inicio == null || fim == null || livre < 180) return false;
  if (lido && lido.de <= inicio && lido.ate >= fim) {
    let ate = inicio; for (const [a, b] of blocos) if (b > inicio && a < fim) { if (a - ate >= 180) return true; ate = Math.max(ate, b); }
    return fim - ate >= 180;
  }
  if (d.pausas?.length) return d.pausas.some(([a, b]) => b - a >= 180);
  return livre >= 180;
};
/** O repouso a correr como conta mesmo: marcou 9 h (ou um 3 + 9 em que as 3 h não cabem), mas já gastou os três reduzidos, e tem de fazer 11. */
export function repousoCerto(dias, r, agora, partida) {
  const d = r && dias.find(x => idDe(x) === r.id);
  if (!d || r.semReduzido || !(r.tipo === 'd9' || (r.tipo === 'd39' && !cabem3h(d))) || haReduzido(dias, partida, d) !== false) return r;
  return { ...r, alvo: ALVO.d11, acaba: r.desde + ALVO.d11, falta: r.desde + ALVO.d11 - agora, semReduzido: true };
}
/**
 * A hora em que pode voltar sem o trabalho novo somar com o que já fez: o fim do repouso ou o fecho das 24 h, o que for mais tarde.
 * "r" = repousoEmCurso. "prende" = são as 24 h que mandam, e não o repouso. "livre5" = não é noturna: basta não começar entre as 0 e as 5 h.
 * "outra" = o início da jornada mais antiga cujas 24 h mandam. "semReduzido" = marcou 9 h mas já gastou os três: conta-se com 11.
 * "resta" = o que ainda cabe nas 10 h se voltar antes; null = não se sabe. Devolve null se não há limite noturno, ou { semInicio } se falta a hora
 * do início ({ semInicio, data } se é a de uma jornada de trás).
 */
export function horaDeVoltar(dias, r, agora, cartao = null, partida = null) {
  const d = r && dias.find(x => idDe(x) === r.id);
  if (!d || ehSemanal(r.tipo)) return null; // um repouso semanal passa sempre das 24 h
  const n = noite(d, null, agora, cartao);
  if (!n || duvidaInicio(d)) return { semInicio: true };
  const { acaba, semReduzido = false } = repousoCerto(dias, r, agora, partida), fim = Math.max(r.desde, n.fim ?? r.desde), outras = outras24(dias, d, n.inicio, fim, acaba);
  if (!outras) return { semInicio: true, deTras: true };
  let v = voltaSemSomar(n.inicio, fim, acaba, outras, n.fecha);
  if (v.volta < agora) { const ja = voltaSemSomar(n.inicio, fim, agora, outras, n.fecha); if (ja.volta > agora) v = ja; } // já podia, mas entretanto fez-se madrugada
  const certa = !r.peloCartao && !outras.length && n.trabalho != null, x = v.manda ?? v.esta;
  return v.noturna || v.manda || semReduzido ? { volta: v.volta, acaba, fecha: x.fecha, noturna: v.noturna, prende: v.volta > acaba, livre5: v.livre5, falta: v.volta - agora, semReduzido,
    outra: x === v.esta ? null : x.inicio, resta: certa ? LIMITES.noite - n.trabalho : null } : null;
}
/**
 * Os minutos (UTC) em que o alarme do celular deve tocar: 15 minutos antes de ter de parar, e quando pode voltar. 0 = sem alarme.
 * Numa pausa não há hora de parar: muda a cada minuto, e volta a haver quando ele marcar a volta. Sem contas certas, não se arma nada.
 */
export const ANTES_DE_PARAR = 15;
export function horasDoAlarme(dias, partida, agora, cartao = null) {
  const c = emCurso(dias, agora), certo = m => m > agora ? m : 0;
  if (c) {
    if (pausaAberta(c) != null || trabalhoAoVivo(c, agora) == null || jaComecouOutra(dias, c, agora)) return { parar: 0, voltar: 0 };
    const p = aindaPosso(aoVivo(c, agora), vizinhas(dias, idDe(c)).antes, dias, partida, agora, cartao);
    return { parar: !p || p.falta ? 0 : certo(agora + limiteDoTrabalho(p).resta - ANTES_DE_PARAR), voltar: 0 };
  }
  const r = repousoEmCurso(dias, agora, cartao), v = horaDeVoltar(dias, r, agora, cartao, partida);
  return { parar: 0, voltar: !r || v?.semInicio ? 0 : certo(v?.volta ?? r.acaba) };
}
/** O minuto em que começou a pausa em que ele está, ou null. Pode ter sido já o fim da jornada. */
export const pausaAgora = (d, agora) => { const p = pausaAberta(d); return p != null && p < agora && p >= jornada(horasCertas(d)).inicio ? p : null; };
/**
 * Em que página entra o toque num repouso. "corre" = a jornada dela ainda não tem fim, e o toque põe-lho. "pausa" = ver
 * pausaAgora.
 */
export function ondeDescansar(idTela, dias, agora, cartao = null) {
  const pagina = id => dias.find(d => idDe(d) === id), deHoje = lerId(idTela).data === instante(agora).data, c = emCurso(dias, agora);
  let id = idTela;
  if (deHoje && !(pagina(id) && temTrabalho(pagina(id)))) { // página de hoje ainda sem nada: é da jornada que está a acabar, do repouso que está a correr ou da que acabou há pouco
    const r = repousoEmCurso(dias, agora, cartao), u = dias.filter(d => jornada(d).inicio != null && jornada(d).inicio <= agora).sort(porId).at(-1), fim = u ? fimJa(jornada(u), agora) : null;
    if (c) id = idDe(c); else if (r?.falta > 0) id = r.id; else if (fim != null && fim <= agora && agora - fim < 420) id = idDe(u);
  }
  const d = pagina(id), aberta = !!c && idDe(c) === id && agora <= ultimaHora(jornada(c).inicio); // depois disso, a hora do toque seria lida como a da véspera
  const semHoras = !aberta && deHoje && id === idTela && lerHora(d?.inicio) == null && lerHora(d?.fim) == null && !jaComecouOutra(dias, lerId(id), agora);
  return { id, corre: aberta || semHoras, pausa: aberta ? pausaAgora(d, agora) : null };
}
/** A página com o repouso marcado e, se a jornada ainda corria, com o fim em "ate". */
export function comRepouso(d, tipo, ate = null) {
  const r = { ...structuredClone(d), repouso: tipo };
  if (ate == null) return r;
  r.fim = instante(ate).hora;
  if (lerHora(r.inicio) == null) r.descanso = ate;
  return r;
}
/** As horas do repouso semanal: as que ele escreveu ou, sem elas, do fim desta jornada ao início da seguinte. null = não se sabe. */
export function horasDoSemanal(dias, dia, cartao = null) {
  if (!ehSemanal(dia.repouso)) return null;
  const s = vizinhas(dias, idDe(dia)).depois, ate = s ? jornada(paraContas(s)).inicio : null, desde = desdeQuando(dia, cartao, ate ?? -Infinity);
  return lerDuracao(dia.semanalHoras) ?? (ate != null && desde != null && ate > desde ? ate - desde : null);
}

// ---------- jornada (amplitude e repouso seguinte) ----------

export function jornada(dia) {
  const dupla = dia.condutores === 2;
  const lim = dupla ? { a11: 19 * 60, a9: 21 * 60, janela: 30 * 60 } : { a11: 13 * 60, a9: 15 * 60, janela: 24 * 60 };
  const ini = lerHora(dia.inicio), fim = lerHora(dia.fim);
  const r = { dupla, lim, inicio: null, ate11: null, ate9: null, fimJanela: null, fim: null, amplitude: null, repouso9: null, repouso11: null, estado: 'vazio' };
  if (ini != null) {
    r.inicio = utcDe(dia.data, ini);
    r.ate11 = r.inicio + lim.a11;
    r.ate9 = r.inicio + lim.a9;
    r.fimJanela = r.inicio + lim.janela;
    r.estado = 'aberta';
  }
  if (fim != null) {
    const l = numDia(dia.data) * DIA + fim, quando = [...emUtc(l), ...emUtc(l + DIA)]; // hoje ou depois da meia-noite
    r.fim = r.inicio == null ? quando[0] : quando.find(u => u >= r.inicio);
    r.fim = emUtc(lisboa(r.fim)).at(-1); // na noite de outubro em que a hora se repete não se sabe qual das duas foi: vale a mais tarde, que dá menos repouso
    r.repouso9 = r.fim + 9 * 60;
    r.repouso11 = r.fim + 11 * 60;
    if (r.inicio != null) {
      r.amplitude = r.fim - r.inicio;
      r.estado = r.amplitude <= lim.a11 ? 'regular' : r.amplitude <= lim.a9 ? 'reduzido' : 'excedido';
    }
  }
  return r;
}

// ---------- trabalho noturno ----------
// Decreto-Lei n.º 84/2026, art. 22.º: se o trabalho apanhar algum minuto entre as 0 e as 5 h, não pode passar
// de 10 h (condução + outro trabalho, sem pausas nem disponibilidade) em cada 24 h.
// As 24 h contam do início da jornada (entendimento da ACT). Com repouso de 9 h, o começo da jornada seguinte
// ainda cai dentro delas: a lei não o diz às claras, aqui conta-se por segurança.

const totalDe = d => { const c = lerDuracao(d.conducao), m = lerDuracao(d.martelos); return c == null && m == null ? null : (c ?? 0) + (m ?? 0); };
const maior = (a, b) => a == null ? b : b == null ? a : Math.max(a, b);

/**
 * O que o cartão mostra desta jornada, mesmo que a página tenha outra coisa escrita à mão.
 * É um mínimo: na página fica o que foi escrito, nas contas vale o que for mais apertado.
 */
const prova = d => ({ ...d.doCartao, ...d.provado, ...depoisDoFim(d) });
/** O último cartão lido, para "prova". Nem todas as contas o recebem, e nenhuma pode esquecer que ele mostra trabalho depois da hora do fim. */
/** Tudo o que no cartão não é repouso: trabalho, disponibilidade e, com duração zero, o fim de cada jornada e o do que ainda estava a correr. */
const blocosDe = c => [...(c?.t ?? []), ...(c?.disponivel ?? []), ...[...(c?.jornadas ?? []).map(x => x[1]), c?.ultimo?.[0]].filter(Number.isFinite).map(m => [m, m])].sort((x, y) => x[0] - y[0]);
let lido = null, blocos = [], vistos = new Map(), paginas = () => [], comecos = null;
export function usarCartao(cartao) { lido = cartao; blocos = blocosDe(cartao); vistos = new Map(); }
/** "ler" devolve as páginas todas. Chama-se outra vez sempre que uma muda: o que já é de outra página não é trabalho depois do fim desta. */
export function usarPaginas(ler) { paginas = ler; comecos = null; vistos = new Map(); }
const inicioDe = d => lerHora(d.inicio) != null ? d.inicio : d.provado?.inicio || d.doCartao?.inicio;
/**
 * Se o cartão mostra atividade já depois da hora do fim escrita, na mesma jornada: { ate: até que hora, aberto: "sim" se ainda ia a meio }.
 * Serve também quando o cartão foi lido antes de ele escrever o fim, ou quando a página e o cartão não têm o mesmo início.
 * Se a jornada continua noutra página (fechou numa pausa e abriu outra), o que vem daí em diante é dessa.
 * Sem a hora do início, conta-se do minuto em que ele tocou no repouso.
 */
function depoisDoFim(d) {
  if (!lido || d.soEscrito || lerHora(d.fim) == null) return null;
  const inicio = inicioDe(d), mostrado = d.provado?.inicio || d.doCartao?.inicio, id = idDe(d), toque = soDescanso(d), chave = [id, inicio, mostrado, d.fim, d.condutores, toque].join();
  if (lerHora(inicio) == null && toque == null) return null;
  if (!vistos.has(chave)) {
    const j = toque == null ? jornada({ ...d, inicio }) : { inicio: toque, fim: toque }, [em, aberto] = lido.ultimo ?? [];
    comecos ??= paginas().map(x => [idDe(x), jornada({ ...x, inicio: inicioDe(x) }).inicio]).filter(x => x[1] != null);
    const outra = Math.min(...comecos.filter(([i, de]) => i !== id && de > j.inicio).map(x => x[1])); // sem nenhuma, é infinito
    let u = null; // onde acaba o que o cartão mostra desta jornada
    // com 7 h ou mais de repouso, a seguinte já é outra. O cartão guardado por uma versão antiga não diz onde começa cada uma: conta-se do último trabalho
    // (a que começa no cartão até 3 h depois do início escrito, ou à hora que ele já mostrou para esta página, é ela mesma)
    const dele = lerHora(mostrado) == null ? null : jornada({ ...d, inicio: mostrado }).inicio;
    const esta = s => toque == null && (s - j.inicio <= 180 || s === dele);
    const nova = a => lido.jornadas ? lido.jornadas.some(([s]) => s > j.fim && s <= a && !esta(s)) : a >= j.fim && a - (u ?? j.fim) >= 420;
    for (const [a, b] of blocos) if (b > j.inicio) { if (a >= outra - 15 || nova(a)) break; u = Math.max(u, Math.min(b, outra)); } // 15 min: o relógio dele e o do tacógrafo não batem certo
    const ate = Math.min(u, ultimaHora(j.inicio));
    vistos.set(chave, u > j.fim ? { ate: instante(ate).hora, ateEm: ate, ...(aberto && u === em ? { aberto: 'sim' } : {}) } : null);
  }
  return vistos.get(chave);
}
export const conducaoDe = d => maior(lerDuracao(d.conducao), lerDuracao(prova(d).conducao));
/** Condução + martelos. null = nada lançado. O que não está escrito conta pelo menos o que o cartão mostra. */
export function tempoTrabalho(d) {
  const c = prova(d), v = k => lerDuracao(d[k]) == null ? c[k] : d[k];
  return maior(totalDe({ conducao: v('conducao'), martelos: v('martelos') }), totalDe(c));
}
/**
 * "conducao" ou "martelos" por escrever: vazio, ou escrito de maneira que não se lê ("01:60"). O cartão só o diz se mostra a jornada
 * até ao fim e o outro total não passa do dele: um cartão lido a meio, ou com trabalho a menos, só dá um mínimo.
 */
function porEscrever(d, campo) {
  if (lerDuracao(d[campo]) != null) return false;
  const c = prova(d), outro = campo === 'martelos' ? 'conducao' : 'martelos';
  return lerHora(c.fim) == null || lerDuracao(c[campo]) == null || (lerDuracao(d[outro]) ?? 0) > (lerDuracao(c[outro]) ?? 0);
}

const hm = n => pad(Math.floor(n / 60)) + ':' + pad(n % 60);

// ---------- contagem ao vivo ----------
// O app não ouve o tacógrafo. Com a jornada aberta, conta tudo como trabalho desde o início, menos as pausas marcadas
// ("pausas": [[início, fim ou null], …] em minutos UTC). Quando a condução e os martelos são confirmados juntos, ou vêm
// do cartão, "acerto" guarda { em: o minuto, total: condução + martelos nesse minuto }, e a contagem segue daí.
// "vivo" marca as jornadas seguidas assim: ao fechar, o que foi contado não se perde (ver "contado").

/** Ele diz que já voltou da pausa aberta, sem saber quando: ela fica sem tempo nenhum, e tudo desde aí conta como trabalho. */
export const voltouDaPausa = d => ({ ...structuredClone(d), pausas: d.pausas.map(([a, b]) => [a, b ?? a]) });
/** Desde quando está em pausa, ou null. */
export const pausaAberta = dia => { const u = dia.pausas?.at(-1); return u && u[1] == null ? u[0] : null; };
/** Minutos em pausa em [de, ate). O que duas pausas têm em comum (o relógio do celular pode andar para trás) conta uma vez só. */
export function pausasEntre(dia, de, ate) {
  let n = 0, visto = de;
  for (const [a, b] of [...(dia.pausas ?? [])].sort((x, y) => x[0] - y[0])) { const f = Math.min(b ?? ate, ate); n += Math.max(0, f - Math.max(a, visto)); visto = Math.max(visto, f); }
  return n;
}
const correndo = (j, agora) => j.inicio != null && j.fim == null && agora >= j.inicio && agora < j.fimJanela;

/** O acerto que só se supôs pela hora do fim ("suposto") deixa de valer se ele a apaga: os totais podiam ser de antes. */
export const supostoSemFim = d => !!d.acerto?.suposto && lerHora(d.fim) == null;
/** Condução + martelos do início até "ate": o último acerto e, daí em diante, tudo menos as pausas. Nunca menos do que está escrito ou no cartão. */
function contar(dia, j, ate) {
  const x = supostoSemFim(dia) ? null : dia.acerto, a = x && x.em >= j.inicio && x.em <= ate ? x : { em: j.inicio, total: 0 };
  return Math.max(tempoTrabalho(dia) ?? 0, a.total + ate - a.em - pausasEntre(dia, a.em, ate));
}
/** Condução + martelos até este minuto, pelo que se sabe. null = a jornada não está em curso. */
export function trabalhoAoVivo(dia, agora) {
  const j = jornada(horasCertas(dia));
  return correndo(j, agora) ? contar(dia, j, agora) : null;
}
/**
 * A página da jornada em curso com o trabalho contado até este minuto. As outras ficam como estão.
 * "porSaber" = os minutos contados que ainda não estão escritos: podem ter sido condução ou martelos.
 */
export function aoVivo(dia, agora) {
  const t = trabalhoAoVivo(dia, agora), c = conducaoDe(dia);
  return t == null ? dia : { ...dia, conducao: c == null ? '' : hm(c), martelos: hm(t - (c ?? 0)), porSaber: t - (tempoTrabalho(dia) ?? 0) };
}
/**
 * Escreveu ele mesmo os dois totais, com mais trabalho do que o cartão mostra até à hora do fim dele, e o cartão mostra mais algum
 * depois, até "fimReal": soma-se. "ateAo(t)" = o que o cartão mostra desta jornada até ao minuto t. Devolve o total, ou null se não é
 * o caso: se não cabem até essa hora é ela que está errada, e se batem com o cartão todo e a diferença é de minutos já são os da
 * jornada inteira. Com mais do que isso pode ser coincidência: conta-se pelo pior, e a página pede para os confirmar.
 */
export function comODepois(d, fimReal, ateAo, folga = 5) {
  if (['conducao', 'martelos'].some(k => lerDuracao(d[k]) == null || d[k] === d.doCartao?.[k])) return null;
  const { inicio, fim } = jornada({ ...d, inicio: inicioDe(d) }), dele = totalDe(d);
  if (inicio == null || fim == null || fimReal - fim <= folga || dele > fim - inicio + 5) return null;
  // se os confirmou já depois dessa hora, são até ao minuto em que o fez. Um acerto no minuto em que o cartão acaba, com o total do cartão, é do cartão
  const tudo = ateAo(fimReal), x = d.acerto, antes = ateAo(x?.total === dele && !x.suposto && !(x.em === fimReal && dele === tudo) ? Math.max(fim, x.em) : fim);
  if (fimReal - fim <= 5) return tudo > antes ? dele + tudo - antes : null; // tão pouco não se pergunta, mas soma-se sempre
  return dele > antes + 5 && tudo > antes && (tudo - antes > 15 || Math.abs(dele - tudo) > 5) ? dele + tudo - antes : null;
}
/**
 * Numa jornada já fechada, o trabalho contado até ao fim, se for mais do que o escrito: porque foi seguida ao vivo, ou porque o cartão
 * mostra mais depois da hora do fim. Vale nas contas até os dois totais serem confirmados depois do fim. null = os totais escritos bastam.
 */
export function contado(dia) {
  const h = horasCertas(dia), j = jornada(h), depois = noCartaoDepois(dia, j);
  if (depois != null && !dia.vivo) return depois;
  if (!dia.vivo || j.fim == null || (j.inicio == null && !dia.acerto)) return null;
  // sem o início, conta-se do último acerto em diante. Se esse trabalho cabe todo depois da hora do fim, o fim pode ter sido já depois
  // da meia-noite: conta-se que foi. Se confirmou os totais só depois de acabar, isto dá trabalho a mais, nunca a menos
  if (j.inicio == null && dia.acerto.em - dia.acerto.total >= j.fim) j.fim = finsPossiveis(h)[1];
  // já confirmado depois do fim: vale esse total até ele confirmar outro. Mudar só um dos dois campos não tira horas.
  // Uma pausa que ficou aberta antes do fim: não se sabe quando voltou, e conta como trabalho.
  const t = Math.max(depois ?? 0, dia.acerto?.em >= j.fim ? dia.acerto.total : contar({ ...dia, pausas: dia.pausas?.filter(p => p[1] != null) }, j, j.fim));
  return t > (tempoTrabalho(dia) ?? -1) ? t : null;
}
/** O total com o que o cartão mostra depois da hora do fim escrita. Até "folga" minutos é diferença de relógios, e não se pergunta nada. */
function noCartaoDepois(dia, j, folga) { return !lido || j.fim == null || j.inicio == null ? null : comODepois(dia, j.fim, t => trabalhoEntre(lido, j.inicio, t), folga); }
/** Os dois escritos, e não menos do que o cartão já provou nem mais de 24 h: se são, não são os do tacógrafo. */
const totaisEscritos = d => lerDuracao(d.conducao) != null && lerDuracao(d.martelos) != null && totalDe(d) >= (totalDe(prova(d)) ?? 0) && totalDe(d) <= DIA;
/**
 * O acerto que resulta de escrever os totais, ou null. Mudar só um não confirma o outro: os dois têm de ser escritos
 * com menos de 15 minutos de diferença. "escritos" = { conducao, martelos }: quando cada um foi escrito. O acerto gasta-os:
 * para outro, é preciso escrever os dois outra vez. em = quando escreveu o primeiro. Se não foram escritos no mesmo minuto,
 * "partes" = [[minuto, condução], [minuto, martelos]]: o cartão compara cada um com o que ele próprio mostra nesse minuto.
 */
export function acertoDosDois(dia, escritos) {
  const { conducao: c, martelos: m } = escritos;
  if (!totaisEscritos(dia) || c == null || m == null || Math.abs(c - m) > 15) return null;
  delete escritos.conducao; delete escritos.martelos;
  return { em: Math.min(c, m), total: tempoTrabalho(dia), ...(c !== m ? { partes: [[c, lerDuracao(dia.conducao)], [m, lerDuracao(dia.martelos)]] } : {}) };
}
/** Os dois totais estão escritos, mas a contagem não os usa: só ele pode dizer se são os do tacógrafo agora. */
export function porConfirmar(dia, agora) {
  if (!totaisEscritos(dia)) return false;
  return trabalhoAoVivo(dia, agora) != null ? dia.acerto?.total !== tempoTrabalho(dia) : contado(dia) != null;
}
/** Uma jornada aberta que está em pausa há 7 h ou mais já acabou, quando a pausa começou. */
export function fimPelaPausa(dias, agora) {
  const u = dias.filter(d => jornada(d).inicio != null && jornada(d).inicio <= agora).sort(porId).at(-1), p = u && !u.fim ? pausaAberta(u) : null;
  return p != null && p >= jornada(horasCertas(u)).inicio && agora - p >= 420 ? { id: idDe(u), fim: instante(p).hora } : null;
}
/** Do resultado de aindaPosso, o limite que manda no trabalho todo, e não só na condução. */
export const limiteDoTrabalho = p => p.limites.find(l => !['dia', 'semana', 'bissemanal'].includes(l.tipo));
/**
 * O que se pode dizer que sobra de umas 24 h, sem prometer mais do que a conta toda. "p" = o resultado de aindaPosso, ou null
 * se a jornada não está em curso. null = falta informação: não se diz número nenhum.
 */
export const sobraCerta = (p, resta) => p?.falta || resta == null ? null : p ? Math.min(resta, limiteDoTrabalho(p).resta) : resta;

/**
 * A página com as horas que o cartão mostra, se as escritas forem mais folgadas ou se faltar a do início. Se o cartão já o mostra a
 * trabalhar antes do início escrito, o escrito está errado. O dia em que o fim cai depende do início: vale o mais tarde.
 */
function horasCertas(d) {
  const c = prova(d), r = { ...d }, ini = lerHora(d.inicio), ini2 = lerHora(c.inicio), fimCom = (inicio, fim) => jornada({ ...d, inicio, fim }).fim;
  if (ini2 != null && (ini == null || ini2 < ini)) r.inicio = c.inicio;
  if (lerHora(d.fim) == null) return r;
  if (soDescanso(d) != null) { if (c.ate) r.fim = c.ate; return r; } // sem início nenhum: "ate" já é depois do toque
  const dele = ini2 == null ? r.inicio : c.inicio, meu = Math.max(fimCom(r.inicio, d.fim), fimCom(dele, d.fim)),
    // o fim que o cartão mostra ou, lido com a jornada ainda por acabar, até onde ele prova que trabalhou
    [outro, hora] = [c.fim, c.ate].filter(h => lerHora(h) != null).map(h => [fimCom(dele, h), h]).sort((a, b) => b[0] - a[0])[0] ?? [null];
  if (outro > meu) r.fim = hora;
  // do início escrito a esse fim são 24 h ou mais: está errado, vale o do cartão
  if (jornada(r).fim !== Math.max(meu, outro)) r.inicio = c.inicio;
  return r;
}
/**
 * A hora em que o cartão mostra trabalho começado já depois do fim escrito, e que ficou sem fim no cartão. Não se sabe quando acabou:
 * a hora escrita está errada, e só ele a pode acertar. null = não é o caso.
 */
export const trabalhoAberto = d => { const { aberto, ate } = prova(d); return aberto && lerHora(d.fim) != null && ate !== d.fim && horasCertas(d).fim === ate ? ate : null; };
/** Escreveu que começou mais de 3 h antes do que o cartão mostra: ou trabalhou sem o cartão, ou é engano. Só ele sabe. null = não há dúvida. */
export const duvidaInicio = d => { const cartao = prova(d).inicio, a = lerHora(d.inicio), b = lerHora(cartao); return a != null && b != null && b - a > 180 ? { data: d.data, id: idDe(d), escrito: d.inicio, cartao } : null; };
/**
 * A página depois de ele dizer que começou mesmo à hora escrita: o cartão deixa de contar para essa hora. Daí até ao início que o cartão
 * mostra trabalhou sem ele: conta tudo menos as pausas, por cima do que já estava contado, até confirmar os dois totais.
 */
export function comecouMesmo(d) {
  const r = structuredClone(d), q = duvidaInicio(d);
  if (!q) return r;
  for (const k of ['provado', 'doCartao']) if (r[k]) delete r[k].inicio;
  const de = jornada(d).inicio, ate = jornada({ ...d, inicio: q.cartao }).inicio, mais = (em, total) => ({ em, total: Math.min(DIA, total + ate - de - pausasEntre(d, de, ate)) });
  const fechada = !d.vivo && lerHora(d.fim) != null; // na que não foi seguida ao vivo, o total está nos campos
  r.vivo = true; // mesmo sem a hora do fim: quando ele a escrever, conta tudo até lá
  if (fechada && !incompleta(d)) r.acerto = mais(fimNasContas(r) ?? jornada(r).fim, tempoTrabalho(d));
  else if (d.acerto) r.acerto = mais(d.acerto.em, d.acerto.total);
  return r;
}
/**
 * O fim que veio do cartão deixa de valer se ele escreveu mais trabalho do que o cartão mostra: esse trabalho foi sem o cartão, e pode
 * ter sido depois. Tira da página o fim e o que o cartão disse desse fim. Não conta o que ele já tinha confirmado antes dessa hora,
 * nem até 5 minutos, que é arredondamento, nem mais de 24 h, que é engano. Devolve a hora que tirou, ou null se não mexeu.
 */
export function tirarFimDoCartao(d) {
  const { fim } = d, j = fim && fim === d.doCartao?.fim ? jornada(horasCertas(d)) : null, t = tempoTrabalho(d) ?? 0; if (j?.fim == null || t > DIA) return null;
  if (t - Math.max(totalDe(prova(d)) ?? 0, d.acerto?.em <= j.fim ? d.acerto.total : 0) <= 5) return null;
  d.doCartao = { ...d.doCartao };
  for (const k of ['fim', 'repouso', 'semanalHoras', 'kmChegada', 'chegada']) if (d[k] && d[k] === d.doCartao[k]) { d[k] = ''; delete d.doCartao[k]; }
  if (d.provado) { d.provado = { ...d.provado }; delete d.provado.fim; }
  return fim;
}
/**
 * Guarda um acerto novo, depois de tirarFimDoCartao não ter tirado nada. O acerto de antes podia explicar o trabalho a mais (foi feito
 * até à hora do fim); o novo, confirmado depois dessa hora, já não o diz. Nesse caso a hora do fim fica, e passa a ser dele.
 */
export function novoAcerto(d, a) {
  d.acerto = a;
  if (tirarFimDoCartao(structuredClone(d))) { d.doCartao = { ...d.doCartao }; delete d.doCartao.fim; }
}
/** A página já sem esse fim, ou sem o que o cartão desmente ("fimAberto"), sem mexer nela: as contas não esperam que ela seja gravada. */
const semFimDuvidoso = d => {
  const fimAberto = d && trabalhoAberto(d), c = d && { ...d };
  return fimAberto ? { ...c, fim: '', vivo: true, fimAberto } : c && tirarFimDoCartao(c) ? c : d;
};
/** O trabalho escrito não cabe entre o início e o fim: alguma das horas está errada. */
export const naoCabe = d => { const { amplitude } = jornada(d); return amplitude != null && (totalDe(d) ?? 0) > amplitude + 5; };
/** O último minuto que ainda se lê como sendo desta jornada: menos de 24 h depois do início, também no relógio (na noite de março são só 23 h). */
const ultimaHora = inicio => inicio + DIA - 1 - Math.max(0, lisboa(inicio + DIA) - lisboa(inicio) - DIA);
/** A página como entra nas contas: nunca com menos trabalho nem com horas mais folgadas do que o cartão ou os totais mostram. */
export function paraContas(d) {
  d = semFimDuvidoso(d);
  const r = horasCertas(d), cond = conducaoDe(d), vivo = contado(d) ?? noCartaoDepois(d, jornada(r), 0), total = maior(tempoTrabalho(d), vivo);
  // o que está por escrever fica por escrever, a não ser que se saiba o total
  if (cond != null && cond !== lerDuracao(d.conducao) && (vivo != null || !porEscrever(d, 'conducao'))) r.conducao = hm(cond);
  else if (cond == null && vivo != null) r.conducao = '00:00'; // sabe-se o total: está todo nos martelos
  // o trabalho não cabe entre o início e o fim: acabou mais tarde, pelo menos o que falta
  const j = jornada(r); if (j.amplitude != null && (total ?? 0) > j.amplitude + 5) r.fim = instante(j.inicio + Math.min(total, ultimaHora(j.inicio) - j.inicio)).hora;
  if (total != null && total !== totalDe(r) && (vivo != null || !porEscrever(d, 'martelos'))) r.martelos = hm(total - (cond ?? 0));
  return r;
}

/** Sem a hora do início, o dia do fim sabe-se pelo toque no repouso. null = não se sabe quando acabou. */
export const fimNasContas = d => { const toque = trabalhoAberto(d) ? null : soDescanso(d); return toque == null ? jornada(paraContas(d)).fim : Math.max(toque, depoisDoFim(d)?.ateEm ?? toque); };

/** Em que é que o cartão e a página não batem: 'trabalho' (o cartão tem mais) e 'horas' (5 minutos ou mais de diferença). */
export function divergencias(d) {
  const p = prova(d), sai = [], c = { ...p, fim: p.fim || (!p.aberto && horasCertas(d).fim === p.ate ? p.ate : '') }, longe = k => { const a = lerHora(d[k]), b = lerHora(c[k]); if (a == null || b == null) return false; const x = Math.abs(a - b); return Math.min(x, DIA - x) >= 5; };
  if (conducaoDe(d) !== lerDuracao(d.conducao) || tempoTrabalho(d) !== totalDe(d)) sai.push('trabalho');
  if (longe('inicio') || longe('fim')) sai.push('horas');
  return sai.length ? { em: sai, inicio: c.inicio ?? '', fim: c.fim ?? '', conducao: c.conducao ?? '', martelos: c.martelos ?? '' } : null;
}

const relogioDe = utc => { const l = lisboa(utc); return ((l % DIA) + DIA) % DIA; };
/** Há algum minuto entre as 0 e as 5 h em [de, ate)? */
export const tocaNoite = (de, ate) => relogioDe(de) < 300 || ate - 1 >= meiaNoite(de);

/** Onde vai a jornada: o fim lançado, ou o minuto que está a começar, se ainda está aberta. null = página antiga sem fim. */
const ateOnde = (j, agora) => j.fim ?? (agora >= j.inicio && agora < j.fimJanela ? agora + 1 : null);

/** As pausas já fechadas de uma página, em minutos. */
const pausasFechadas = (d, de = -Infinity, ate = Infinity) => pausasEntre({ pausas: d.pausas?.filter(p => p[1] != null) }, de, ate);
/** Seguida ao vivo e sem a hora do fim: os totais são só até ao último acerto. */
const semFim = d => !!d.vivo && jornada(d).fim == null;
/** Falta a condução ou os martelos: não se sabe quanto trabalhou, a não ser que a condução já passe das 10 h ou ocupe a jornada toda. */
function incompleta(d) {
  if (semFim(d) || porEscrever(d, 'conducao')) return true;
  const c = conducaoDe(d), j = jornada(d);
  return porEscrever(d, 'martelos') && c <= LIMITES.noite && !(j.amplitude != null && c >= j.amplitude - pausasFechadas(d, j.inicio, j.fim));
}

/**
 * As 24 h que começam no início de "dia", juntando o que a jornada seguinte já trabalhou dentro delas.
 * Pelos totais de cada jornada, a parte da seguinte tem um mínimo e um máximo. Com o cartão lido, é exata.
 * estado: livre (não é noturna), falta (a condução ou os martelos por escrever), ok, talvez, passou.
 */
export function noite(dia, seguinte, agora, cartao = null) {
  dia = paraContas(dia); seguinte &&= paraContas(seguinte);
  const j = jornada(dia);
  if (j.inicio == null) return null;
  const fecha = fechoDe(dia);
  const r = { inicio: j.inicio, fim: j.fim, fecha, propria: tocaNoite(j.inicio, ateOnde(j, agora) ?? j.inicio + 1), entra: false, trabalho: (j.fim != null || seguinte) && incompleta(dia) ? null : tempoTrabalho(dia), min: null, max: null, resta: null };
  let noturna = r.propria, oMin = 0, oMax = 0;
  const s = seguinte ? jornada(seguinte) : null;
  if (s?.inicio != null && s.inicio < fecha && s.inicio >= (j.fim ?? j.inicio)) {
    r.entra = true;
    const ate = ateOnde(s, agora), w = tempoTrabalho(seguinte) ?? 0;
    noturna ||= tocaNoite(s.inicio, Math.min(fecha, ate ?? s.inicio + 1));
    oMax = Math.min(w, Math.min(fecha, ate ?? fecha) - s.inicio);
    oMin = ate == null ? 0 : Math.max(0, Math.min(oMax, w - Math.max(0, ate - fecha)));
    if (cartao && cartao.de <= j.inicio && cartao.ate >= Math.min(fecha, s.fim ?? Infinity) && (s.fim == null || mostraTudo(cartao, s, w))) {
      // o que está escrito a mais do que no cartão também pode ter sido dentro das 24 h
      const aMais = w - trabalhoEntre(cartao, s.inicio, s.fim ?? cartao.ate) - (s.fim == null ? Math.max(0, agora - cartao.ate - pausasEntre(seguinte, cartao.ate, agora)) : 0);
      oMin = trabalhoEntre(cartao, s.inicio, fecha); oMax = Math.max(oMin, Math.min(oMax, oMin + Math.max(0, aMais)));
    }
  }
  if (r.trabalho != null) { r.min = r.trabalho + oMin; r.max = r.trabalho + oMax; r.resta = LIMITES.noite - r.max; }
  r.estado = !noturna ? 'livre' : r.trabalho == null ? 'falta' : r.min > LIMITES.noite ? 'passou' : r.max > LIMITES.noite ? 'talvez' : 'ok';
  return r;
}

/** A última jornada depois desta página que já começou (ou que não se sabe quando). Daí em diante, quanto ainda pode trabalhar só se diz na página dela. */
export function jaComecouOutra(dias, dia, agora) {
  const comecou = d => { const i = jornada(paraContas(d)).inicio; return i == null || i <= agora; };
  return dias.filter(d => idDe(d) > idDe(dia) && temTrabalho(d)).sort(porId).reverse().find(comecou) ?? null;
}
/**
 * As 24 h de uma página do diário, com o que a jornada seguinte já trabalhou até este minuto.
 * "duvida" = a hora do início da seguinte não bate com o cartão: fica só o que é desta jornada.
 * "segue" = a seguinte já começou e as 24 h ainda estão abertas: o que sobra não se mostra aqui, só na página dela.
 */
export function noiteDe(dias, dia, agora, cartao) {
  const s = vizinhas(dias, idDe(dia)).depois, n = noite(dia, s && aoVivo(s, agora), agora, cartao);
  if (!n || !s) return n;
  const q = duvidaInicio(s), duvida = q && jornada(s).inicio < n.fecha && (n.propria || tocaNoite(jornada(s).inicio, n.fecha)) ? q : null, r = duvida ? noite(dia, null, agora, cartao) : n;
  return { ...r, duvida, segue: agora < r.fecha ? jaComecouOutra(dias, dia, agora) : null };
}

/** Depois de terminar: o que acontece se recomeçar com 9 h de repouso. null = as 24 h já fecharam, sem risco. */
export function recomeco(n) {
  if (n?.fim == null || n.entra) return null;
  const cedo = n.fim + 9 * 60;
  if (cedo >= n.fecha || (!n.propria && !tocaNoite(cedo, n.fecha))) return null;
  // Se a jornada em si não é noturna, basta não trabalhar entre as 0 e as 5 h.
  return { cedo, livre5: !n.propria && relogioDe(cedo) < 300 && relogioDe(n.fecha) > 300 };
}

/** Condução + martelos do cartão em [de, ate). cartao = { de, ate, t: [[início, fim], …] } em minutos UTC. */
export const trabalhoEntre = (cartao, de, ate) => cartao.t.reduce((n, [a, b]) => n + Math.max(0, Math.min(b, ate) - Math.max(a, de)), 0);

/**
 * O Tachogram também abre períodos de 24 h no meio da jornada, a partir de cada bloco de trabalho.
 * Devolve o mais apertado { resta, ate } para a jornada em curso, ou null se nenhum aperta.
 * "paginas" = [[início, fim], …] das jornadas que o cartão não mostra, ou a que faltam minutos: não se sabe a que horas foi esse trabalho.
 */
export function noiteTachogram(cartao, dia, agora, paginas = []) {
  const j = jornada(dia);
  if (!cartao || j.inicio == null) return null;
  const feito = tempoTrabalho(dia) ?? 0, noturna = tocaNoite(j.inicio, Math.max(agora, j.inicio) + 1), meia = meiaNoite(agora);
  let pior = null;
  for (const [b] of cartao.t) {
    const fecha = b + DIA;
    if (b >= j.inicio || fecha <= agora) continue;
    let resta = LIMITES.noite - trabalhoEntre(cartao, b, j.inicio) - feito;
    if (!noturna && !cartao.t.some(([x, y]) => x >= b && x < j.inicio && tocaNoite(x, y)) && !paginas.some(([x, y]) => y > b && tocaNoite(Math.max(x, b), y))) {
      if (meia >= fecha) continue;
      resta = Math.max(resta, meia - agora); // só conta se passar da meia-noite
    }
    if (resta < fecha - agora && (!pior || resta < pior.resta)) pior = { resta, ate: fecha };
  }
  return pior;
}

/** O cartão mostra o trabalho que está na página, a menos de 15 minutos? Se mostra menos do que isso, houve trabalho sem cartão e a conta exata não serve. */
const mostraTudo = (cartao, j, feito) => trabalhoEntre(cartao, j.inicio, j.fim) >= (feito ?? 0) - 15;
/**
 * A última jornada que o cartão mostra antes de "ate" é a desta página sem início, com o trabalho que está nela?
 * As jornadas separam-se por 7 h de paragem. A 2.ª página do dia só pode ser a 2.ª que o cartão mostra a começar nesse dia.
 */
function ultimaNoCartao(cartao, d, ate) {
  const js = []; // da última para trás
  for (const [a, b] of cartao.t.filter(([a]) => a < ate).reverse()) {
    const f = Math.min(b, ate), u = js.at(-1);
    if (u && u.de - f < 420) { u.de = a; u.n += f - a; continue; }
    if (u && instante(u.de).data !== d.data) break;
    js.push({ de: a, fim: f, n: f - a });
  }
  const u = js[0];
  return !!u && instante(u.de).data === d.data && js.filter(x => instante(x.de).data === d.data).length === (d.parte === 2 ? 2 : 1)
    && (lerHora(d.fim) == null || finsPossiveis(d).some(f => Math.abs(f - u.fim) < 15)) && u.n >= (tempoTrabalho(d) ?? 0);
}
/** O cartão lido cobre esta jornada inteira? */
const noCartao = (cartao, j, feito) => !!cartao && j.fim != null && cartao.de <= j.inicio && cartao.ate >= j.fim && mostraTudo(cartao, j, feito);

/**
 * O mesmo sem o cartão: das páginas só se sabe o total de uma jornada de trás, não a que horas foi o trabalho.
 * Conta o pior caso (tudo no fim dela, em "f"), para nunca prometer mais do que cabe. "feito" = o que já trabalhou depois dela.
 */
function piorCaso(f, total, deNoite, feito, agora) {
  const meia = meiaNoite(agora), b = Math.max(f - total, (deNoite ? agora : meia) - DIA + 1);
  if (b >= f) return null;
  const resta = LIMITES.noite - Math.min(total, f - b) - feito, r = { resta: deNoite ? resta : Math.max(resta, meia - agora), ate: b + DIA };
  return r.resta < r.ate - agora ? r : null;
}

/** Página com trabalho mas sem a hora do início: o mais tarde que pode ter acabado, se a seguinte começou em "seg". */
function fimMaisTarde(antes, ja, seg) {
  if (ja.fim != null) { const [hoje, amanha] = finsPossiveis(antes); return amanha <= seg ? amanha : Math.min(hoje, seg); }
  return Math.min(seg, utcDe(somarDias(antes.data, 2), 0));
}
/** Sem a hora do início, o fim pode ser do dia da página ou do seguinte: os dois, em UTC (na mudança da hora o dia não tem 24 h). */
function finsPossiveis(d) { const l = numDia(d.data) * DIA + lerHora(d.fim); return [emUtc(l).at(-1), emUtc(l + DIA).at(-1)]; }

// ---------- sem 9 h de repouso, o dia não recomeça ----------
// As páginas separam-se com 7 h ou mais de paragem, mas o repouso diário tem pelo menos 9 h (Reg. 561/2006, art. 4.º e 8.º).
// Com menos, a condução do dia e a amplitude seguem da jornada anterior.

/** Quando começou a última pausa até "ate": até aí de certeza que ainda não tinha acabado, mesmo que passe das 15 h. */
const ultimaPausa = (d, ate) => Math.max(-Infinity, ...(d.pausas ?? []).map(p => p[0]).filter(p => p >= (jornada(d).inicio ?? -Infinity) && p <= ate));
/**
 * Quanto parou entre duas jornadas seguidas, em minutos. Sem a hora do fim da primeira ou a do início da segunda, o máximo que
 * pode ter sido. Sem a do início da primeira não se sabe se o fim já foi no dia seguinte: conta que sim, se couber. null = não se sabe.
 */
export function paragem(a, b) {
  const x = jornada(a), i = inicioMaisTarde(b);
  if (i == null || (x.inicio == null && x.fim == null)) return null;
  if (x.inicio == null) { const [hoje, amanha] = finsPossiveis(a); return i - (amanha <= i ? amanha : hoje); }
  return i - (x.fim ?? Math.max(x.inicio + (tempoTrabalho(a) ?? 0) + pausasFechadas(a, x.inicio, i), ultimaPausa(a, i)));
}
/** A hora do início ou, sem ela, a última a que pode ter começado para caberem o trabalho e as pausas até ao fim. A página é do dia em que começou. */
function inicioMaisTarde(d) {
  const j = jornada(d);
  if (j.inicio != null || j.fim == null) return j.inicio;
  const [hoje, amanha] = finsPossiveis(d), pausas = d.pausas ?? [], ate = fim => Math.min(fim - (tempoTrabalho(d) ?? 0) - pausasEntre(d, -Infinity, fim), ...pausas.map(p => p[0]));
  return pausas.some(p => p[0] >= hoje) || ate(hoje) < utcDe(d.data, 0) ? ate(amanha) : ate(hoje);
}
export const emSeguida = (a, b) => { const p = paragem(a, b); return p != null && p < 540; };
/** As jornadas que contam com esta para o limite do dia, da primeira até ela. */
export function periodo(dias, dia) {
  const l = dias.filter(d => temTrabalho(d) && idDe(d) < idDe(dia)).sort(porId), sai = [dia];
  while (l.length && emSeguida(paraContas(l.at(-1)), paraContas(sai[0]))) sai.unshift(l.pop());
  return sai;
}

/** Quando começou, para a amplitude: a hora das contas ou a escrita, se for mais cedo (o fim pode estar errado, e as contas largam o início escrito). */
const maisCedo = d => { const a = jornada(d).inicio, b = jornada(paraContas(d)).inicio; return a == null || b == null ? b : Math.min(a, b); };
/**
 * A jornada como conta para a amplitude. Sem 9 h de repouso antes, segue desde o início da anterior: nesse caso traz também
 * "desde", "anterior" (a página de trás) e "parou" (os minutos entre as duas). desde = null: falta a hora do início da primeira.
 */
export function jornadaSeguida(dias, dia) {
  const j = jornada(dia), junto = periodo(dias, dia), so = junto.length < 2;
  if (j.inicio == null) return j;
  const certa = jornada(horasCertas(dia)), a = so ? jornada(paraContas(dia)).inicio : maisCedo(junto[0]), desde = a == null ? null : Math.min(a, certa.inicio), { fim } = certa, { lim } = j;
  const amplitude = fim == null || desde == null ? null : fim - desde;
  if (so && desde === j.inicio && fim === j.fim) return j; // senão, o cartão mostra que começou antes ou acabou depois do que está escrito
  const r = { ...j, desde, ...(so ? {} : { anterior: junto.at(-2), parou: paragem(paraContas(junto.at(-2)), paraContas(dia)) }) };
  if (desde == null) return { ...r, ate11: null, ate9: null, fimJanela: null, amplitude: null, estado: 'aberta' };
  return { ...r, ate11: desde + lim.a11, ate9: desde + lim.a9, fimJanela: desde + lim.janela, amplitude,
    estado: amplitude == null ? 'aberta' : amplitude <= lim.a11 ? 'regular' : amplitude <= lim.a9 ? 'reduzido' : 'excedido' };
}
/**
 * O mais que pode ter conduzido numa jornada que já não está em curso: o que está escrito e, se falta a condução ou se foi seguida
 * ao vivo sem confirmar os totais, tudo o que não se sabe se foi martelos. Sem as horas, conta 15 h (21 h com 2 condutores).
 */
export function conducaoPior(d) {
  const c = conducaoDe(d), t = tempoTrabalho(d) ?? 0, j = jornada(horasCertas(d));
  if (!porEscrever(d, 'conducao') && !d.vivo) return c;
  // só descontam as pausas de dentro da jornada: uma fechada por engano na manhã seguinte não tira nada
  let max = d.vivo && j.amplitude != null ? contado(d) ?? t : (j.amplitude ?? j.lim.a9) - (j.inicio == null ? 0 : pausasFechadas(d, j.inicio, j.fim ?? j.inicio + j.lim.a9));
  // sem a hora do fim, também o que já tinha confirmado e daí em diante: uma pausa que o cartão mostra pode ter sido trabalho sem ele
  if (d.vivo && j.inicio != null && j.fim == null) max = Math.max(max, contar({ ...d, pausas: d.pausas?.filter(p => p[1] != null) }, j, Math.max(j.inicio + j.lim.a9, d.acerto?.em ?? 0)));
  return (c ?? 0) + Math.max(0, max - t);
}

/** Fora de Portugal há 1 h de diferença e a lei não diz que relógio vale: avisa quem está a menos de 1 h do limite. */
export const pertoDaNoite = n => n != null && !n.propria && (relogioDe(n.inicio) < 360 || (n.fim != null && relogioDe(n.fim - 1) >= 1380));

// ---------- condução: semana e duas semanas ----------
// "partida" = o que já tinha sido feito antes de começar a usar o app:
// { data, semana:"34:03", anterior:"40:00", dez:1, reduzidos:0 }

const conta = (dia, partida) => !partida?.data || dia.data >= partida.data;

/** Falta uma hora de que depende saber se houve 9 h de repouso entre as duas. */
const incerta = (a, b) => { const x = jornada(a); return (x.inicio == null || x.fim == null || jornada(b).inicio == null) && numDia(b.data) - numDia(a.data) <= 2; };
/**
 * Soma de uma semana (segunda a domingo), até "ate" inclusive. total = null quando falta informação.
 * "pior": nos dias de 10 h ("dez") conta também os que podem ter sido e não dá para saber, com o mais que podem ter conduzido. E duas
 * jornadas de mais de 9 h contam duas, mesmo que pelas horas escritas pareçam seguidas: uma delas pode estar errada.
 */
export function somaSemana(dias, partida, segunda, ate = somarDias(segunda, 6), pior = false) {
  const domingo = somarDias(segunda, 6);
  const lista = dias.filter(d => d.data >= segunda && d.data <= domingo && d.data <= ate);
  const contam = lista.filter(d => conta(d, partida));
  const s = { total: null, dez: null, trabalho: 0, km: 0, semConducao: [], lancado: 0 };
  // duas jornadas sem 9 h de repouso pelo meio são um dia só para as 9 e as 10 h
  let dez = 0, seguida = 0, anterior = null;
  for (const d of contam.sort(porId)) {
    if (!temTrabalho(d)) continue;
    const a = anterior && paraContas(anterior), b = paraContas(d), talvez = pior && a && incerta(a, b);
    if (a && !talvez && !emSeguida(a, b)) seguida = 0;
    anterior = d;
    const c = conducaoDe(d);
    if (porEscrever(d, 'conducao')) s.semConducao.push(d.data);
    if (c == null && !pior) continue;
    s.lancado += c ?? 0;
    const soma = seguida + (pior ? conducaoPior(d) : c), passou = soma > LIMITES.diaria;
    if (passou && (pior || seguida <= LIMITES.diaria)) dez++;
    seguida = passou && pior ? 0 : soma; // no pior caso, cada vez que passa das 9 h conta um dia de 10 h, mesmo sem repouso pelo meio
  }
  for (const d of lista) { s.trabalho += tempoTrabalho(d) ?? 0; s.km += kmTotal(d) ?? 0; }
  if (partida?.data) {
    const s0 = segundaDe(partida.data), antes = somarDias(s0, -7);
    if (segunda > s0) { s.total = s.lancado; s.dez = dez; }
    else if (segunda === s0) {
      const b = lerDuracao(partida.semana);
      if (b != null && ate >= partida.data) s.total = b + s.lancado;
      if (partida.dez != null && ate >= partida.data) s.dez = partida.dez + dez;
    } else if (segunda === antes) s.total = lerDuracao(partida.anterior);
  }
  return s;
}

/** Saldos no fim do dia "ate". Sem histórico suficiente devolve null: nunca inventa saldo. */
export function saldos(dias, partida, ate) {
  const seg = segundaDe(ate);
  const atual = somaSemana(dias, partida, seg, ate);
  const ant = somaSemana(dias, partida, somarDias(seg, -7));
  const r = { atual, anterior: ant, semana: null, bissemanal: null, limitadoPor: null, proxima: null };
  if (atual.total != null) r.proxima = Math.min(LIMITES.semanal, LIMITES.bissemanal - atual.total);
  if (atual.total != null && ant.total != null) {
    const por56 = LIMITES.semanal - atual.total;
    r.bissemanal = LIMITES.bissemanal - ant.total - atual.total;
    r.semana = Math.min(por56, r.bissemanal);
    r.limitadoPor = r.bissemanal < por56 ? '90' : '56';
  }
  r.reduzidos = reduzidosUsados(dias, partida, ate);
  return r;
}

export const ehSemanal = rep => rep === 's45' || rep === 's24';

/** Repousos diários reduzidos desde o último repouso semanal. null = não dá para saber. */
export function reduzidosUsados(dias, partida, ate) {
  let n = 0;
  const antes = dias.filter(d => d.data <= ate).sort(porId).reverse();
  for (const d of antes) {
    if (ehSemanal(d.repouso)) return n;
    if (!conta(d, partida)) break;
    if (d.repouso === 'd9') n++;
  }
  if (!partida?.data || partida.reduzidos == null || ate < partida.data) return null;
  return n + partida.reduzidos;
}

/**
 * Os reduzidos como entram em "quanto ainda posso". O que está marcado só vale se as horas das páginas o confirmarem:
 * - repouso diário: tem de caber nas 24 h (30 h com 2 condutores) desde o início da jornada; se não cabe, ou falta uma hora, é reduzido;
 * - com menos de 9 h entre duas jornadas, conta-as como uma só e também cada uma por si, e vale o que der mais: uma hora pode estar errada;
 * - semanal: recomeça a conta, mas só com 24 h de paragem. Sem estar marcado não recomeça: pode faltar uma página pelo meio.
 * Devolve também os dias dos reduzidos que não estavam marcados e, em "semanal", a última paragem que podia recomeçar a conta e não
 * recomeçou, com os reduzidos contados até aí. n = null: falta o ponto de partida.
 */
function reduzidosPior(dias, partida, dia) {
  const tras = dias.filter(d => idDe(d) < idDe(dia)).sort(porId), datas = [], horas = d => jornada(paraContas(d));
  const antes = d => tras.filter(x => temTrabalho(x) && idDe(x) < idDe(d)).at(-1), d9 = l => l.filter(d => d.repouso === 'd9').length;
  // duas seguidas sem 9 h de repouso são uma só, mas só com as horas todas: na dúvida, cada página conta por si
  const comeco = (d, curto) => { for (let a; (a = antes(d));) { const x = horas(a); if (x.inicio == null || x.fim == null || !(horas(d).inicio - x.fim < 540) || horas(d).inicio == null) break; d = a; curto?.(a); } return d; };
  let n = 0, semanal = null;
  for (let seg = comeco(dia); ;) {
    const a = antes(seg), entre = tras.filter(d => conta(d, partida) && idDe(d) < idDe(seg) && (!a || idDe(d) >= idDe(a)));
    const parou = a ? paragemMinima(paraContas(a), paraContas(seg)) : Infinity, marcado = entre.some(d => ehSemanal(d.repouso));
    if (marcado && parou >= LIMITES.semanalReduzido - 5) return { n, datas, semanal };
    if (!a || !conta(a, partida)) { n += d9(entre); break; }
    if (marcado || parou >= LIMITES.semanalReduzido) semanal ??= { data: (entre.filter(d => ehSemanal(d.repouso)).at(-1) ?? a).data, marcado, n };
    const curtos = [], primeira = comeco(a, x => curtos.push(x)), marcados = d9([...tras.filter(d => conta(d, partida) && idDe(d) >= idDe(primeira) && idDe(d) < idDe(a)), ...entre]);
    const naoCabe = x => !d9(entre) && parou < LIMITES.semanalReduzido && !cabeRepouso(tras.filter(d => temTrabalho(d) && idDe(d) >= idDe(x) && idDe(d) <= idDe(a)), seg);
    const juntas = naoCabe(primeira), solta = naoCabe(a), porSi = curtos.length + d9(entre) + solta, separa = porSi > marcados + juntas;
    if (separa ? solta : juntas) datas.unshift(a.data);
    if (separa) for (const x of curtos) if (x.repouso !== 'd9') datas.unshift(x.data);
    n += separa ? porSi : marcados + juntas; seg = primeira;
  }
  return { n: !partida?.data || partida.reduzidos == null || dia.data < partida.data ? null : n + partida.reduzidos, minimo: n, datas, semanal };
}
/** O menos que pode ter parado entre duas jornadas: a primeira acabou o mais tarde possível (às 15 h, ou 21 h com 2 condutores, se não diz) e a segunda começou o mais cedo. */
function paragemMinima(a, b) {
  const x = jornada(a), i = jornada(b).inicio, cedo = i ?? utcDe(b.data, 0);
  if (x.fim == null) return cedo - Math.max((x.inicio ?? utcDe(a.data, DIA - 1)) + x.lim.a9, ultimaPausa(a, i ?? Infinity));
  if (x.inicio != null) return cedo - x.fim;
  const [hoje, amanha] = finsPossiveis(a);
  return cedo - (i == null || amanha <= i ? amanha : hoje);
}
/** Pelas horas, entre a jornada feita nas páginas "l" e a que começa em "seg" cabe um repouso regular? Já marcado, com 5 min de folga. */
function cabeRepouso(l, seg) {
  l = l.map(paraContas);
  const a = jornada(l[0]), { fim } = jornada(l.at(-1)), i = jornada(paraContas(seg)).inicio, marca = l.at(-1).repouso;
  if (a.inicio == null || fim == null || i == null) return false;
  // 3 + 9: as 3 h de pausa também têm de caber. Sem os dois totais não se sabe, a não ser que as pausas marcadas cheguem (paraContas já as descontou)
  if (marca === 'd39') {
    if (l.length === 1 && !cabem3h(l[0])) return false; // seguidas, como no repouso a correr
    // entre as horas escritas e as do cartão, as que dão menos pausa
    const x = l[0], y = l.at(-1), de = jornada({ ...x, inicio: prova(x).inicio, fim: '' }).inicio ?? a.inicio, ate = jornada({ ...y, inicio: prova(y).inicio ?? y.inicio, fim: prova(y).fim }).fim ?? fim;
    if (!(Math.min(fim, ate) - Math.max(a.inicio, de) - l.reduce((n, d) => n + (lerDuracao(d.conducao) ?? NaN) + (lerDuracao(d.martelos) ?? NaN), 0) >= 175)) return false;
  }
  return Math.min(i - fim, a.lim.janela - (fim - a.inicio)) >= ({ d39: 535, d11: 655 }[marca] ?? 660);
}

const oQueFalta = d => ({ ...(semFim(d) ? { fim: true } : {}), conducao: porEscrever(d, 'conducao'), martelos: porEscrever(d, 'martelos') });
/**
 * Todos os limites num dado minuto, do mais apertado ao mais folgado, com o que está lançado.
 * "tras" = as jornadas anteriores, da mais recente para trás: nas últimas 24 h podem caber várias (uma jornada partida em duas páginas, por exemplo).
 */
function limitesEm(dia, tras, s, agora, cartao) {
  // o trabalho de hoje que ainda não está separado em condução e martelos conta como condução
  const j = jornada(dia), porSaber = dia.porSaber ?? 0, c = s.conducaoAntes + (lerDuracao(dia.conducao) ?? 0) + porSaber, l = [], meia = meiaNoite(agora);
  // sem saber quantos dias de 10 h ou repousos reduzidos já gastou, vale o limite mais curto
  const teto = s.outrosDez != null && s.outrosDez < LIMITES.dezPorSemana ? LIMITES.diariaMax : LIMITES.diaria;
  l.push({ tipo: 'dia', teto, resta: teto - c });
  // cada limite conta com o que se sabe: faltando uma semana, as horas das páginas já apertam. O que falta escrever conta pelo pior.
  const esta = (s.atual.total ?? s.atual.lancado) + s.pior.atual + porSaber, por56 = LIMITES.semanal - esta, por90 = LIMITES.bissemanal - esta - (s.anterior.total ?? s.anterior.lancado) - s.pior.anterior;
  l.push(por90 < por56 ? { tipo: 'bissemanal', resta: por90 } : { tipo: 'semana', resta: por56 });
  const ampla = s.reduzidos != null && s.reduzidos < LIMITES.reduzidos ? j.lim.a9 : j.lim.a11, fecho = s.desde + ampla;
  l.push({ tipo: 'amplitude', teto: ampla, resta: fecho - agora, fecho });
  const hoje = tempoTrabalho(dia) ?? 0, coberto = r => l.some(x => ['anterior', 'semcartao'].includes(x.tipo) && x.resta <= r.resta && x.ate >= r.ate);
  // "meio" = o que trabalhou entre a jornada "p" e a de hoje; "seg" = quando começou a que veio logo depois de "p"; "blocos" = o cartão e o que ele não mostra
  // as 24 h de uma jornada de trás já tinham fechado quando esta começou? Páginas com menos de 7 h entre elas são a mesma jornada, e contam do início da primeira. Na dúvida, não
  const fechada = p => {
    let x = p; const i = d => jornada(d).inicio;
    for (const q of tras.slice(tras.indexOf(p) + 1)) { const { fim } = jornada(q); if (fim == null || i(x) == null || i(x) - fim >= 420) break; x = q; }
    return i(x) != null && s.desde >= fechoDe(x);
  };
  let soTachogram = null; const aperta = x => { if (!soTachogram || x.resta < soTachogram.resta) soTachogram = { resta: x.resta, ate: x.ate }; };
  let falta = null, meio = 0, seg = j.inicio, deNoite = tocaNoite(j.inicio, Math.max(agora, j.inicio) + 1), blocos = cartao; const semCartao = [];
  for (const [i, p] of tras.entries()) {
    const ja = jornada(p), feito = tempoTrabalho(p) ?? 0, sabido = incompleta(p) ? null : tempoTrabalho(p);
    if (ja.fim != null && ja.inicio != null && ja.fim + DIA <= agora) break; // esta e as de antes já não contam
    // sem a hora do início, o cartão só serve se a última jornada que mostra for a da página, com o trabalho todo
    const exato = ja.inicio != null ? noCartao(cartao, ja, feito) : !!cartao && cartao.de <= seg - DIA && cartao.ate >= seg && ultimaNoCartao(cartao, p, seg);
    // sem a hora do fim, conta que não passou das 15 h. Entre duas páginas da mesma jornada a paragem pode ter sido de minutos
    const f = ja.inicio == null ? fimMaisTarde(p, ja, seg) : ja.fim ?? Math.max(ja.inicio + (sabido ?? 0), Math.min(seg, ja.inicio + ja.lim.a9));
    const de = ja.inicio ?? f - (sabido ?? 0), total = Math.min(sabido ?? Infinity, f - de);
    // o que a página tem a mais do que o cartão: não se sabe quando foi, conta que foi no fim
    const aMais = blocos && !(exato && ja.inicio == null) ? (exato ? feito : total) - trabalhoEntre(cartao, de, f) : 0;
    if (aMais > 0) blocos = { ...blocos, t: [...blocos.t, [f - aMais, f]] };
    if (!exato || aMais > 0) semCartao.push([ja.inicio ?? meiaNoite(f - 2 * DIA), f]); // sem o início, pode ter apanhado a madrugada
    const a = noite(p, dia, agora, blocos); let semConta = false;
    if (a?.entra && agora < a.fecha && !fechada(p)) {
      const livre = a.estado === 'livre' && !deNoite;
      if (!livre || meia < a.fecha) {
        if (a.resta == null) semConta = { data: p.data, ate: a.fecha, ...oQueFalta(p) }; // não se sabe quanto trabalhou: não há conta segura
        else {
          const r = { resta: livre ? Math.max(a.resta - meio, meia - agora) : a.resta - meio, ate: a.fecha };
          if (r.resta < a.fecha - agora && !coberto(r)) l.push({ tipo: 'anterior', ...(i ? { data: p.data } : {}), ...r });
        }
      }
    }
    if (ja.inicio == null && !exato && sabido == null && agora < f + DIA) semConta = { data: p.data, ate: f + DIA, ...oQueFalta(p) };
    // sem a hora do início também não se sabe se trabalhou de madrugada: conta que sim
    deNoite ||= (ja.inicio == null && !exato) || (f > de && tocaNoite(de, f));
    const pior = !semConta && !exato && (ja.inicio != null || sabido != null) ? piorCaso(f, total, deNoite, hoje + meio, agora) : null;
    // as 24 h dela já tinham fechado quando esta começou: pela regra não somam. Só o Tachogram as conta assim
    if (pior && fechada(p)) aperta(pior);
    else if (pior && !coberto(pior)) l.push({ tipo: 'semcartao', data: p.data, ...pior });
    falta ??= semConta || null; meio += total; seg = Math.min(seg, de);
  }
  // só somam as jornadas com as 24 h ainda abertas quando esta começou; o resto é aviso
  // (o trabalho que o cartão mostra e não está em página nenhuma não se sabe de que jornada é: soma)
  const fechadas = tras.filter(fechada).map(jornada).filter(x => x.fim != null), nossos = ([a, b]) => !fechadas.some(x => a >= x.inicio && b <= x.fim);
  const n = noite(dia, null, agora, cartao), t = noiteTachogram(blocos, dia, agora, semCartao), nosso = t && noiteTachogram({ ...blocos, t: blocos.t.filter(nossos) }, dia, agora, semCartao);
  if (nosso && !coberto(nosso)) l.push({ tipo: 'tachogram', ...nosso });
  if (t && t.resta < (nosso?.resta ?? Infinity)) aperta(t);
  if (n.estado !== 'livre') l.push({ tipo: 'noite', resta: n.resta ?? LIMITES.noite, fecho: n.fecha });
  // até à meia-noite não há limite noturno; se passar dela, valem 10 h no total
  else if (meia < fecho) l.push({ tipo: 'noite', seCruzar: true, resta: Math.max(LIMITES.noite - (tempoTrabalho(dia) ?? 0), meia - agora) });
  l.sort((x, y) => x.resta - y.resta);
  return { l, falta, fecho, soTachogram };
}

/**
 * Quanto ainda pode conduzir na jornada em curso. Não sabe da pausa das 4:30. null = não há jornada em curso.
 * resta = null quando falta alguma hora de trás sem a qual não há conta segura. "falta" diz a página e o quê: { data, inicio },
 * { data, fim } ou { data, ate, conducao, martelos }, estas só enquanto as 24 h dela contam. Ou { data, id, escrito, cartao }: os dois
 * inícios de uma página destas duas semanas, que não batem.
 * esperas = quando esperar compensa: a primeira vez e a melhor. Cada uma é a conta refeita àquela hora.
 */
export function aindaPosso(dia, antes, dias, partida, agora, cartao = null) {
  // todas as que ainda podem cair nas últimas 24 h, da mais recente para trás
  const tras = antes ? [antes, ...dias.filter(d => temTrabalho(d) && idDe(d) < idDe(antes) && d.data >= somarDias(dia.data, -3)).sort(porId).reverse()].map(paraContas) : [];
  const duvida = [...dias.filter(d => idDe(d) < idDe(dia) && d.data >= somarDias(segundaDe(dia.data), -7)).sort(porId), dia].map(duvidaInicio).filter(Boolean).at(-1);
  if (trabalhoAberto(dia)) return null; // ele diz que já acabou
  dia = paraContas(dia); dias = dias.map(semFimDuvidoso);
  const j = jornada(dia);
  if (j.inicio == null || j.fim != null || agora < j.inicio || agora >= j.fimJanela) return null;
  const s = saldos(dias, partida, dia.data);
  // o repouso já marcado nesta página é o que vem a seguir: não conta para a jornada em curso
  const red = reduzidosPior(dias, partida, dia); s.reduzidos = red.n;
  // o que vem de trás se não houve 9 h de repouso
  const junto = periodo(dias, dia), ids = new Set(junto.map(idDe)), primeiro = maisCedo(junto[0]);
  s.conducaoAntes = junto.slice(0, -1).reduce((n, d) => n + conducaoPior(d), 0);
  const outras = dias.filter(d => !ids.has(idDe(d))), dez = seg => somaSemana(outras, partida, seg, somarDias(seg, 6) < dia.data ? undefined : dia.data, true).dez;
  s.outrosDez = [segundaDe(junto[0].data), segundaDe(dia.data)].map(dez).reduce((a, b) => a == null || b == null ? null : Math.max(a, b)); // começada no domingo e seguida noutra página: contam os dias de 10 h das duas semanas
  s.desde = Math.min(primeiro ?? j.inicio, j.inicio); // hora escrita fora de ordem: vale a mais cedo
  // as outras páginas destas duas semanas em que a condução pode ter sido mais do que está escrito
  const seg = segundaDe(dia.data), emFalta = dias.filter(d => temTrabalho(d) && conta(d, partida) && d.data >= somarDias(seg, -7) && d.data <= dia.data && idDe(d) !== idDe(dia))
    .sort(porId).map(d => ({ data: d.data, semFim: !d.fim, mais: conducaoPior(d) - (conducaoDe(d) ?? 0) })).filter(x => x.mais > 0);
  const mais = l => l.reduce((n, x) => n + x.mais, 0);
  s.pior = { atual: mais(emFalta.filter(x => x.data >= seg)), anterior: mais(emFalta.filter(x => x.data < seg)) };
  let { l, falta, fecho, soTachogram } = limitesEm(dia, tras, s, agora, cartao);
  const resta = Math.max(0, l[0].resta), esperas = [];
  // sem a hora a que começou a primeira das que contam juntas, não se sabe quando acabam as 13 ou as 15 h
  if (primeiro == null) falta = { data: junto[0].data, inicio: true };
  // nem, sem a hora a que acabou a que vem antes dessas, se houve 9 h de repouso
  else {
    const ultima = vizinhas(dias, idDe(junto[0])).antes, jt = ultima && jornada(paraContas(ultima));
    // conta-se que não passou das 15 h (21 h com 2 condutores): com 9 h depois disso, houve repouso. Mas enquanto o fim mais tarde
    // ainda cair nas últimas 24 h, falta saber que trabalho dessa está dentro delas: sempre, se os totais são só até meio
    const i = jt?.inicio ?? (ultima ? utcDe(ultima.data, DIA - 1) : 0), maisTarde = jt && Math.max(i + jt.lim.a9, ultimaPausa(ultima, primeiro));
    if (jt && jt.fim == null && (primeiro - maisTarde < 540 || (agora < maisTarde + DIA && (primeiro - maisTarde < 1080 || semFim(ultima))))) falta = { data: ultima.data, fim: true, ...(ultima.fimAberto ? { aberto: ultima.fimAberto } : {}) };
  }
  if (duvida) falta = duvida;
  if (!falta?.inicio && !falta?.fim && !duvida && (falta || l[0].ate)) {
    const horas = [...tras.map(d => jornada(d).inicio), ...(cartao?.t ?? []).map(x => x[0])].filter(b => b != null && b < j.inicio).map(b => b + DIA);
    for (const h of [...new Set(horas)].filter(h => h > agora && h < fecho).sort((x, y) => x - y)) {
      const e = limitesEm(dia, tras, s, h, cartao);
      if (!e.falta && e.l[0].resta > (esperas.at(-1)?.resta ?? (falta ? 0 : resta))) esperas.push({ ate: h, resta: e.l[0].resta });
    }
    if (esperas.length > 2) esperas.splice(1, esperas.length - 2);
  }
  // o que não se sabe e pode apertar mais
  const avisos = [];
  if (junto.length > 1 && primeiro != null) avisos.push({ tipo: 'repouso', desde: primeiro });
  if (falta) return { resta: null, falta, motivo: l[0], limites: l, esperas, avisos };
  const sem = l.filter(x => x.tipo === 'semcartao');
  if (soTachogram && soTachogram.resta < limiteDoTrabalho({ limites: l }).resta) avisos.push({ tipo: 'tachogram', resta: Math.max(0, soTachogram.resta), ate: soTachogram.ate });
  if (l[0].tipo === 'semcartao') avisos.push({ tipo: 'cartao', data: l[0].data, ate: Math.max(0, l.find(x => x.tipo !== 'semcartao').resta) });
  else if (l[0].ate && sem.length) avisos.push({ tipo: 'cartao', data: sem[0].data });
  const vazios = tras.find(d => porEscrever(d, 'martelos') && incompleta(d) && sem.some(x => x.data === d.data)); if (vazios) avisos.push({ tipo: 'martelos', data: vazios.data });
  if (s.semana == null) avisos.push({ tipo: 'partida' });
  // sem estes, a amplitude ainda podia ir às 15 h (21 h com 2 condutores)
  if (red.n >= LIMITES.reduzidos && red.n - red.datas.length < LIMITES.reduzidos) avisos.push({ tipo: 'reduzidos', datas: [...new Set(red.datas)], teto: j.lim.a11, janela: j.lim.janela });
  if (red.n >= LIMITES.reduzidos && red.semanal?.n < LIMITES.reduzidos) avisos.push({ tipo: 'semanal', data: red.semanal.data, marcado: red.semanal.marcado, teto: j.lim.a11 });
  if (emFalta.length) avisos.push({ tipo: 'conducao', datas: [...new Set(emFalta.map(x => x.data))], fim: emFalta.some(x => x.semFim) });
  return { resta, falta, motivo: l[0], limites: l, esperas, avisos };
}

/** Dias já fechados, desde o último semanal, sem repouso marcado: o contador de reduzidos pode estar baixo. */
export function semRepouso(dias, partida, ate) {
  const faltam = [];
  for (const d of dias.filter(d => d.data <= ate && conta(d, partida)).sort(porId).reverse()) {
    if (ehSemanal(d.repouso)) break;
    if (!d.repouso && d.fim) faltam.unshift(d.data);
  }
  return faltam;
}

export function kmTotal(d) {
  const a = d.kmSaida === '' || d.kmSaida == null ? null : +d.kmSaida;
  const b = d.kmChegada === '' || d.kmChegada == null ? null : +d.kmChegada;
  return a == null || b == null || b < a ? null : b - a;
}

// ---------- página nova: traz o que não costuma mudar ----------

export function paginaNova(id, dias) {
  const ant = dias.filter(d => idDe(d) < id).sort(porId).at(-1);
  const nova = {
    ...lerId(id), condutores: 1, inicio: '', fim: '', saida: '', chegada: '', cmrs: [{ numero: '', reservas: '' }],
    matricula: '', reboque: '', kmSaida: '', kmChegada: '', conducao: '', martelos: '', repouso: '', semanalHoras: '',
    adr: false, cargas: false, noturno: false, fora: false, ferry: false, ferryDe: '', ferryPara: '',
    condutor1: '', condutor2: '', combustivel: false, combustivelValor: '', adblue: false, adblueValor: '',
    frigorifico: false, frigorificoValor: '', notas: '', trazidoDe: '',
  };
  if (ant) Object.assign(nova, {
    condutores: ant.condutores, matricula: ant.matricula, reboque: ant.reboque, kmSaida: ant.kmChegada,
    saida: ant.chegada, condutor1: ant.condutor1, condutor2: ant.condutor2, trazidoDe: ant.data,
  });
  return nova;
}

// ---------- procura ----------

export const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
export const SEMANA = ['segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado', 'domingo'];
const simples = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const colado = s => simples(s).replace(/[^a-z0-9]/g, '');

export function procurar(dias, texto) {
  const termos = simples(texto).split(/\s+/).filter(Boolean);
  const ordem = [...dias].sort(porId).reverse();
  if (!termos.length) return ordem;
  const inteiro = colado(texto);
  return ordem.filter(d => {
    const [a, m, di] = d.data.split('-');
    const codigos = [d.matricula, d.reboque, ...d.cmrs.map(c => c.numero)];
    const palha = simples([`${di}/${m}/${a}`, `${+di}/${+m}/${a}`, `${di}-${m}-${a}`, d.data, MESES[m - 1], SEMANA[diaSemana(d.data)],
      ...codigos, d.saida, d.chegada, d.notas, d.ferryDe, d.ferryPara, d.condutor1, d.condutor2, ...d.cmrs.map(c => c.reservas)].join(' | '));
    // matrícula e CMR também com ou sem traços e espaços
    if (inteiro.length >= 3 && !texto.includes('/') && codigos.some(c => colado(c).includes(inteiro))) return true;
    return termos.every(t => palha.includes(t));
  });
}

// ---------- feriados nacionais (os 12 países do caderno) ----------

export const PAISES = { P: 'Portugal', D: 'Alemanha', A: 'Áustria', B: 'Bélgica', DK: 'Dinamarca', E: 'Espanha', F: 'França', I: 'Itália', L: 'Luxemburgo', NL: 'Países Baixos', UK: 'Reino Unido', CH: 'Suíça' };

function pascoa(a) {
  const g = a % 19, c = Math.floor(a / 100), h = (c - Math.floor(c / 4) - Math.floor((8 * c + 13) / 25) + 19 * g + 15) % 30;
  const i = h - Math.floor(h / 28) * (1 - Math.floor(29 / (h + 1)) * Math.floor((21 - g) / 11));
  const j = (a + Math.floor(a / 4) + i + 2 - c + Math.floor(c / 4)) % 7, l = i - j;
  const m = 3 + Math.floor((l + 40) / 44);
  return `${a}-${pad(m)}-${pad(l + 28 - 31 * Math.floor(m / 4))}`;
}

const memo = {};
export function feriadosDoAno(ano) {
  if (memo[ano]) return memo[ano];
  const p = pascoa(ano), f = s => s.split(' ').map(x => `${ano}-${x}`), m = (...n) => n.map(x => somarDias(p, x));
  const segundaApos = iso => somarDias(iso, (7 - diaSemana(iso)) % 7);
  const ultimaSegunda = iso => segundaDe(iso);
  const nl = diaSemana(`${ano}-04-27`) === 6 ? '04-26' : '04-27';
  // Reino Unido (Inglaterra): feriado em fim de semana passa para o dia útil seguinte
  const uk = [];
  const util = iso => { while (diaSemana(iso) > 4 || uk.includes(iso)) iso = somarDias(iso, 1); return iso; };
  uk.push(util(`${ano}-01-01`));
  const natal = `${ano}-12-25`, box = `${ano}-12-26`;
  if (diaSemana(box) < 5) uk.push(box);
  uk.push(util(natal));
  if (diaSemana(box) >= 5) uk.push(util(box));
  uk.push(...m(-2, 1), segundaApos(`${ano}-05-01`), ultimaSegunda(`${ano}-05-31`), ultimaSegunda(`${ano}-08-31`));
  return memo[ano] = {
    P: [...f('01-01 04-25 05-01 06-10 08-15 10-05 11-01 12-01 12-08 12-25'), ...m(-2, 0, 60)],
    D: [...f('01-01 05-01 10-03 12-25 12-26'), ...m(-2, 1, 39, 50)],
    A: [...f('01-01 01-06 05-01 08-15 10-26 11-01 12-08 12-25 12-26'), ...m(1, 39, 50, 60)],
    B: [...f('01-01 05-01 07-21 08-15 11-01 11-11 12-25'), ...m(1, 39, 50)],
    DK: [...f('01-01 12-25 12-26'), ...m(-3, -2, 0, 1, 39, 49, 50)],
    E: [...f('01-01 01-06 05-01 08-15 10-12 11-01 12-06 12-08 12-25'), ...m(-2)],
    F: [...f('01-01 05-01 05-08 07-14 08-15 11-01 11-11 12-25'), ...m(1, 39, 50)],
    I: [...f('01-01 01-06 04-25 05-01 06-02 08-15 10-04 11-01 12-08 12-25 12-26'), ...m(0, 1)],
    L: [...f('01-01 05-01 05-09 06-23 08-15 11-01 12-25 12-26'), ...m(1, 39, 50)],
    NL: [...f(`01-01 ${nl} 12-25 12-26`), ...m(0, 1, 39, 49, 50)],
    UK: uk,
    CH: [...f('01-01 08-01 12-25'), ...m(39)],
  };
}
export function feriadosEm(iso) {
  const f = feriadosDoAno(+iso.slice(0, 4));
  return Object.keys(PAISES).filter(c => f[c].includes(iso));
}
