/*
 * Números da tela Desempenho, que só existe no webapp. Usa as datas de regras.js: sábado, domingo e feriado não contam
 * para o que é da Sirtec.
 *
 * "base" é { tarefas, pessoas, feitas, puladas } com tudo o que já passou pela conta, inclusive o que foi excluído.
 * As contas são das tarefas pontuais; as que se repetem ficam só em "rotina".
 */
(function (raiz, criar) {
  if (typeof module === 'object' && module.exports) module.exports = criar(require('./regras.js'));
  else raiz.Desempenho = criar(raiz.Regras);
})(typeof self !== 'undefined' ? self : this, function (R) {
  'use strict';

  const ENGANO = 10 * R.MINUTO; // excluída logo depois de anotada: foi engano, e não entra em conta nenhuma
  const soma = (lista, f) => lista.reduce((n, x) => n + f(x), 0);
  const nasceu = (t) => R.dataDe(t.criadaEm || t.em || 0);
  const saiu = (t) => (t.concluidaEm ? R.dataDe(t.concluidaEm) : t.excluida ? R.dataDe(t.em) : null); // concluída ou eliminada

  // O dia em que a tarefa devia ficar pronta: o primeiro prazo que passou, o prazo ou, sem ele, o dia marcado.
  const limiteDe = (t) => t.devendoDesde || R.diaValido(t, t.prazoData || t.data);

  // Os dias de atraso, um por um: cada dia depois do prazo até ficar pronta ou, sem prazo, cada vez que foi para outro dia.
  function atrasos(t, hoje) {
    const fim = saiu(t) || (t.guardada ? R.dataDe(t.guardada) : hoje);
    const limite = limiteDe(t);
    const dias = [];
    if (!t.devendoDesde && !t.prazoData) { // do que foi adiado antes da última mudança de dia só ficou a conta: vale nos dias até ela
      let dia = t.mudouEm ? R.somarDias(t.mudouEm, 1) : limite;
      for (let n = t.adiada || 0; n > 0;) { dia = R.somarDias(dia, -1); if (!R.pula(t, dia)) { dias.unshift(dia); n--; } }
    }
    for (let dia = limite; dia < fim;) { dia = R.somarDias(dia, 1); if (!R.pula(t, dia)) dias.push(dia); }
    return dias;
  }

  // O dia de cada prazo a mais. Os do APK até a versão 5 não têm data: valem no dia em que a tarefa foi anotada.
  function prazosDados(t) {
    const com = t.prazosEm || [];
    return [...Array(Math.max(0, R.prazosAMais(t) - com.length)).fill(nasceu(t)), ...com];
  }

  // Ficou pronta até o primeiro prazo ou, sem prazo, no dia marcado.
  function noPrazo(t) {
    if (t.devendoDesde || R.prazosAMais(t)) return false;
    if (!t.prazoData) return !R.situacao(t).adiada;
    const limite = R.diaValido(t, t.prazoData);
    const fim = R.dataDe(t.concluidaEm);
    return fim < limite || (fim === limite && (!t.prazoHora || R.horaDe(t.concluidaEm) <= t.prazoHora));
  }

  const dentro = (dia, de, ate) => !!dia && dia >= de && dia <= ate;

  // O resumo de uma lista de tarefas entre dois dias. "tarefas" são as que passaram por aqui e saíram ou já deviam ter saído.
  function resumir(lista, de, ate) {
    const foiAdiada = (x) => x.atrasos.concat(x.prazos).some((d) => dentro(d, de, ate));
    const estavam = lista.filter((x) => x.nasceu <= ate && (!x.saiu || x.saiu >= de));
    const concluidas = lista.filter((x) => x.t.concluidaEm && !x.t.excluida && dentro(x.saiu, de, ate));
    const comTempo = concluidas.filter((x) => x.t.criadaEm);
    return {
      concluidas: concluidas.length,
      noPrazo: concluidas.filter((x) => x.noPrazo).length,
      tarefas: estavam.filter((x) => (x.saiu && x.saiu <= ate) || x.limite < ate || foiAdiada(x)).length,
      adiadas: estavam.filter(foiAdiada).length,
      atraso: soma(lista, (x) => x.atrasos.filter((d) => dentro(d, de, ate)).length),
      prazosAMais: soma(lista, (x) => x.prazos.filter((d) => dentro(d, de, ate)).length),
      tempo: comTempo.length ? soma(comTempo, (x) => x.t.concluidaEm - x.t.criadaEm) / comTempo.length : null, // de anotada até pronta
      entraram: lista.filter((x) => dentro(x.nasceu, de, ate)).length,
      sairam: lista.filter((x) => dentro(x.saiu, de, ate)).length,
    };
  }

  // As concluídas ao longo do tempo: por dia até 2 semanas, por semana até meio ano, por mês daí em diante.
  function porTempo(lista, de, ate) {
    const tamanho = R.diferencaDias(ate, de) + 1;
    const passo = tamanho <= 14 ? 'dia' : tamanho <= 184 ? 'semana' : 'mes';
    const saida = [];
    for (let dia = de; dia <= ate;) {
      const ultimo = passo === 'dia' ? dia : passo === 'semana' ? R.somarDias(dia, (7 - R.diaDaSemana(dia)) % 7) : `${dia.slice(0, 7)}-${R.ultimoDiaDoMes(dia)}`;
      const fim = ultimo < ate ? ultimo : ate;
      const feitas = lista.filter((x) => x.t.concluidaEm && !x.t.excluida && dentro(x.saiu, dia, fim));
      const certas = feitas.filter((x) => x.noPrazo).length;
      saida.push({ passo, de: dia, ate: fim, noPrazo: certas, fora: feitas.length - certas });
      dia = R.somarDias(fim, 1);
    }
    return saida;
  }

  // Quantas vezes foi feito, de quantas era para fazer. A de hoje só conta depois de respondida: ainda dá tempo.
  function rotina(base, t, de, hoje) {
    let feitas = 0, previstas = 0;
    for (let dia = [de, t.data, nasceu(t)].sort().pop(); dia <= hoje; dia = R.somarDias(dia, 1)) {
      if (!R.ocorre(t, dia)) continue;
      const id = R.idFeita(t.id, dia);
      if (dia === hoje && !base.feitas.has(id)) continue;
      previstas++;
      if (base.feitas.has(id) && !base.puladas.has(id)) feitas++;
    }
    return { t, feitas, previstas };
  }

  // dias: 7, 30, 90 ou null (tudo). categoria: tudo, sirtec ou pessoal. pessoa: id, '' (sem responsável) ou null (todos).
  function calcular(base, { hoje, hora, dias, categoria, pessoa }) {
    const daCategoria = (t) => categoria === 'tudo' || t.categoria === categoria;
    const nomes = new Map(base.pessoas.map((p) => [p.id, p]));
    const donoDe = (t) => (nomes.has(t.responsavel) ? t.responsavel : '');
    const valem = base.tarefas.filter((t) => !(t.excluida && t.criadaEm && t.em - t.criadaEm < ENGANO));
    const inicio = valem.reduce((d, t) => (nasceu(t) < d ? nasceu(t) : d), hoje);
    const todas = valem.filter((t) => t.tipo === 'pontual' && daCategoria(t)).map((t) => ({
      t, dono: donoDe(t), nasceu: nasceu(t), saiu: saiu(t), limite: limiteDe(t), noPrazo: !!t.concluidaEm && noPrazo(t), atrasos: atrasos(t, hoje), prazos: prazosDados(t),
      desde: saiu(t) ? null : R.devendoDesde(t, hoje, hora, base.feitas),
    }));
    const de = dias ? R.somarDias(hoje, 1 - dias) : inicio;
    const abertas = (lista) => lista.filter((x) => !x.saiu && !x.t.guardada);

    const pessoas = ['', ...nomes.keys()].map((id) => {
      const dele = todas.filter((x) => x.dono === id);
      const p = nomes.get(id);
      return Object.assign({ id, nome: p ? p.nome : '', excluida: !!(p && p.excluida), pendentes: abertas(dele).length, atrasadas: abertas(dele).filter((x) => x.desde).length }, resumir(dele, de, hoje));
    }).filter((p) => p.tarefas || p.pendentes || (p.id && !p.excluida) || p.id === pessoa); // quem está escolhido continua na lista

    const lista = todas.filter((x) => pessoa == null || x.dono === pessoa);
    const antesDe = dias && R.somarDias(de, -dias);
    const estaRotina = base.tarefas.filter((t) => t.tipo === 'recorrente' && !t.excluida && daCategoria(t) && (pessoa == null || donoDe(t) === pessoa)).map((t) => rotina(base, t, de, hoje));
    const concluidas = lista.filter((x) => x.t.concluidaEm && !x.t.excluida && dentro(x.saiu, de, hoje));
    return {
      de, ate: hoje, inicio, pessoas, pessoa: pessoa != null,
      totais: Object.assign(resumir(lista, de, hoje), { pendentes: abertas(lista).length, atrasadas: abertas(lista).filter((x) => x.desde).length }),
      antes: antesDe && inicio <= antesDe ? resumir(lista, antesDe, R.somarDias(de, -1)) : null, // só compara com um período inteiro de uso
      tempo: porTempo(lista, de, hoje),
      importancia: ['alta', 'media', 'baixa'].map((qual) => {
        const destas = concluidas.filter((x) => x.t.importancia === qual);
        return { qual, concluidas: destas.length, noPrazo: destas.filter((x) => x.noPrazo).length };
      }),
      maisAdiadas: abertas(lista).filter((x) => x.atrasos.length || x.prazos.length)
        .sort((a, b) => b.atrasos.length - a.atrasos.length || b.prazos.length - a.prazos.length || (a.nasceu < b.nasceu ? -1 : 1)).slice(0, 5),
      rotina: estaRotina.filter((r) => r.previstas).sort((a, b) => a.feitas / a.previstas - b.feitas / b.previstas || b.previstas - a.previstas),
    };
  }

  // Quem mais adia primeiro: mais tarefas adiadas; no empate, a maior parte das suas e, depois, mais dias de atraso.
  const quemAdia = (r) => r.pessoas.filter((p) => p.adiadas)
    .sort((a, b) => b.adiadas - a.adiadas || b.adiadas / b.tarefas - a.adiadas / a.tarefas || b.atraso - a.atraso);

  // O que os números dizem, em até três frases. "Você" é o que está sem responsável.
  function emResumo(r) {
    const frases = [];
    const adiam = quemAdia(r);
    const mais = adiam.filter((p) => p.adiadas === adiam[0].adiadas && p.tarefas === adiam[0].tarefas); // empatou em tudo: vão juntas
    if (mais.length && mais.length < 4 && !r.pessoa && r.pessoas.length > 1) {
      const nomes = mais.map((p) => (p.id ? p.nome : 'Você'));
      const conta = `${mais[0].adiadas} de ${mais[0].tarefas} ${mais[0].tarefas === 1 ? 'tarefa' : 'tarefas'}`;
      frases.push(mais.length === 1 ? `${nomes[0]} é quem mais adia: ${conta}.` : `${nomes.slice(0, -1).join(', ')} e ${nomes[nomes.length - 1]} são quem mais adia: ${conta} cada.`);
    }
    const { entraram, sairam } = r.totais;
    if (entraram || sairam) {
      const saldo = entraram - sairam;
      frases.push(`${entraram === 1 ? 'Entrou 1 tarefa' : `Entraram ${entraram} tarefas`} e ${sairam === 1 ? 'saiu 1' : `saíram ${sairam}`}: ${saldo > 0 ? `a lista cresceu ${saldo}` : saldo < 0 ? `a lista diminuiu ${-saldo}` : 'a lista ficou do mesmo tamanho'}.`);
    }
    const parte = (x) => (x && x.concluidas ? Math.round((100 * x.noPrazo) / x.concluidas) : null);
    const [agora, era] = [parte(r.totais), parte(r.antes)];
    if (agora != null && era != null && Math.abs(agora - era) >= 5) frases.push(`As concluídas no prazo ${agora > era ? 'subiram' : 'caíram'} de ${era}% para ${agora}%.`);
    return frases.filter(Boolean);
  }

  return { atrasos, prazosDados, noPrazo, calcular, quemAdia, emResumo };
});
