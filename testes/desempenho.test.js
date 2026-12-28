const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('../web/regras.js');
const D = require('../web/desempenho.js');

const em = (dia, hora = '09:00') => R.instante(dia, hora);
let n = 0;
const tarefa = (dados) => ({ id: `t${++n}`, em: em('2026-12-01'), k: 'tarefa', tipo: 'pontual', titulo: 'x', importancia: 'media', categoria: 'sirtec', data: '2026-12-01', hora: null, criadaEm: em('2026-12-01'), adiada: 0, concluidaEm: null, prazoData: null, prazoHora: null, responsavel: null, ...dados });
const base = (tarefas, mais = {}) => ({ tarefas, pessoas: [], feitas: new Set(), puladas: new Set(), ...mais });
const contar = (b, mais = {}) => D.calcular(b, { hoje: '2026-12-22', hora: '12:00', dias: 7, categoria: 'tudo', pessoa: null, ...mais });

test('dias de atraso: contam depois do prazo, sem fim de semana nem feriado no que é da Sirtec', () => {
  assert.deepEqual(D.atrasos(tarefa({ prazoData: '2026-12-04', concluidaEm: em('2026-12-08') }), '2026-12-22'), ['2026-12-07', '2026-12-08']); // sexta; ficou pronta na terça
  assert.deepEqual(D.atrasos(tarefa({ categoria: 'pessoal', prazoData: '2026-12-04', concluidaEm: em('2026-12-06') }), '2026-12-22'), ['2026-12-05', '2026-12-06']);
  assert.deepEqual(D.atrasos(tarefa({ data: '2026-12-01', prazoData: '2026-12-11' }), '2026-12-10'), []); // ainda dentro do prazo, mesmo passando de um dia para o outro na lista
  assert.deepEqual(D.atrasos(tarefa({ prazoData: '2026-12-24' }), '2026-12-28'), ['2026-12-28']); // 25 é feriado
  assert.deepEqual(D.atrasos(tarefa({ prazoData: '2026-12-01', guardada: em('2026-12-02') }), '2026-12-22'), ['2026-12-02']); // guardada para de contar
  assert.deepEqual(D.atrasos(tarefa({ prazoData: '2026-12-01', excluida: true, em: em('2026-12-03') }), '2026-12-22'), ['2026-12-02', '2026-12-03']); // eliminada também
});

test('dias de atraso: o novo prazo não apaga o atraso, e sem prazo vale cada vez que a tarefa foi para outro dia', () => {
  const cobrada = R.novoPrazo(tarefa({ prazoData: '2026-12-01' }), '2026-12-03', '10:00', '2026-12-07', null);
  assert.deepEqual(D.atrasos(cobrada, '2026-12-04'), ['2026-12-02', '2026-12-03', '2026-12-04']); assert.deepEqual(D.prazosDados(cobrada), ['2026-12-03']);
  const mudou = R.mudarDia(tarefa({ data: '2026-12-01' }), '2026-12-03', '2026-12-09'); // ficou dois dias parada e foi para o dia 9
  assert.deepEqual(D.atrasos(mudou, '2026-12-08'), ['2026-12-01', '2026-12-02', '2026-12-03']); assert.deepEqual(D.atrasos(mudou, '2026-12-10').slice(3), ['2026-12-10']);
  assert.deepEqual(D.atrasos(tarefa({ data: '2026-12-08', adiada: 2 }), '2026-12-08'), ['2026-12-04', '2026-12-07']); // de antes de guardar o dia da mudança
  assert.deepEqual(D.prazosDados(tarefa({ cobrada: true, cobrancas: 3 })), ['2026-12-01', '2026-12-01']); // do APK antigo, que só tem a conta
});

test('no prazo: até o primeiro prazo ou, sem prazo, no dia marcado', () => {
  const ok = (dados) => D.noPrazo(tarefa(dados));
  assert.equal(ok({ prazoData: '2026-12-04', concluidaEm: em('2026-12-04', '18:00') }), true); assert.equal(ok({ prazoData: '2026-12-04', prazoHora: '14:00', concluidaEm: em('2026-12-04', '18:00') }), false);
  assert.equal(ok({ prazoData: '2026-12-04', concluidaEm: em('2026-12-07') }), false); assert.equal(ok({ prazoData: '2026-12-25', concluidaEm: em('2026-12-28') }), true); // o prazo em feriado passa para o dia útil
  assert.equal(ok({ data: '2026-12-01', hora: '09:00', concluidaEm: em('2026-12-01', '17:00') }), true); assert.equal(ok({ data: '2026-12-01', concluidaEm: em('2026-12-02') }), false);
  assert.equal(ok({ ...R.mudarDia(tarefa(), '2026-12-01', '2026-12-04'), concluidaEm: em('2026-12-04') }), false); // mudou o dia
  const primeiro = R.novoPrazo(tarefa({ responsavel: 'j' }), '2026-12-01', '08:00', '2026-12-03', null); assert.equal(D.noPrazo({ ...primeiro, concluidaEm: em('2026-12-03') }), true); // o primeiro prazo não é a mais
  assert.equal(D.noPrazo({ ...R.novoPrazo(primeiro, '2026-12-02', '08:00', '2026-12-04', null), concluidaEm: em('2026-12-04') }), false); // precisou de outro prazo
});

test('os números do período e os do período anterior', () => {
  const b = base([
    tarefa({ responsavel: 'j', prazoData: '2026-12-15', concluidaEm: em('2026-12-17'), criadaEm: em('2026-12-14') }), // adiada: dois dias
    tarefa({ responsavel: 'j', prazoData: '2026-12-18', concluidaEm: em('2026-12-18'), criadaEm: em('2026-12-17') }),
    tarefa({ responsavel: 'm', data: '2026-12-14', prazoData: '2026-12-21' }), // aberta, um dia de atraso
    tarefa({ responsavel: 'm', data: '2026-12-22', criadaEm: em('2026-12-21') }), // é para hoje: ainda não entra
    tarefa({ responsavel: 'velho', concluidaEm: em('2026-12-10'), data: '2026-12-10' }),
    tarefa({ excluida: true, criadaEm: em('2026-12-21', '10:00'), em: em('2026-12-21', '10:02') }), // anotada por engano
    tarefa({ data: '2026-12-21', excluida: true, criadaEm: em('2026-12-20'), em: em('2026-12-21') }), // não vou fazer
  ], { pessoas: [{ id: 'j', nome: 'João' }, { id: 'm', nome: 'Marcos' }, { id: 'velho', nome: 'Pedro', excluida: true }, { id: 'z', nome: 'Zeca' }] });
  const r = contar(b); assert.deepEqual([r.de, r.ate, r.inicio], ['2026-12-16', '2026-12-22', '2026-12-01']);
  const { concluidas, noPrazo, adiadas, tarefas, atraso, pendentes, atrasadas, entraram, sairam, tempo } = r.totais;
  assert.deepEqual({ concluidas, noPrazo, adiadas, tarefas, atraso, pendentes, atrasadas, entraram, sairam }, { concluidas: 2, noPrazo: 1, adiadas: 2, tarefas: 4, atraso: 3, pendentes: 2, atrasadas: 1, entraram: 3, sairam: 3 });
  assert.equal(tempo, 2 * 86400000); assert.equal(r.antes.concluidas, 1); assert.equal(contar(b, { dias: 30 }).antes, null); // 30 dias antes ninguém usava
  assert.deepEqual(r.pessoas.map((p) => [p.nome, p.adiadas, p.tarefas, p.pendentes]), [['', 0, 1, 0], ['João', 1, 2, 0], ['Marcos', 1, 1, 2], ['Zeca', 0, 0, 0]]); assert.equal(contar(b, { dias: 30 }).pessoas.some((p) => p.nome === 'Pedro' && p.excluida), true);
  assert.deepEqual(D.quemAdia(r).map((p) => p.nome), ['Marcos', 'João']); assert.deepEqual(r.maisAdiadas.map((x) => x.t.responsavel), ['m']);
  assert.deepEqual(D.emResumo(r), ['Marcos é quem mais adia: 1 de 1 tarefa.', 'Entraram 3 tarefas e saíram 3: a lista ficou do mesmo tamanho.', 'As concluídas no prazo caíram de 100% para 50%.']);
  const so = contar(b, { pessoa: 'j' }); assert.deepEqual([so.totais.concluidas, so.totais.adiadas, so.pessoas.length], [2, 1, 4]); assert.deepEqual(D.emResumo(so), ['Entrou 1 tarefa e saíram 2: a lista diminuiu 1.']);
});

test('empate em quem mais adia aparece junto, e o que está sem responsável é "Você"', () => {
  const b = base(['j', 'm', null].map((responsavel) => tarefa({ responsavel, data: '2026-12-17', concluidaEm: em('2026-12-18') })), { pessoas: [{ id: 'j', nome: 'João' }, { id: 'm', nome: 'Marcos' }] });
  assert.equal(D.emResumo(contar(b))[0], 'Você, João e Marcos são quem mais adia: 1 de 1 tarefa cada.');
  assert.deepEqual(contar(b, { categoria: 'pessoal' }).totais.tarefas, 0); assert.deepEqual(D.emResumo(contar(base([]))), []);
});

test('concluídas ao longo do tempo: por dia, por semana ou por mês, e a soma bate', () => {
  const b = base(['2026-08-03', '2026-10-05', '2026-12-02', '2026-12-15', '2026-12-21', '2026-12-22'].map((data) => tarefa({ data, criadaEm: em(data), concluidaEm: em(data, '10:00') })));
  const r = (dias) => contar(b, { dias }).tempo; const total = (l) => l.reduce((s, x) => s + x.noPrazo + x.fora, 0);
  assert.equal(r(7).length, 7); assert.equal(r(7)[0].passo, 'dia'); assert.equal(total(r(7)), 2);
  assert.deepEqual(r(30).map((x) => [x.de, x.ate]), [['2026-11-23', '2026-11-29'], ['2026-11-30', '2026-12-06'], ['2026-12-07', '2026-12-13'], ['2026-12-14', '2026-12-20'], ['2026-12-21', '2026-12-22']]); assert.equal(total(r(30)), 4);
  assert.equal(r(null)[0].passo, 'semana'); assert.equal(total(r(null)), 6);
  b.tarefas.push(tarefa({ data: '2026-01-15', criadaEm: em('2026-01-15'), concluidaEm: em('2026-01-15') })); assert.deepEqual([r(null)[0].passo, r(null).length, total(r(null))], ['mes', 12, 7]);
});

test('o que se repete: feitas de previstas; "Não vou fazer" não é feita e a de hoje só conta depois de respondida', () => {
  const t = tarefa({ tipo: 'recorrente', frequencia: 'diaria', data: '2026-12-01' }); const b = base([t]);
  for (const d of ['2026-12-16', '2026-12-17', '2026-12-18']) b.feitas.add(R.idFeita(t.id, d));
  b.puladas.add(R.idFeita(t.id, '2026-12-18')); const r = () => contar(b).rotina.map((x) => [x.feitas, x.previstas])[0];
  assert.deepEqual(r(), [2, 4]); // 16, 17, 18 e 21; sábado, domingo e hoje não
  b.feitas.add(R.idFeita(t.id, '2026-12-22')); assert.deepEqual(r(), [3, 5]); assert.equal(contar(b).totais.concluidas, 0);
});
