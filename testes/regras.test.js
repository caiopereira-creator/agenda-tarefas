// Rode com: node --test testes/*.test.js
const { test } = require('node:test');
const assert = require('node:assert/strict');
const R = require('../web/regras.js');

const MIN = 60000;
const em = (data, hora) => R.instante(data, hora);
// "pessoal" não pula feriado: assim cada teste fala só da regra dele. Os feriados têm testes próprios.
const pontual = (extra) => ({ id: 'p', tipo: 'pontual', titulo: 'x', categoria: 'pessoal', importancia: 'alta', data: '2026-12-24', hora: null, adiada: 0, em: 0, ...extra });
const recorrente = (extra) => ({ id: 'r', tipo: 'recorrente', titulo: 'x', categoria: 'pessoal', importancia: 'alta', data: '2026-12-01', hora: null, em: 0, ...extra });
const reuniao = (extra) => ({ k: 'reuniao', id: 'm', titulo: 'x', importancia: 'alta', data: '2026-12-28', hora: '08:00', fim: '08:30', frequencia: null, em: 0, ...extra });
const estado = (tarefas, feitas = [], resto = {}) => ({ tarefas, feitas: new Set(feitas), ...resto });
const horas = (avisos) => avisos.map((a) => `${R.dataDe(a.instante)} ${R.horaDe(a.instante)}`);

test('datas', () => {
  assert.equal(R.somarDias('2026-12-31', 1), '2027-01-01');
  assert.equal(R.somarDias('2028-02-28', 1), '2028-02-29');
  assert.equal(R.diferencaDias('2027-01-01', '2026-12-24'), 8);
  assert.equal(R.diaDaSemana('2026-12-24'), 4); // quinta
  assert.equal(R.diaDaSemana('2026-12-27'), 0); // domingo
  assert.equal(R.ultimoDiaDoMes('2027-02-10'), 28);
});

test('pontual não concluída passa para o dia seguinte e conta os adiamentos', () => {
  const t = pontual();
  assert.deepEqual(R.situacao(t, '2026-12-24'), { data: '2026-12-24', adiada: 0, concluida: false });
  assert.deepEqual(R.situacao(t, '2026-12-25'), { data: '2026-12-25', adiada: 1, concluida: false });
  assert.deepEqual(R.situacao(t, '2026-12-27'), { data: '2026-12-27', adiada: 3, concluida: false });
  assert.deepEqual(R.situacao(t, '2026-12-20'), { data: '2026-12-24', adiada: 0, concluida: false }); // ainda no futuro
});

test('concluída para de passar para o dia seguinte', () => {
  const t = pontual({ concluidaEm: em('2026-12-26', '10:00') });
  assert.deepEqual(R.situacao(t, '2026-12-30'), { data: '2026-12-26', adiada: 2, concluida: true });
  assert.equal(R.tarefasDoDia(estado([t]), '2026-12-30', '2026-12-30').length, 0);
  assert.equal(R.tarefasDoDia(estado([t]), '2026-12-26', '2026-12-26')[0].feita, true);
});

test('novo prazo: volta no dia e horário dele, sem perder a conta de adiamentos', () => {
  const t = pontual({ hora: '09:00', prazoData: '2026-12-26', prazoHora: '16:00' });
  const c = R.novoPrazo(t, '2026-12-26', '10:00', '2026-12-26', '16:00');
  assert.equal(c.data, '2026-12-26'); assert.equal(c.hora, '16:00'); assert.equal(c.cobrada, true); assert.equal(c.adiada, 2);
  assert.deepEqual(horas(R.avisosEntre(estado([c]), em('2026-12-26', '12:00'), em('2026-12-26', '23:00'))), ['2026-12-26 15:45', '2026-12-26 15:55', '2026-12-26 16:00']);
  assert.match(R.textoAviso(R.proximoAviso(estado([c]), em('2026-12-26', '12:00')), em('2026-12-26', '15:45')), /^Cobrar de novo às 16:00, faltam 15 minutos$/);
  assert.equal(t.cobrada, undefined); // não altera a original
});

test('prazo avisa 15 e 5 minutos antes e na hora, mesmo sem cobrar', () => {
  const t = pontual({ prazoData: '2026-12-26', prazoHora: '16:00' });
  assert.deepEqual(horas(R.avisosEntre(estado([t]), em('2026-12-24', '08:00'), em('2026-12-31', '08:00'))), ['2026-12-26 15:45', '2026-12-26 15:55', '2026-12-26 16:00']);
});

test('prazo no mesmo horário da tarefa não duplica o aviso', () => {
  const t = pontual({ hora: '16:00', prazoData: '2026-12-24', prazoHora: '16:00' });
  assert.deepEqual(horas(R.avisosEntre(estado([t]), em('2026-12-24', '08:00'), em('2026-12-24', '23:00'))), ['2026-12-24 15:45', '2026-12-24 15:55', '2026-12-24 16:00']);
});

test('com horário: 15 e 5 minutos antes e na hora', () => {
  const t = pontual({ hora: '09:00' });
  assert.deepEqual(horas(R.avisosEntre(estado([t]), em('2026-12-24', '00:00'), em('2026-12-24', '23:59'))), ['2026-12-24 08:45', '2026-12-24 08:55', '2026-12-24 09:00']);
});

test('pontual com horário avisa de novo no dia seguinte até concluir', () => {
  const t = pontual({ hora: '09:00' });
  assert.equal(horas([R.proximoAviso(estado([t]), em('2026-12-24', '08:55'))])[0], '2026-12-24 09:00');
  assert.equal(horas([R.proximoAviso(estado([t]), em('2026-12-24', '09:00'))])[0], '2026-12-25 08:45');
  assert.equal(R.proximoAviso(estado([{ ...t, concluidaEm: em('2026-12-24', '08:50') }]), em('2026-12-24', '08:50')), null);
});

test('aviso de antes da criação da tarefa não vale', () => {
  const t = pontual({ hora: '09:00', em: em('2026-12-24', '08:50') });
  assert.deepEqual(horas(R.avisosEntre(estado([t]), em('2026-12-24', '08:00'), em('2026-12-24', '09:00'))), ['2026-12-24 08:55', '2026-12-24 09:00']);
});

test('criada a menos de 5 minutos do horário, toca na hora', () => {
  const agora = em('2026-12-24', '15:32') + 14000; const e = { tarefas: [pontual({ hora: '15:34', em: agora })], reunioes: [{ ...reuniao(), data: '2026-12-24', hora: '15:37', fim: '16:07', em: agora }], feitas: new Set() };
  assert.deepEqual(horas(R.avisosEntre(e, agora, em('2026-12-24', '16:00'))), ['2026-12-24 15:34', '2026-12-24 15:37']);
  assert.equal(R.textoAviso(R.proximoAviso(e, agora), em('2026-12-24', '15:34')), 'Às 15:34, é agora');
});

test('só tocam sozinhas a reunião e a tarefa importante com horário, dela ou do prazo', () => {
  const toca = (t) => R.avisosEntre({ tarefas: t.k ? [] : [t], reunioes: t.k ? [t] : [], feitas: new Set() }, em('2026-12-20', '00:00'), em('2027-01-10', '00:00')).length > 0;
  assert.equal(toca(reuniao()), true); assert.equal(toca(pontual({ hora: '09:00' })), true); assert.equal(toca(pontual({ prazoData: '2026-12-26', prazoHora: '16:00' })), true); assert.equal(toca(recorrente({ frequencia: 'diaria', hora: '09:00' })), true);
  for (const t of [pontual(), pontual({ prazoData: '2026-12-26' }), pontual({ hora: '09:00', importancia: 'media' }), pontual({ prazoData: '2026-12-26', prazoHora: '16:00', importancia: 'baixa' }), recorrente({ frequencia: 'diaria' }), recorrente({ frequencia: 'diaria', hora: '09:00', importancia: 'media' })]) assert.equal(toca(t), false);
  const com = estado([pontual({ hora: '09:00', prazoData: '2026-12-26' })]); const l = R.avisosEntre(com, em('2026-12-25', '10:00'), em('2026-12-27', '23:00')); assert.equal(l.length, 6);
  assert.equal(R.textoAviso(l[2], l[2].instante), 'Às 09:00, é agora. O prazo é hoje'); assert.equal(R.textoAviso(l[5], l[5].instante), 'Às 09:00, é agora');
});

test('tarefa logo depois da meia-noite avisa na noite anterior', () => {
  const t = pontual({ data: '2026-12-25', hora: '00:05' });
  assert.deepEqual(horas(R.avisosEntre(estado([t]), em('2026-12-24', '23:00'), em('2026-12-25', '01:00'))), ['2026-12-24 23:50', '2026-12-25 00:00', '2026-12-25 00:05']);
});

test('recorrente: diária, dias da semana e mensal', () => {
  const diaria = recorrente({ frequencia: 'diaria' });
  assert.equal(R.ocorre(diaria, '2026-11-30'), false); // antes de começar
  assert.equal(R.ocorre(diaria, '2026-12-01'), true);
  const semanal = recorrente({ frequencia: 'semanal', diasSemana: [1, 4] });
  assert.equal(R.ocorre(semanal, '2026-12-24'), true); // quinta
  assert.equal(R.ocorre(semanal, '2026-12-25'), false);
  const mensal = recorrente({ frequencia: 'mensal', diaMes: 31 });
  assert.equal(R.ocorre(mensal, '2026-12-31'), true);
  assert.equal(R.ocorre(mensal, '2026-12-30'), false);
  assert.equal(R.ocorre(mensal, '2027-02-28'), true); // mês curto: último dia
});

test('recorrente não feita fica registrada e não acumula no dia seguinte', () => {
  const t = recorrente({ frequencia: 'diaria', data: '2026-12-21' });
  const e = estado([t], ['r|2026-12-21', 'r|2026-12-23']);
  assert.deepEqual(R.ultimasOcorrencias(t, e, '2026-12-24', 7).map((o) => [o.dia.slice(8), o.feita]), [['21', true], ['22', false], ['23', true], ['24', false]]);
  assert.equal(R.tarefasDoDia(e, '2026-12-24', '2026-12-24').length, 1);
});

test('recorrente feita hoje não avisa hoje, só na próxima', () => {
  const t = recorrente({ frequencia: 'diaria', hora: '08:00' });
  assert.equal(horas([R.proximoAviso(estado([t], ['r|2026-12-24']), em('2026-12-24', '06:00'))])[0], '2026-12-25 07:45');
});

test('ordem do dia: horário primeiro, depois importância', () => {
  const lista = [
    pontual({ id: 'a', importancia: 'baixa' }), pontual({ id: 'b', importancia: 'alta' }),
    pontual({ id: 'c', importancia: 'baixa', hora: '14:00' }), pontual({ id: 'd', importancia: 'media', hora: '08:00' }),
    pontual({ id: 'e', importancia: 'alta', hora: '14:00' }), pontual({ id: 'f', importancia: 'media', prazoData: '2026-12-24', prazoHora: '10:00' })];
  const dia = R.tarefasDoDia(estado(lista), '2026-12-24', '2026-12-24');
  assert.deepEqual(dia.map((i) => i.t.id), ['d', 'f', 'e', 'c', 'b', 'a']);
  assert.equal(dia[1].soPrazo, true);
});

test('texto do aviso', () => {
  const a = R.proximoAviso(estado([pontual({ hora: '09:00' })]), em('2026-12-24', '08:00'));
  assert.equal(R.textoAviso(a, a.instante), 'Às 09:00, faltam 15 minutos');
  assert.equal(R.textoAviso(a, a.evento - MIN), 'Às 09:00, falta 1 minuto');
  assert.equal(R.textoAviso(a, a.evento), 'Às 09:00, é agora');
  assert.equal(R.textoAviso(a, a.evento + 6 * MIN), 'Às 09:00, já passou do horário');
});


test('reunião avulsa: só no dia dela, sem passar para o dia seguinte', () => {
  const e = { tarefas: [], reunioes: [reuniao()], feitas: new Set() };
  assert.equal(R.agendaDoDia(e, '2026-12-28', '2026-12-28').length, 1);
  assert.equal(R.agendaDoDia(e, '2026-12-29', '2026-12-29').length, 0);
  assert.deepEqual(horas(R.avisosEntre(e, em('2026-12-20', '00:00'), em('2027-01-20', '00:00'))), ['2026-12-28 07:45', '2026-12-28 07:55', '2026-12-28 08:00']);
  assert.equal(R.textoAviso(R.proximoAviso(e, em('2026-12-28', '00:00')), em('2026-12-28', '07:45')), 'Reunião às 08:00, faltam 15 minutos');
});

test('reunião que se repete: avisa em cada dia e para no dia em que já entrou', () => {
  const m = reuniao({ frequencia: 'semanal', diasSemana: [1, 2, 3, 4, 5] });
  const e = { tarefas: [], reunioes: [m], feitas: new Set(['m|2026-12-28']) };
  assert.deepEqual(horas(R.avisosEntre(e, em('2026-12-28', '00:00'), em('2026-12-30', '00:00'))), ['2026-12-29 07:45', '2026-12-29 07:55', '2026-12-29 08:00']);
  assert.equal(R.agendaDoDia(e, '2027-01-02', '2026-12-28').length, 0); // sábado
});

test('tarefas em aberto por responsável', () => {
  const e = estado([pontual({ id: 'a', responsavel: 'j' }), pontual({ id: 'b', responsavel: 'j', concluidaEm: 1 }), recorrente({ id: 'c', responsavel: 'j', frequencia: 'diaria' }), pontual({ id: 'd' }), pontual({ id: 'e', responsavel: 'excluida' })]);
  const por = R.abertasPorPessoa(Object.assign(e, { pessoas: [{ id: 'j' }, { id: 'm' }] }));
  assert.deepEqual(Object.fromEntries(Object.entries(por).map(([p, l]) => [p, l.map((t) => t.id)])), { '': ['d', 'e'], j: ['a', 'c'], m: [] });
});

test('link da reunião', () => {
  assert.equal(R.lerLink('meet.google.com/abc-defg-hij'), 'https://meet.google.com/abc-defg-hij');
  assert.equal(R.lerLink('Checkpoint\nPara participar: https://meet.google.com/abc-defg-hij.\nAté lá'), 'https://meet.google.com/abc-defg-hij');
  assert.equal(R.lerLink('javascript:alert(1)'), null);
  assert.equal(R.lerLink('sala 2'), null);
  assert.equal(R.lerLink(''), null);
  assert.equal(R.servicoDoLink('https://meet.google.com/abc'), 'Google Meet');
  assert.equal(R.servicoDoLink('https://teams.microsoft.com/l/x'), 'Microsoft Teams');
  assert.equal(R.servicoDoLink('https://us02web.zoom.us/j/1'), 'Zoom');
  assert.equal(R.servicoDoLink('https://www.exemplo.com.br/x'), 'exemplo.com.br');
});

test('horário mais um tanto não passa da meia-noite', () => {
  assert.equal(R.horaMais('08:00', 30), '08:30');
  assert.equal(R.horaMais('23:45', 30), '23:59');
});

test('o que se escreve no campo de anotar', () => {
  assert.deepEqual(R.lerAnotacao('  Ligar  para o Marcos '), { k: 'tarefa', titulo: 'Ligar para o Marcos' });
  assert.deepEqual(R.lerAnotacao(''), { k: 'tarefa', titulo: '' });
  assert.deepEqual(R.lerAnotacao('Conferir relatorio.pdf'), { k: 'tarefa', titulo: 'Conferir relatorio.pdf' });
  assert.deepEqual(R.lerAnotacao('relatorio.pdf'), { k: 'tarefa', titulo: 'relatorio.pdf' });
  assert.deepEqual(R.lerAnotacao('Ver https://sirtec.com.br/aviso com a equipe'), { k: 'tarefa', titulo: 'Ver https://sirtec.com.br/aviso com a equipe' });
  assert.deepEqual(R.lerAnotacao('https://meet.google.com/abc-defg-hij'), { k: 'reuniao', link: 'https://meet.google.com/abc-defg-hij', titulo: '' });
  assert.deepEqual(R.lerAnotacao('meet.google.com/abc-defg-hij'), { k: 'reuniao', link: 'https://meet.google.com/abc-defg-hij', titulo: '' });
  assert.deepEqual(R.lerAnotacao('Checkpoint: https://meet.google.com/abc-defg-hij'), { k: 'reuniao', link: 'https://meet.google.com/abc-defg-hij', titulo: 'Checkpoint' });
  assert.deepEqual(R.lerAnotacao('https://meet.jit.si/sala'), { k: 'reuniao', link: 'https://meet.jit.si/sala', titulo: '' });
  const convite = 'Reunião de resultados Quinta-feira, 24 de dezembro 10:00 até 11:00 Fuso horário: America/Bahia Link da videochamada: https://meet.google.com/abc-defg-hij Ou disque: (BR) +55 11 4935-0000';
  assert.deepEqual(R.lerAnotacao(convite), { k: 'reuniao', link: 'https://meet.google.com/abc-defg-hij', titulo: '' });
});

test('feriados nacionais e da Bahia', () => {
  const de2027 = [];
  for (let d = '2027-01-01'; d <= '2027-12-31'; d = R.somarDias(d, 1)) if (R.feriado(d)) de2027.push(d.slice(5));
  assert.deepEqual(de2027, ['01-01', '03-26', '04-21', '05-01', '06-24', '07-02', '09-07', '10-12', '11-02', '11-15', '11-20', '12-25']);
  assert.equal(R.feriado('2026-12-25'), 'Natal');
  assert.equal(R.feriado('2027-02-09'), null); // Carnaval é ponto facultativo
});

test('pontual da Sirtec não cai em feriado nem em fim de semana: passa para o próximo dia útil e não toca', () => {
  const t = pontual({ categoria: 'sirtec', hora: '14:00' }); // quinta, 24/12; 25 é feriado, 26 sábado, 27 domingo
  for (const hoje of ['2026-12-25', '2026-12-26', '2026-12-27', '2026-12-28']) assert.deepEqual(R.situacao(t, hoje), { data: '2026-12-28', adiada: 1, concluida: false });
  assert.deepEqual(R.situacao(t, '2026-12-29'), { data: '2026-12-29', adiada: 2, concluida: false });
  for (const dia of ['2026-12-25', '2026-12-26', '2026-12-27']) assert.equal(R.tarefasDoDia(estado([t]), dia, dia).length, 0);
  assert.equal(R.tarefasDoDia(estado([t]), '2026-12-28', '2026-12-25').length, 1);
  assert.deepEqual(horas(R.avisosEntre(estado([t]), em('2026-12-24', '12:00'), em('2026-12-28', '23:00'))), ['2026-12-24 13:45', '2026-12-24 13:55', '2026-12-24 14:00', '2026-12-28 13:45', '2026-12-28 13:55', '2026-12-28 14:00']);
  assert.equal(R.situacao(pontual({ categoria: 'sirtec', data: '2026-12-25' }), '2026-12-24').data, '2026-12-28'); // marcada no próprio feriado
  assert.equal(R.situacao(pontual({ data: '2026-12-25' }), '2026-12-24').data, '2026-12-25'); // pessoal fica
});

test('sábado escolhido de propósito vale; sem concluir, passa para a segunda', () => {
  const t = pontual({ categoria: 'sirtec', data: '2027-01-09', hora: '09:00' });
  for (const hoje of ['2027-01-05', '2027-01-09']) assert.deepEqual(R.situacao(t, hoje), { data: '2027-01-09', adiada: 0, concluida: false });
  assert.deepEqual(R.situacao(t, '2027-01-10'), { data: '2027-01-11', adiada: 1, concluida: false });
  assert.deepEqual(horas(R.avisosEntre(estado([t]), em('2027-01-08', '12:00'), em('2027-01-11', '23:00'))).map((x) => x.slice(8, 10)), ['09', '09', '09', '11', '11', '11']);
  assert.equal(R.situacao({ ...t, concluidaEm: em('2027-01-10', '10:00') }, '2027-01-12').adiada, 0); // feita no domingo: não chegou a passar dia nenhum
});

test('o que se repete não acontece no feriado nem no fim de semana', () => {
  const sirtec = (extra) => recorrente({ categoria: 'sirtec', hora: '08:00', ...extra });
  for (const dia of ['2026-12-25', '2026-12-26', '2026-12-27']) assert.equal(R.ocorre(sirtec({ frequencia: 'diaria' }), dia), false);
  assert.equal(R.ocorre(sirtec({ frequencia: 'diaria' }), '2026-12-28'), true);
  for (const dia of ['2026-12-25', '2026-12-26', '2026-12-27']) assert.equal(R.ocorre(recorrente({ frequencia: 'diaria' }), dia), true); // pessoal
  assert.equal(R.ocorre(sirtec({ frequencia: 'semanal', diasSemana: [5] }), '2026-12-25'), false);
  assert.equal(R.ocorre(sirtec({ frequencia: 'semanal', diasSemana: [6] }), '2026-12-26'), true); // sábado marcado na lista de dias
  const checkpoint = { id: 'm', k: 'reuniao', categoria: 'sirtec', data: '2026-12-01', hora: '08:00', fim: '08:30', frequencia: 'semanal', diasSemana: [1, 2, 3, 4, 5] };
  assert.equal(R.ocorre(checkpoint, '2026-12-25'), false); assert.equal(R.ocorre(checkpoint, '2026-12-24'), true); assert.equal(R.ocorre({ ...checkpoint, frequencia: 'diaria' }, '2026-12-26'), false);
  assert.equal(R.ocorre({ ...checkpoint, frequencia: null, data: '2026-12-25' }, '2026-12-25'), true); // marcada de propósito para o feriado
  assert.deepEqual(R.ultimasOcorrencias(sirtec({ frequencia: 'diaria' }), estado([]), '2026-12-28', 3).map((o) => o.dia), ['2026-12-23', '2026-12-24', '2026-12-28']);
});

test('todo mês: a tarefa que cai em dia que não conta passa para o próximo dia útil', () => {
  const t = recorrente({ categoria: 'sirtec', frequencia: 'mensal', diaMes: 1 }); // 01/01/2027 é sexta e feriado
  for (const dia of ['2027-01-01', '2027-01-02', '2027-01-03']) assert.equal(R.ocorre(t, dia), false);
  assert.equal(R.ocorre(t, '2027-01-04'), true); assert.equal(R.ocorre(t, '2027-02-01'), true); assert.equal(R.ocorre(t, '2027-02-02'), false);
  assert.equal(R.ocorre({ ...t, k: 'reuniao', hora: '08:00' }, '2027-01-04'), false);
  assert.equal(R.ocorre({ ...t, diaMes: 25, data: '2026-12-26' }, '2026-12-28'), false); // o dia marcado foi antes de a tarefa existir
  assert.equal(R.ocorre({ ...t, diaMes: 9 }, '2027-01-11'), true); // dia 9 é sábado
});

test('prazo em feriado vale no próximo dia útil', () => {
  const t = pontual({ categoria: 'sirtec', prazoData: '2026-12-25', prazoHora: '10:00' });
  assert.deepEqual(horas(R.avisosEntre(estado([t]), em('2026-12-24', '08:00'), em('2026-12-31', '08:00'))), ['2026-12-28 09:45', '2026-12-28 09:55', '2026-12-28 10:00']);
  assert.equal(R.devendoDesde(t, '2026-12-25', '23:00'), null); assert.equal(R.devendoDesde(t, '2026-12-28', '10:01'), '2026-12-28');
});

test('quem está devendo: passou do prazo ou, sem prazo, do dia', () => {
  const com = pontual({ prazoData: '2026-12-26', prazoHora: '16:00' });
  assert.equal(R.devendoDesde(com, '2026-12-26', '15:59'), null); assert.equal(R.devendoDesde(com, '2026-12-26', '16:01'), '2026-12-26'); assert.equal(R.devendoDesde(com, '2026-12-30', '08:00'), '2026-12-26');
  assert.equal(R.devendoDesde(pontual({ prazoData: '2026-12-26' }), '2026-12-26', '23:59'), null); // sem horário, vale o dia inteiro
  const sem = pontual({ hora: '09:00' });
  assert.equal(R.devendoDesde(sem, '2026-12-24', '08:00'), null); assert.equal(R.devendoDesde(sem, '2026-12-24', '09:30'), '2026-12-24');
  assert.equal(R.devendoDesde({ ...sem, concluidaEm: em('2026-12-25', '10:00') }, '2026-12-26', '08:00'), null);
  const todoDia = recorrente({ frequencia: 'diaria', hora: '09:00' }); const nada = new Set();
  assert.equal(R.devendoDesde(todoDia, '2026-12-26', '08:59', nada), null); assert.equal(R.devendoDesde(todoDia, '2026-12-26', '09:01', nada), '2026-12-26'); assert.equal(R.devendoDesde(todoDia, '2026-12-26', '09:01', new Set(['r|2026-12-26'])), null);
  assert.equal(R.devendoDesde(recorrente({ frequencia: 'diaria' }), '2026-12-26', '23:00', nada), null); assert.equal(R.devendoDesde({ ...todoDia, categoria: 'sirtec' }, '2026-12-25', '10:00', nada), null); // sem horário; feriado
});

test('prazos a mais: o primeiro não conta, e o novo prazo não apaga desde quando está devendo', () => {
  const t = pontual({ responsavel: 'j' }); assert.equal(R.prazosAMais(t), 0);
  const primeiro = R.novoPrazo(t, '2026-12-24', '09:00', '2026-12-26', null); assert.equal(R.prazosAMais(primeiro), 0); assert.equal(primeiro.hora, null); // não tinha prazo: este é o primeiro
  const outro = R.novoPrazo(primeiro, '2026-12-27', '08:00', '2026-12-28', '10:00'); assert.equal(R.prazosAMais(outro), 1); assert.equal(outro.devendoDesde, '2026-12-26'); assert.equal(R.devendoDesde(outro, '2026-12-27', '09:00'), '2026-12-26');
  assert.equal(R.prazosAMais(R.novoPrazo(outro, '2026-12-28', '11:00', '2026-12-29', '10:00')), 2);
  assert.equal(R.prazosAMais(R.novoPrazo(pontual({ prazoData: '2026-12-24' }), '2026-12-24', '09:00', '2026-12-28', null)), 1); // o prazo da ficha é o primeiro
  assert.equal(R.prazosAMais({ cobrada: true }), 0); assert.equal(R.prazosAMais({ cobrada: true, cobrancas: 3 }), 2); // cobradas antes de existir esta conta
  assert.equal(R.prazosAMais({ ...outro, cobrancas: outro.cobrancas + 1 }), 2); // o Cobrei de um APK antigo, depois desta conta
  assert.equal(R.novoPrazo({ ...t, guardada: 5 }, '2026-12-24', '09:00', '2026-12-28', null).guardada, null);
  assert.deepEqual([t, pontual({ cobrada: true }), pontual({ prazoData: '2026-12-24' }), recorrente({ responsavel: 'j' }), reuniao()].map(R.ehCobranca), [true, true, false, false, false]);
});

test('reunião não tem importância: toca sempre o toque dela e vem primeiro no mesmo horário', () => {
  assert.deepEqual([{ k: 'reuniao' }, { k: 'reuniao', importancia: 'baixa' }, pontual()].map(R.toqueDe), ['reuniao', 'reuniao', 'importante']);
  const e = estado([pontual({ id: 'm', hora: '10:00', importancia: 'media', criadaEm: 1 }), pontual({ id: 'a', hora: '10:00', criadaEm: 2 })]); e.reunioes = [{ id: 'r', k: 'reuniao', titulo: 'R', data: '2026-12-24', hora: '10:00', fim: '11:00', categoria: 'sirtec', criadaEm: 1 }];
  assert.deepEqual(R.agendaDoDia(e, '2026-12-24', '2026-12-24').map((i) => i.t.id), ['r', 'a', 'm']);
});

// ---- paradas ----
const paradas = (e, de, ate) => R.paradasEntre(e, de, ate).map((p) => `${p.dia.slice(5)} ${p.hora} ${p.tipo === 'volta' ? 'volta ' : ''}${p.ids.join('')}`);
const comum = (id, extra) => pontual({ id, importancia: 'media', criadaEm: id.charCodeAt(0), ...extra });

test('cada parada toca uma vez, e só se houver tarefa pendente', () => {
  const e = estado([comum('a')]);
  assert.deepEqual(paradas(e, em('2026-12-24', '00:00'), em('2026-12-24', '23:59')), ['12-24 08:00 a', '12-24 13:00 a', '12-24 17:00 a']);
  assert.deepEqual(paradas(e, em('2026-12-24', '13:00'), em('2026-12-24', '17:00')), ['12-24 17:00 a']); // a das 13h já foi
  assert.deepEqual(paradas(estado([comum('a', { concluidaEm: em('2026-12-24', '07:00') })]), em('2026-12-24', '00:00'), em('2026-12-25', '23:59')), []);
  assert.deepEqual(paradas(estado([]), em('2026-12-24', '00:00'), em('2026-12-25', '23:59')), []);
  const e2 = estado([]); e2.reunioes = [reuniao({ data: '2026-12-24' })]; assert.deepEqual(paradas(e2, em('2026-12-24', '00:00'), em('2026-12-24', '23:59')), []); // reunião não entra em parada
});

test('a parada mostra até 5: primeiro as de horário antes da próxima, depois por importância', () => {
  const e = estado([
    comum('a', { importancia: 'baixa' }), comum('b'), comum('c', { importancia: 'alta' }), comum('d', { hora: '15:00' }), comum('e', { importancia: 'baixa', hora: '11:30' }),
    comum('f', { hora: '09:00' }), comum('g'), comum('h', { prazoData: '2026-12-24', prazoHora: '10:00' })]);
  const de = (hora) => R.tarefasDaParada(e, '2026-12-24', hora).map((i) => i.t.id).join('');
  assert.equal(de('08:00'), 'fhecb'); // 09:00, 10:00 do prazo e 11:30; depois a alta e a média mais antiga
  assert.equal(de('13:00'), 'fhedc'); // agora a das 15:00 tem a vez dela
  e.tarefas = e.tarefas.filter((t) => !'fhe'.includes(t.id)); assert.equal(de('13:00'), 'dcbga'); // abriu vaga
});

test('importante com horário só entra na parada depois que tocou e ficou sem resposta', () => {
  const na = (t, dia, hora) => R.tarefasDaParada(estado([t]), dia, hora).length === 1;
  const t = pontual({ hora: '13:00' });
  assert.equal(na(t, '2026-12-24', '08:00'), false); assert.equal(na(t, '2026-12-24', '13:00'), false); assert.equal(na(t, '2026-12-24', '17:00'), true);
  assert.equal(na(pontual({ hora: '18:00' }), '2026-12-24', '17:00'), false); assert.equal(na(pontual({ hora: '18:00' }), '2026-12-25', '08:00'), true); // tocou ontem
  const doPrazo = pontual({ prazoData: '2026-12-26', prazoHora: '10:00' });
  assert.equal(na(doPrazo, '2026-12-25', '17:00'), false); assert.equal(na(doPrazo, '2026-12-26', '08:00'), false); assert.equal(na(doPrazo, '2026-12-26', '13:00'), true);
  assert.equal(na(pontual(), '2026-12-24', '08:00'), true); // importante sem horário espera a parada
  const todoDia = recorrente({ frequencia: 'diaria', hora: '09:20' }); assert.equal(na(todoDia, '2026-12-24', '08:00'), false); assert.equal(na(todoDia, '2026-12-24', '13:00'), true); assert.equal(na(todoDia, '2026-12-25', '08:00'), false);
});

test('sábado, domingo e feriado: só para o que é pessoal', () => {
  const e = estado([comum('s', { categoria: 'sirtec' }), comum('p')]);
  assert.deepEqual(paradas(e, em('2026-12-24', '17:00'), em('2026-12-28', '08:00')).filter((x) => x.includes('08:00')), ['12-25 08:00 p', '12-26 08:00 p', '12-27 08:00 p', '12-28 08:00 ps']);
});

test('o que falta responder na parada: sai o que foi resolvido ou respondido em qualquer aparelho', () => {
  const parada = { dia: '2026-12-24', hora: '13:00', ids: ['a', 'b', 'c', 'r'] }; const r = recorrente({ frequencia: 'diaria', importancia: 'media' });
  const falta = (e) => R.faltaNaParada(e, parada, '2026-12-24').map((i) => i.t.id).join('');
  const e = estado([comum('a'), comum('b'), comum('c'), comum('d'), r]); assert.equal(falta(e), 'abcr'); // a d chegou depois: fica para a próxima
  assert.equal(falta({ ...e, parada: { dia: '2026-12-24', hora: '13:00', vistas: ['a', 'r'] } }), 'bc'); assert.equal(falta({ ...e, parada: { dia: '2026-12-24', hora: '08:00', vistas: ['a'] } }), 'abcr'); // o "Ainda não" das 8h não vale às 13h
  e.tarefas = [comum('a', { concluidaEm: 1 }), R.mudarDia(comum('b'), '2026-12-24', '2026-12-28'), comum('c', { guardada: 1 }), r]; assert.equal(falta(e), 'r');
  assert.equal(falta({ ...e, feitas: new Set(['r|2026-12-24']) }), ''); assert.deepEqual(R.faltaNaParada(e, parada, '2026-12-25'), []); // virou o dia
});

test('"Não vou fazer" na que se repete vale só para aquele dia', () => {
  const t = recorrente({ frequencia: 'diaria' }); const e = estado([t], ['r|2026-12-24'], { puladas: new Set(['r|2026-12-24']) });
  assert.equal(R.tarefasDoDia(e, '2026-12-24', '2026-12-24').length, 0); assert.equal(R.tarefasDoDia(e, '2026-12-25', '2026-12-24').length, 1);
  assert.deepEqual(R.ultimasOcorrencias(t, e, '2026-12-24', 1), [{ dia: '2026-12-24', feita: false, pulada: true }]);
});

test('mudar o dia guarda os adiamentos e o prazo, e mudar para depois conta mais um', () => {
  const m = R.mudarDia(comum('a', { prazoData: '2026-12-30', hora: '09:00' }), '2026-12-26', '2026-12-28');
  assert.deepEqual([m.data, m.adiada, m.prazoData, m.hora, m.mudouEm], ['2026-12-28', 3, '2026-12-30', '09:00', '2026-12-26']); assert.equal(R.situacao(m, '2026-12-29').adiada, 4);
  assert.equal(R.mudarDia(comum('a'), '2026-12-24', '2026-12-25').adiada, 1); assert.equal(R.mudarDia(comum('a'), '2026-12-26', '2026-12-26').adiada, 2); // trazer para hoje não é adiar
  assert.equal(R.mudarDia(comum('a', { data: '2026-12-30' }), '2026-12-26', '2026-12-28').adiada, 0); // nem antecipar
});

test('em que parada a tarefa aparece', () => {
  const onde = (t, dia, hora) => { const p = R.paradasDaTarefa(t, em(dia, hora)); return p && `${p.dia.slice(5)} ${p.horas.join(' ')}`; };
  assert.equal(onde(comum('a'), '2026-12-24', '07:00'), '12-24 08:00'); assert.equal(onde(comum('a'), '2026-12-24', '09:00'), '12-24 13:00'); assert.equal(onde(comum('a'), '2026-12-24', '18:00'), '12-25 08:00');
  assert.equal(onde(comum('a', { categoria: 'sirtec' }), '2026-12-24', '18:00'), '12-28 08:00');
  assert.equal(onde(comum('a', { data: '2026-12-28', hora: '15:00' }), '2026-12-24', '09:00'), '12-28 08:00 13:00'); assert.equal(onde(comum('a', { hora: '15:00' }), '2026-12-24', '13:10'), '12-24 17:00'); // a de antes do horário já passou
  assert.equal(onde(recorrente({ importancia: 'media', frequencia: 'semanal', diasSemana: [1] }), '2026-12-24', '09:00'), '12-28 08:00');
});

// ---- volta sem acúmulo ----
test('a volta vale depois de 3 dias úteis sem uso; sábado, domingo e feriado não contam', () => {
  assert.equal(R.ausenteDesde('2026-12-14'), '2026-12-18'); // segunda: terça, quarta e quinta sem uso
  assert.equal(R.ausenteDesde('2026-12-24'), '2026-12-31'); // 25 é feriado, 26 e 27 fim de semana: contam 28, 29 e 30
  assert.equal(R.ausenteDesde('2026-12-15'), '2026-12-19'); assert.equal(R.ausenteDesde(null), null);
  const e = estado([comum('a', { data: '2026-12-14' })], [], { uso: '2026-12-14' });
  assert.equal(R.emVolta(e, '2026-12-17'), false); assert.equal(R.emVolta(e, '2026-12-18'), true);
  assert.equal(R.emVolta(estado([comum('a', { data: '2026-12-18' })], [], { uso: '2026-12-14' }), '2026-12-18'), false); // nada ficou para trás
});

test('enquanto não volta: um aviso só, às 8h dos dias úteis, e as atrasadas não tocam', () => {
  const e = estado([pontual({ id: 'x', data: '2026-12-14', hora: '10:00' }), comum('a', { data: '2026-12-15' }), pontual({ id: 'h', data: '2026-12-21', hora: '10:00' }), comum('n', { data: '2026-12-21' })], [], { uso: '2026-12-14' });
  e.reunioes = [reuniao({ data: '2026-12-21', hora: '15:00' })];
  assert.deepEqual(paradas(e, em('2026-12-17', '12:00'), em('2026-12-21', '23:59')), ['12-17 13:00 xa', '12-17 17:00 xa', '12-18 08:00 volta xa', '12-21 08:00 volta xa']);
  assert.deepEqual(R.avisosEntre(e, em('2026-12-17', '00:00'), em('2026-12-21', '23:59')).map((a) => `${a.dia.slice(8)}${a.id}`), ['17x', '17x', '17x', '21h', '21h', '21h', '21m', '21m', '21m']); // do próprio dia, continua
  assert.deepEqual(R.tarefasDoDia(e, '2026-12-21', '2026-12-21').map((i) => i.t.id), ['h', 'n']);
  e.uso = '2026-12-18'; assert.deepEqual(paradas(e, em('2026-12-21', '07:00'), em('2026-12-21', '09:00')), ['12-21 08:00 xan']); // a importante das 10:00 do dia ainda vai tocar
});

test('guardada não toca, não entra na parada nem na lista do dia', () => {
  const e = estado([pontual({ hora: '10:00', guardada: 1 }), comum('a', { guardada: 1 })]);
  assert.equal(R.tarefasDoDia(e, '2026-12-24', '2026-12-24').length, 0); assert.deepEqual(paradas(e, em('2026-12-24', '00:00'), em('2026-12-24', '23:59')), []);
  assert.deepEqual(R.avisosEntre(e, em('2026-12-24', '00:00'), em('2026-12-31', '00:00')), []); assert.equal(R.emVolta({ ...e, uso: '2026-12-01' }, '2026-12-30'), false);
  assert.deepEqual(R.tarefasDoDia(estado([R.mudarDia(e.tarefas[1], '2026-12-26', '2026-12-26')]), '2026-12-26', '2026-12-26').map((i) => [i.t.id, i.adiada]), [['a', 2]]);
});

// ---- anotar em uma frase ----
test('a frase: responsável, dia, horário, prazo e importante', () => {
  const pessoas = [{ id: 'joao', nome: 'João Batista' }, { id: 'marcos', nome: 'Marcos' }, { id: 'lima', nome: 'Ana Lima' }, { id: 'paula', nome: 'Ana Paula' }];
  const ler = (frase, { hoje = '2026-12-21', agora = '09:00', dia = hoje, categoria = 'sirtec' } = {}) => { // segunda, 21/12
    const d = R.lerFrase(frase, pessoas, hoje, agora, dia, categoria);
    return [d.titulo, d.responsavel, d.data.slice(5) + (d.hora ? ` ${d.hora}` : ''), d.prazoData && `até ${d.prazoData.slice(5)}${d.prazoHora ? ` ${d.prazoHora}` : ''}`, d.importancia === 'alta' ? 'importante' : null].filter(Boolean).join(', ');
  };
  for (const [frase, esperado] of [
    ['João enviar fotos da frota até sexta 14h importante', 'Enviar fotos da frota, joao, 12-21, até 12-25 14:00, importante'],
    ['enviar fotos', 'Enviar fotos, 12-21'],
    ['Conferir EPI amanhã', 'Conferir EPI, 12-22'],
    ['hoje 14:30 ligar para o RH', 'Ligar para o RH, 12-21 14:30'],
    ['Pagar boleto 28/12', 'Pagar boleto, 12-28'], ['Pagar boleto dia 28', 'Pagar boleto, 12-28'], ['Pagar boleto 28 de dezembro de 2026 às 9h', 'Pagar boleto, 12-28 09:00'], ['Pagar boleto até 05/01', 'Pagar boleto, 12-21, até 01-05'],
    ['Reunir a equipe na próxima quarta-feira às 9 e meia', 'Reunir a equipe, 12-23 09:30'], ['Ver escala segunda', 'Ver escala, 12-28'],
    ['Verificar carro às 2 da tarde', 'Verificar carro, 12-21 14:00'], ['Verificar carro 8h', 'Verificar carro, 12-22 08:00'], ['Verificar carro até 14h', 'Verificar carro, 12-21, até 12-21 14:00'],
    ['Enviar fotos da frota Marcos', 'Enviar fotos da frota, marcos, 12-21'], ['Marcos: ver o carro até amanhã 10h', 'Ver o carro, marcos, 12-21, até 12-22 10:00'], ['Ana Paula enviar escala', 'Enviar escala, paula, 12-21'],
    ['Cobrar João as fotos da frota sexta', 'Cobrar João as fotos da frota, joao, 12-25'], ['importante: ligar para Seabra', 'Ligar para Seabra, 12-21, importante'], ['Enviar documento importante para o RH', 'Enviar documento importante para o RH, 12-21, importante'],
    // o que não entende fica no nome
    ['Ana enviar escala', 'Ana enviar escala, 12-21'], ['Pedro enviar escala', 'Pedro enviar escala, 12-21'], ['Ligar para o João', 'Ligar para o João, 12-21'], ['Marcos e João enviar fotos', 'Marcos e João enviar fotos, 12-21'],
    ['Pedir segunda via da conta', 'Pedir segunda via da conta, 12-21'], ['Enviar relatório de sexta', 'Enviar relatório de sexta, 12-21'], ['Enviar relatório toda sexta', 'Enviar relatório toda sexta, 12-21'], ['Conferir ponto de segunda a sexta', 'Conferir ponto de segunda a sexta, 12-21'],
    ['Ata da reunião das 14h', 'Ata da reunião das 14h, 12-21'], ['Treinamento 14h às 16h', 'Treinamento 14h às 16h, 12-21'], ['Treinamento 2h', 'Treinamento 2h, 12-21'], ['Conferir as 14 equipes', 'Conferir as 14 equipes, 12-21'], ['Pagar 30/02', 'Pagar 30/02, 12-21'],
  ]) assert.equal(ler(frase), esperado);
  assert.equal(ler('Enviar fotos', { hoje: '2026-12-26' }), 'Enviar fotos, 12-28'); assert.equal(ler('Enviar fotos hoje', { hoje: '2026-12-26' }), 'Enviar fotos, 12-26'); assert.equal(ler('Lavar o carro', { hoje: '2026-12-26', categoria: 'pessoal' }), 'Lavar o carro, 12-26'); // sábado
  assert.equal(ler('Enviar fotos 8h', { hoje: '2026-12-24' }), 'Enviar fotos, 12-28 08:00'); assert.equal(ler('Enviar fotos', { dia: '2026-12-23' }), 'Enviar fotos, 12-23'); assert.equal(ler('Enviar fotos até amanhã', { dia: '2026-12-23' }), 'Enviar fotos, 12-21, até 12-22');
  assert.equal(R.lerFrase('Pagar boleto 20/12', pessoas, '2026-12-21', '09:00', '2026-12-21', 'sirtec').data, '2027-12-20'); assert.equal(R.lerFrase('amanhã 14h', pessoas, '2026-12-21', '09:00', '2026-12-21', 'sirtec').titulo, '');
});
