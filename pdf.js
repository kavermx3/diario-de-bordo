// Gerador de PDF pequeno, sem biblioteca: funciona sem internet.
import * as R from './regras.js';

const LARG = {
  R: [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584],
  B: [278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584],
};
const EXTRA = { '€': 128, '‚': 130, '„': 132, '…': 133, '‘': 145, '’': 146, '“': 147, '”': 148, '•': 149, '–': 150, '—': 151, '−': 150, '→': 62 };
const byte = c => { const n = c.codePointAt(0); return EXTRA[c] ?? ((n >= 32 && n < 127) || (n >= 160 && n < 256) ? n : 63); };
const largura = (c, f) => {
  const b = byte(c);
  if (b < 127) return LARG[f][b - 32];
  const base = c.normalize('NFD')[0]; // "ã" mede o mesmo que "a"
  if (base !== c && byte(base) < 127) return LARG[f][byte(base) - 32];
  return b === 151 || b === 133 ? 1000 : 556;
};
export const medir = (s, t, f = 'R') => [...String(s)].reduce((n, c) => n + largura(c, f), 0) * t / 1000;

export function quebrar(texto, t, max, f = 'R') {
  const linhas = [];
  for (const par of String(texto).split(/\r?\n/)) {
    let l = '';
    for (let p of par.split(' ')) {
      while (medir(p, t, f) > max) { // palavra maior que a coluna
        let n = p.length - 1;
        const antes = l ? l + ' ' : '';
        while (n > 1 && medir(antes + p.slice(0, n), t, f) > max) n--;
        if (n <= 1 && l) { linhas.push(l); l = ''; continue; }
        linhas.push(antes + p.slice(0, n)); l = ''; p = p.slice(n);
      }
      const junto = l ? l + ' ' + p : p;
      if (medir(junto, t, f) <= max) l = junto; else { linhas.push(l); l = p; }
    }
    linhas.push(l);
  }
  return linhas;
}

const COR = { tinta: [.09, .11, .13], fraca: [.33, .38, .42], placa: [.04, .31, .64], campo: [.91, .925, .94], linha: [.78, .81, .84], branco: [1, 1, 1] };

class Pdf {
  constructor(w, h) { this.w = w; this.h = h; this.paginas = []; this.nova(); }
  nova() { this.p = []; this.paginas.push(this.p); }
  ret(x, y, w, h, cor) { this.p.push(`${COR[cor].join(' ')} rg ${x.toFixed(2)} ${(this.h - y - h).toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re f`); }
  lin(x1, y1, x2, y2, cor = 'linha', g = .7) { this.p.push(`${COR[cor].join(' ')} RG ${g} w ${x1.toFixed(2)} ${(this.h - y1).toFixed(2)} m ${x2.toFixed(2)} ${(this.h - y2).toFixed(2)} l S`); }
  txt(x, y, s, t = 9, { f = 'R', cor = 'tinta', al = 'e', max } = {}) {
    s = String(s ?? '');
    if (!s) return;
    if (al !== 'e') x -= medir(s, t, f) * (al === 'd' ? 1 : .5);
    const esc = [...s].map(byte).map(b => b === 40 || b === 41 || b === 92 ? '\\' + String.fromCharCode(b) : b < 127 ? String.fromCharCode(b) : '\\' + b.toString(8)).join('');
    this.p.push(`BT ${COR[cor].join(' ')} rg /${f} ${t} Tf ${x.toFixed(2)} ${(this.h - y).toFixed(2)} Td (${esc}) Tj ET`);
  }
  bytes(titulo) {
    const o = [], n = this.paginas.length, pos = [];
    o.push('<< /Type /Catalog /Pages 2 0 R /Lang (pt-BR) >>');
    o.push(`<< /Type /Pages /Count ${n} /Kids [${this.paginas.map((_, i) => `${6 + i * 2} 0 R`).join(' ')}] >>`);
    for (const f of ['Helvetica', 'Helvetica-Bold']) o.push(`<< /Type /Font /Subtype /Type1 /BaseFont /${f} /Encoding /WinAnsiEncoding >>`);
    o.push(`<< /Title (${[...titulo].map(byte).map(b => b === 40 || b === 41 || b === 92 || b > 126 ? '\\' + b.toString(8).padStart(3, '0') : String.fromCharCode(b)).join('')}) /Producer (Diario de Bordo) >>`);
    this.paginas.forEach((p, i) => {
      const s = p.join('\n');
      o.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${this.w} ${this.h}] /Resources << /Font << /R 3 0 R /B 4 0 R >> >> /Contents ${7 + i * 2} 0 R >>`);
      o.push(`<< /Length ${s.length} >>\nstream\n${s}\nendstream`);
    });
    let r = '%PDF-1.4\n';
    o.forEach((c, i) => { pos.push(r.length); r += `${i + 1} 0 obj\n${c}\nendobj\n`; });
    const x = r.length;
    r += `xref\n0 ${o.length + 1}\n0000000000 65535 f \n${pos.map(p => String(p).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size ${o.length + 1} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${x}\n%%EOF`;
    return Uint8Array.from(r, c => c.charCodeAt(0));
  }
}

const maiuscula = s => s[0].toUpperCase() + s.slice(1);
export const dataLonga = iso => { const [a, m, d] = iso.split('-'); return `${R.SEMANA[R.diaSemana(iso)]}, ${+d} de ${R.MESES[m - 1]} de ${a}`; };
export const dataCurta = iso => iso.split('-').reverse().join('/');
const milhar = n => n === '' || n == null ? '' : String(n).replace(/\B(?=(\d{3})+$)/g, '.');
const dur = m => m == null ? '' : R.fmtDuracao(m);
const quando = (abs, base) => { if (abs == null) return ''; const i = R.instante(abs); return i.data === base ? i.hora : `${i.hora} (${i.data.slice(8)}/${i.data.slice(5, 7)})`; };
export const REPOUSO = { d11: 'Regular (11 horas)', d39: 'Regular (3 + 9 horas)', d9: 'Reduzido (9 horas)', s45: 'Semanal regular', s24: 'Semanal reduzido' };

function extras(d) {
  const l = [];
  if (d.adr) l.push('Mercadorias perigosas');
  if (d.cargas) l.push('Cargas e/ou descargas');
  if (d.noturno) l.push('Trabalho noturno');
  if (d.fora) l.push('Noite fora da residência');
  if (d.ferry) l.push('Ferryboat / Comboio' + (d.ferryDe || d.ferryPara ? `: ${d.ferryDe || '?'} – ${d.ferryPara || '?'}` : ''));
  if (d.condutores === 2) l.push('Tripulação múltipla' + (d.condutor1 || d.condutor2 ? `: ${[d.condutor1, d.condutor2].filter(Boolean).join(' e ')}` : ''));
  for (const [k, n] of [['combustivel', 'Combustível'], ['adblue', 'AdBlue'], ['frigorifico', 'Frigorífico']]) if (d[k]) l.push(n + (d[k + 'Valor'] ? `: ${d[k + 'Valor']} L` : ''));
  return l;
}

/** Uma página no desenho do caderno. */
export function pdfDia(d, saldo, nome) {
  const p = new Pdf(595, 842), M = 40, W = 515;
  let y = 52;
  const espaco = h => { if (y + h > 800) { p.nova(); y = 48; } };
  const titulo = s => { espaco(60); y += 14; p.txt(M, y, s, 11, { f: 'B', cor: 'placa' }); y += 5; p.lin(M, y, M + W, y); y += 10; };
  const campos = lista => { // [rótulo, valor, largura relativa]
    const soma = lista.reduce((n, c) => n + c[2], 0), larg = W - 8 * (lista.length - 1);
    const prontos = lista.map(([r, v, k]) => { const w = larg * k / soma; return { r, w, l: quebrar(v || '–', 10, w - 12, 'B') }; });
    const alt = Math.max(...prontos.map(c => c.l.length)) * 12.5 + 8;
    espaco(alt + 18);
    let x = M;
    for (const c of prontos) {
      p.txt(x, y + 7, c.r, 7.5, { cor: 'fraca' });
      p.ret(x, y + 11, c.w, alt, 'campo');
      c.l.forEach((t, i) => p.txt(x + 6, y + 23.5 + i * 12.5, t, 10, { f: 'B' }));
      x += c.w + 8;
    }
    y += alt + 18;
  };
  const j = R.jornada(d);
  p.txt(M, y, maiuscula(dataLonga(d.data)) + (d.parte === 2 ? ' (2.ª jornada)' : ''), 16, { f: 'B' });
  p.txt(M + W, y, nome || '', 10, { al: 'd', cor: 'fraca' });
  const fer = R.feriadosEm(d.data);
  if (fer.length) { y += 15; p.txt(M, y, 'Feriado nacional: ' + fer.map(f => R.PAISES[f]).join(', '), fer.length > 9 ? 7.5 : 9, { cor: 'fraca' }); }
  y += 12;
  titulo(`Cálculo da amplitude (${j.dupla ? '2 condutores' : '1 condutor'})`);
  campos([['Iniciei às', d.inicio, 1], ['Terminei às', quando(j.fim, d.data), 1], ['Amplitude', dur(j.amplitude), 1]]);
  campos([[`Limite de ${j.lim.a11 / 60} horas`, quando(j.ate11, d.data), 1], [`Limite de ${j.lim.a9 / 60} horas`, quando(j.ate9, d.data), 1], [`${j.lim.janela / 60} horas`, quando(j.fimJanela, d.data), 1]]);
  titulo('Informações da jornada');
  campos([['Local de saída', d.saida, 1], ['Local de chegada', d.chegada, 1]]);
  titulo('CMR / Guia de transporte');
  for (const c of d.cmrs) campos([['Número do documento', c.numero, 2], ['Reservas', c.reservas, 3]]);
  titulo('Veículo utilizado');
  campos([['Matrícula', d.matricula, 3], ['Reboque', d.reboque, 3], ['Kms de saída', milhar(d.kmSaida), 2], ['Kms de chegada', milhar(d.kmChegada), 2], ['Kms totais', milhar(R.kmTotal(d)), 2]]);
  titulo('Tempos de condução e de trabalho');
  const c = R.lerDuracao(d.conducao);
  campos([['Tempo diário de condução', d.conducao + (c > R.LIMITES.diaria ? ' (conta como 10 h)' : ''), 1], ['Martelos', d.martelos, 1], ['Tempo de trabalho', dur(R.tempoTrabalho(d)), 1]]);
  campos([['Ainda fico com, esta semana', dur(saldo.semana), 1], ['Ainda fico com, bissemanais', dur(saldo.bissemanal), 1]]);
  titulo('Repouso');
  campos([[R.ehSemanal(d.repouso) ? 'Repouso semanal' : 'Repouso diário', (REPOUSO[d.repouso] ?? '') + (R.ehSemanal(d.repouso) && d.semanalHoras ? `, ${d.semanalHoras}` : ''), 1], ['Reduzidos desde o último semanal', saldo.reduzidos == null ? '' : `${saldo.reduzidos} de 3`, 1]]);
  const ex = extras(d);
  if (ex.length) { titulo('Extras'); for (const l of quebrar(ex.join('  •  '), 10, W)) { espaco(14); p.txt(M, y + 8, l, 10); y += 14; } }
  if (d.notas.trim()) { titulo('Notas'); for (const l of quebrar(d.notas.trim(), 10, W)) { espaco(14); p.txt(M, y + 8, l, 10); y += 14; } }
  p.paginas.forEach((_, i) => { p.p = p.paginas[i]; p.txt(M, 822, 'Registro pessoal de apoio. Não substitui os dados do tacógrafo.', 7.5, { cor: 'fraca' }); });
  return p.bytes('Diário de Bordo ' + dataCurta(d.data));
}

/** Semana ou mês: uma linha por dia. */
export function pdfTabela(dias, titulo, nome) {
  const p = new Pdf(842, 595), M = 28;
  const col = [['Data', 54], ['Início', 34], ['Fim', 48], ['Amplit.', 38], ['Condução', 44], ['Trabalho', 42], ['Repouso', 66], ['Saída / Chegada', 124], ['Matrícula / Reboque', 82], ['Kms', 40], ['CMR / Reservas', 106], ['Extras e notas', 108]];
  let y;
  const cab = () => {
    y = 40;
    p.txt(M, y, titulo, 14, { f: 'B' }); p.txt(842 - M, y, nome || '', 10, { al: 'd', cor: 'fraca' });
    y += 12; p.ret(M, y, 786, 18, 'placa');
    let x = M; for (const [n, w] of col) { p.txt(x + 4, y + 12, n, 7.5, { f: 'B', cor: 'branco' }); x += w; }
    y += 18;
  };
  cab();
  const t = { c: 0, w: 0, km: 0 };
  let par = false;
  for (const d of [...dias].sort(R.porId)) {
    const j = R.jornada(d), km = R.kmTotal(d);
    t.c += R.lerDuracao(d.conducao) ?? 0; t.w += R.tempoTrabalho(d) ?? 0; t.km += km ?? 0;
    const cel = [
      `${dataCurta(d.data)}\n${R.SEMANA[R.diaSemana(d.data)].split('-')[0]}${d.parte === 2 ? ', 2.ª jorn.' : ''}`, d.inicio, quando(j.fim, d.data), dur(j.amplitude), d.conducao, dur(R.tempoTrabalho(d)),
      (REPOUSO[d.repouso] ?? '') + (R.ehSemanal(d.repouso) && d.semanalHoras ? ` ${d.semanalHoras}` : ''),
      [d.saida, d.chegada].filter(Boolean).join('\n'), [d.matricula, d.reboque].filter(Boolean).join('\n'), milhar(km),
      d.cmrs.map(c => [c.numero, c.reservas].filter(Boolean).join(': ')).filter(Boolean).join('\n'), [...extras(d), d.notas.trim()].filter(Boolean).join('; '),
    ].map((v, i) => v ? quebrar(v, 7.5, col[i][1] - 8) : []);
    // uma linha muito alta continua na página seguinte, sem cortar texto
    let de = 0; const total = Math.max(1, ...cel.map(l => l.length));
    while (de < total) {
      let cabem = Math.floor((548 - y - 8) / 9.5);
      if (cabem < Math.min(4, total - de)) { p.nova(); cab(); cabem = Math.floor((548 - y - 8) / 9.5); }
      const n = Math.min(cabem, total - de), alt = n * 9.5 + 8;
      if (par) p.ret(M, y, 786, alt, 'campo');
      let x = M;
      cel.forEach((l, i) => { l.slice(de, de + n).forEach((s, k) => p.txt(x + 4, y + 11 + k * 9.5, s, 7.5, { f: i === 0 && de + k === 0 ? 'B' : 'R' })); x += col[i][1]; });
      y += alt; de += n;
    }
    par = !par;
  }
  if (y > 530) { p.nova(); cab(); }
  p.lin(M, y, M + 786, y, 'tinta', 1);
  p.txt(M + 4, y + 15, `Total: ${dias.length} ${dias.length === 1 ? 'jornada' : 'jornadas'}   •   Condução ${R.fmtDuracao(t.c)}   •   Trabalho ${R.fmtDuracao(t.w)}   •   ${milhar(t.km)} km`, 10, { f: 'B' });
  p.paginas.forEach((q, i) => { p.p = q; p.txt(M, 580, 'Registro pessoal de apoio. Não substitui os dados do tacógrafo.', 7.5, { cor: 'fraca' }); p.txt(842 - M, 580, `${i + 1} de ${p.paginas.length}`, 7.5, { cor: 'fraca', al: 'd' }); });
  return p.bytes('Diário de Bordo - ' + titulo);
}
