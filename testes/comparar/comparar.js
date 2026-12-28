// Sorteia tarefas e reuniões e confere se o webapp e o APK avisam exatamente nos mesmos instantes e mostram o mesmo em cada parada.
const fs = require('fs');
const { execFileSync } = require('child_process');
const R = require('../../web/regras.js');
const [, , classes, jarJson] = process.argv;

let semente = 20261224;
const sorteio = () => { semente = (semente * 1103515245 + 12345) % 2147483648; return semente / 2147483648; };
const entre = (a, b) => a + Math.floor(sorteio() * (b - a + 1));
const um = (lista) => lista[entre(0, lista.length - 1)];
const talvez = (chance, f) => (sorteio() < chance ? f() : null);
const hora = () => `${String(entre(0, 23)).padStart(2, '0')}:${String(um([0, 1, 5, 14, 15, 16, 30, 45, 59])).padStart(2, '0')}`;
const BASE = um(['2026-12-24', '2027-02-26']);

const casos = [];
for (let i = 0; i < 4000; i++) {
  const base = R.somarDias(um(['2026-12-24', '2027-01-01', '2027-02-26', '2027-03-26', '2027-07-02', '2027-11-18', '2028-02-27', '2026-10-31', '2027-03-13']), entre(-3, 3));
  const de = R.instante(base, hora()) + entre(-90000, 90000);
  const ate = de + um([1000, 60000, 20 * 60000, 3600000, 86400000, 9 * 86400000, 40 * 86400000]);
  const tarefas = [], feitas = [];
  for (let j = 0, n = entre(1, 12); j < n; j++) {
    const pontual = sorteio() < 0.5;
    const repeticao = () => {
      const frequencia = um(['diaria', 'semanal', 'mensal']);
      return { frequencia, diasSemana: frequencia === 'semanal' ? [0, 1, 2, 3, 4, 5, 6].filter(() => sorteio() < 0.4) : null, diaMes: frequencia === 'mensal' ? um([1, 2, 15, 20, 25, 28, 29, 30, 31]) : null };
    };
    const t = sorteio() < 0.35 ? { k: 'reuniao', id: `t${j}`, em: talvez(0.5, () => de + entre(-86400000, 3600000)) || 0, titulo: 'x', importancia: um(['alta', 'media', 'baixa']),
      data: R.somarDias(base, entre(-20, 5)), hora: hora(), fim: '23:59', link: null, local: null, frequencia: null, diasSemana: null, diaMes: null, excluida: sorteio() < 0.05 } : { k: 'tarefa', id: `t${j}`, em: talvez(0.5, () => de + entre(-86400000, 3600000)) || 0, titulo: 'x', importancia: um(['alta', 'media', 'baixa']),
      tipo: pontual ? 'pontual' : 'recorrente', data: R.somarDias(base, entre(-20, 5)), hora: talvez(0.75, hora), excluida: sorteio() < 0.05 };
    t.categoria = um(['sirtec', 'sirtec', 'pessoal']);
    t.criadaEm = entre(1, 6); // empata de propósito
    if (t.k === 'reuniao') {
      if (sorteio() < 0.6) Object.assign(t, repeticao());
      if (!t.frequencia && sorteio() < 0.3) feitas.push(R.idFeita(t.id, t.data));
    } else if (pontual) {
      Object.assign(t, { prazoData: talvez(0.6, () => R.somarDias(base, entre(-4, 6))), prazoHora: null, cobrada: sorteio() < 0.3, concluidaEm: talvez(0.15, () => de), guardada: talvez(0.1, () => de) });
      if (t.prazoData) t.prazoHora = talvez(0.8, () => (sorteio() < 0.3 && t.hora ? t.hora : hora()));
    } else {
      Object.assign(t, repeticao());
    }
    if (t.frequencia) for (let d = -2; d < 5; d++) if (sorteio() < 0.3) feitas.push(R.idFeita(t.id, R.somarDias(base, d)));
    tarefas.push(t);
  }
  const vistas = tarefas.map((t) => t.id).filter(() => sorteio() < 0.3);
  casos.push({ de, ate, tarefas, feitas, vistas, uso: talvez(0.7, () => R.somarDias(base, entre(-12, 1))) });
}
const arquivo = `/tmp/casos-${process.pid}.json`;
fs.writeFileSync(arquivo, JSON.stringify(casos));
const doApk = execFileSync('java', ['-Dstdout.encoding=UTF-8', '-Duser.timezone=' + process.env.TZ, '-cp', `${classes}:${jarJson}`, 'io.github.caiopereira_creator.tarefas.Comparar', arquivo], { maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'ignore'] }).toString();
fs.unlinkSync(arquivo);
const vivas = (c, k) => c.tarefas.filter((t) => t.k === k && !t.excluida);
const doWeb = casos.map((c, i) => {
  const e = { tarefas: vivas(c, 'tarefa'), reunioes: vivas(c, 'reuniao'), feitas: new Set(c.feitas), uso: c.uso };
  const avisos = R.avisosEntre(e, c.de, c.ate).map((a) => `${i} ${a.id} ${a.dia} ${a.hora} ${a.tipo} ${a.instante} ${a.evento} ${R.textoAviso(a, a.instante + 61000 * (i % 20))}\n`);
  const paradas = R.paradasEntre(e, c.de, c.ate).map((p) => {
    const falta = R.faltaNaParada({ ...e, parada: { dia: p.dia, hora: p.hora, vistas: c.vistas } }, p, p.dia).map((x) => x.t.id);
    return `${i} ${p.tipo} ${p.dia} ${p.hora} ${p.instante} ${p.ids.join(',')} falta ${falta.join(',')}\n`;
  });
  return avisos.concat(paradas).join('');
}).join('');
const A = doApk.split('\n'), W = doWeb.split('\n');
// A ordem entre avisos no mesmo instante da mesma tarefa não importa.
const ordena = (l) => [...l].sort();
const a = ordena(A), w = ordena(W);
const dif = a.findIndex((x, i) => x !== w[i]);
if (a.length !== w.length || dif >= 0) { console.log(`DIFERENTES (${process.env.TZ}): apk ${a.length} x web ${w.length}\n apk: ${a[dif]}\n web: ${w[dif]}`); process.exit(1); }
const paradas = a.filter((x) => / (parada|volta) /.test(x));
console.log(`IGUAIS (${process.env.TZ}): ${a.length - 1 - paradas.length} avisos, ${paradas.filter((x) => x.includes(' parada ')).length} paradas e ${paradas.filter((x) => x.includes(' volta ')).length} chamados de volta em ${casos.length} casos`);
