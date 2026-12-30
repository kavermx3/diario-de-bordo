// Abre um .zip no próprio celular, sem biblioteca: o TachoMobile exporta assim as leituras do cartão.
// Formato: diretório no fim do arquivo, com um registro por arquivo guardado (APPNOTE da PKWARE).

export const ehZip = c => c.byteLength > 21 && new DataView(c).getUint32(0, true) === 0x04034B50;
class Frase extends Error {} // erros já escritos para mostrar
const estragado = () => new Frase('O zip está incompleto. Exporte o arquivo outra vez.');

let tabela = null;
function crc32(b) {
  tabela ??= Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? n >>> 1 ^ 0xEDB88320 : n >>> 1; return n >>> 0; });
  let c = ~0;
  for (const x of b) c = c >>> 8 ^ tabela[(c ^ x) & 255];
  return ~c >>> 0;
}

/** Para assim que passar do tamanho anunciado: um zip pequeno pode esconder um arquivo enorme. */
async function descomprimir(dados, tamanho) {
  const leitor = new Blob([dados]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader(), sai = new Uint8Array(tamanho);
  let p = 0;
  for (;;) {
    const { done, value } = await leitor.read();
    if (done) break;
    if (p + value.length > tamanho) { leitor.cancel().catch(() => {}); throw estragado(); }
    sai.set(value, p); p += value.length;
  }
  if (p !== tamanho) throw estragado();
  return sai;
}

/** Devolve [{ nome, dados }] dos arquivos cujo nome passa em "serve". "maximo" é o tamanho de cada um, já aberto. */
export async function abrirZip(conteudo, serve, maximo, maximoTotal = 100e6) {
  const v = new DataView(conteudo), n = conteudo.byteLength, u16 = p => v.getUint16(p, true), u32 = p => v.getUint32(p, true);
  let f = n - 22;
  while (f >= 0 && f >= n - 22 - 65535 && u32(f) !== 0x06054B50) f--;
  if (f < 0 || u32(f) !== 0x06054B50) throw estragado();
  const sai = [], total = u16(f + 10);
  let soma = 0;
  try {
    for (let i = 0, p = u32(f + 16); i < total; i++) {
      if (u32(p) !== 0x02014B50) throw estragado();
      const marcas = u16(p + 8), metodo = u16(p + 10), crc = u32(p + 16), junto = u32(p + 20), aberto = u32(p + 24), l = u16(p + 28), local = u32(p + 42);
      const nome = new TextDecoder().decode(new Uint8Array(conteudo, p + 46, l)).split(/[\\/]/).at(-1);
      p += 46 + l + u16(p + 30) + u16(p + 32);
      if (!serve(nome) || aberto > maximo) continue;
      if (marcas & 1) throw new Frase('Este zip tem senha. Exporte o arquivo sem senha.');
      if ((soma += aberto) > maximoTotal) throw new Frase('Este zip é grande demais. Exporte só a última leitura.');
      const d = local + 30 + u16(local + 26) + u16(local + 28), bruto = new Uint8Array(conteudo, d, junto);
      const dados = metodo === 0 ? bruto.slice() : metodo === 8 ? await descomprimir(bruto, aberto) : null;
      if (!dados || dados.length !== aberto || crc32(dados) !== crc) throw estragado();
      sai.push({ nome, dados });
    }
  } catch (e) { throw e instanceof Frase ? e : estragado(); }
  return sai;
}
