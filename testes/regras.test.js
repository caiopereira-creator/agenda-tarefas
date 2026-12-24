// Rode com: node --test testes/*.test.js
const { test } = require('node:test');
const assert = require('node:assert/strict');
const R = require('../web/regras.js');

const MIN = 60000;
const em = (data, hora) => R.instante(data, hora);
// "pessoal" não pula feriado: assim cada teste fala só da regra dele. Os feriados têm testes próprios.
const pontual = (extra) => ({ id: 'p', tipo: 'pontual', titulo: 'x', categoria: 'pessoal', importancia: 'alta', data: '2026-12-24', hora: null, adiada: 0, em: 0, ...extra });
const recorrente = (extra) => ({ id: 'r', tipo: 'recorrente', titulo: 'x', categoria: 'pessoal', importancia: 'media', data: '2026-12-01', hora: null, em: 0, ...extra });
const reuniao = (extra) => ({ k: 'reuniao', id: 'm', titulo: 'x', importancia: 'alta', data: '2026-12-28', hora: '08:00', fim: '08:30', frequencia: null, em: 0, ...extra });
const estado = (tarefas, feitas = []) => ({ tarefas, feitas: new Set(feitas) });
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

test('cobrei: volta no dia e horário do prazo, sem perder a conta de adiamentos', () => {
  const t = pontual({ hora: '09:00', prazoData: '2026-12-26', prazoHora: '16:00' });
  const c = R.cobrar(t, '2026-12-26', '10:00', '2026-12-26', '16:00');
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

test('sem horário: avisa às 8 da manhã do dia, uma vez', () => {
  const tudo = (t) => horas(R.avisosEntre(estado([t]), em('2026-12-20', '00:00'), em('2027-01-10', '00:00')));
  assert.deepEqual(tudo(pontual()), ['2026-12-24 08:00']); assert.equal(R.textoAviso(R.proximoAviso(estado([pontual()]), em('2026-12-24', '00:00')), 0), 'É para hoje');
  assert.deepEqual(tudo(pontual({ em: em('2026-12-24', '15:00') })), ['2026-12-25 08:00']); // anotada para hoje depois das 8: se não for concluída, avisa amanhã
  assert.deepEqual(tudo(pontual({ em: em('2026-12-24', '15:00'), categoria: 'sirtec' })), ['2026-12-28 08:00']); // amanhã é feriado, depois vem o fim de semana
  assert.deepEqual(tudo(pontual({ data: '2026-12-28', em: em('2026-12-24', '15:00') })), ['2026-12-28 08:00']);
  assert.deepEqual(tudo(recorrente({ frequencia: 'semanal', diasSemana: [1] })), ['2026-12-21 08:00', '2026-12-28 08:00', '2027-01-04 08:00']);
  assert.deepEqual(tudo(pontual({ concluidaEm: 1 })), []);
});

test('prazo só com o dia avisa às 8 da manhã; com horário na tarefa, diz que o prazo é hoje', () => {
  const sem = estado([pontual({ prazoData: '2026-12-26' })]); assert.deepEqual(horas(R.avisosEntre(sem, em('2026-12-24', '08:00'), em('2026-12-31', '00:00'))), ['2026-12-26 08:00']);
  assert.equal(R.textoAviso(R.proximoAviso(sem, em('2026-12-24', '08:00')), em('2026-12-26', '08:00')), 'O prazo é hoje');
  assert.equal(R.textoAviso(R.proximoAviso(estado([pontual({ data: '2026-12-26', prazoData: '2026-12-26', cobrada: true })]), em('2026-12-24', '00:00')), 0), 'Cobrar de novo hoje');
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
  assert.deepEqual(R.ultimasOcorrencias(t, e.feitas, '2026-12-24', 7), [
    { dia: '2026-12-21', feita: true }, { dia: '2026-12-22', feita: false }, { dia: '2026-12-23', feita: true }, { dia: '2026-12-24', feita: false }]);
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
  assert.deepEqual(R.ultimasOcorrencias(sirtec({ frequencia: 'diaria' }), new Set(), '2026-12-28', 3).map((o) => o.dia), ['2026-12-23', '2026-12-24', '2026-12-28']);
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

test('cobrar conta as vezes e não apaga desde quando está devendo', () => {
  const t = pontual({ prazoData: '2026-12-24', prazoHora: '10:00' });
  const antes = R.cobrar(t, '2026-12-24', '09:00', '2026-12-24', '10:00'); // cobrou antes de vencer
  assert.equal(antes.cobrancas, 1); assert.equal(antes.devendoDesde, null);
  const depois = R.cobrar(antes, '2026-12-26', '08:00', '2026-12-28', '10:00');
  assert.equal(depois.cobrancas, 2); assert.equal(depois.devendoDesde, '2026-12-24'); assert.equal(R.devendoDesde(depois, '2026-12-27', '08:00'), '2026-12-24');
  assert.equal(R.vezesCobrada({ cobrada: true }), 1); assert.equal(R.vezesCobrada({}), 0); // cobradas antes de existir a conta
});

test('reunião não tem importância: toca sempre o toque dela e vem primeiro no mesmo horário', () => {
  assert.deepEqual([{ k: 'reuniao' }, { k: 'reuniao', importancia: 'baixa' }, pontual(), pontual({ importancia: 'media' })].map(R.toqueDe), ['reuniao', 'reuniao', 'importante', 'rapido']);
  const e = estado([pontual({ id: 'm', hora: '10:00', importancia: 'media', criadaEm: 1 }), pontual({ id: 'a', hora: '10:00', criadaEm: 2 })]); e.reunioes = [{ id: 'r', k: 'reuniao', titulo: 'R', data: '2026-12-24', hora: '10:00', fim: '11:00', categoria: 'sirtec', criadaEm: 1 }];
  assert.deepEqual(R.agendaDoDia(e, '2026-12-24', '2026-12-24').map((i) => i.t.id), ['r', 'a', 'm']);
});
