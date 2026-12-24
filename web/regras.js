/*
 * Regras da agenda: virada do dia, repetição, prazo e avisos.
 * O APK repete as regras de aviso em Planejador.java, porque o alarme toca com o app fechado.
 * testes/regras.test.js compara os dois; se mudar aqui, mude lá.
 *
 * Datas são textos "2026-12-24" e horas são textos "09:00", sempre no horário do aparelho.
 */
(function (raiz, criar) {
  if (typeof module === 'object' && module.exports) module.exports = criar();
  else raiz.Regras = criar();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const MINUTO = 60000;
  const DIA = 86400000;
  const ANTECEDENCIAS = [15, 5];
  const PESO = { alta: 0, media: 1, baixa: 2 };

  const dois = (n) => String(n).padStart(2, '0');

  // ---- datas ----
  function numero(data) {
    const [a, m, d] = data.split('-').map(Number);
    return Date.UTC(a, m - 1, d) / DIA;
  }
  const texto = (n) => new Date(n * DIA).toISOString().slice(0, 10);
  const somarDias = (data, n) => texto(numero(data) + n);
  const diferencaDias = (a, b) => numero(a) - numero(b);
  const diaDaSemana = (data) => (((numero(data) + 4) % 7) + 7) % 7; // 0 = domingo
  function ultimoDiaDoMes(data) {
    const [a, m] = data.split('-').map(Number);
    return new Date(Date.UTC(a, m, 0)).getUTCDate();
  }
  function dataDe(ms) {
    const d = new Date(ms);
    return `${d.getFullYear()}-${dois(d.getMonth() + 1)}-${dois(d.getDate())}`;
  }
  function horaDe(ms) {
    const d = new Date(ms);
    return `${dois(d.getHours())}:${dois(d.getMinutes())}`;
  }
  function instante(data, hora) {
    const [a, m, d] = data.split('-').map(Number);
    const [h, min] = hora.split(':').map(Number);
    return new Date(a, m - 1, d, h, min).getTime();
  }

  // ---- tarefa pontual ----
  // A virada do dia é calculada, não gravada: quem não foi concluída aparece sempre no dia de hoje.
  function situacao(t, hoje) {
    if (t.concluidaEm) {
      const feitaEm = dataDe(t.concluidaEm);
      return { data: feitaEm, adiada: (t.adiada || 0) + Math.max(0, diferencaDias(feitaEm, t.data)), concluida: true };
    }
    const passou = Math.max(0, diferencaDias(hoje, t.data));
    return { data: passou ? hoje : t.data, adiada: (t.adiada || 0) + passou, concluida: false };
  }

  // Cobrei: a tarefa sai de onde está e volta no dia e horário do prazo, para cobrar de novo.
  function cobrar(t, hoje, prazoData, prazoHora) {
    return Object.assign({}, t, {
      adiada: situacao(t, hoje).adiada,
      data: prazoData,
      hora: prazoHora || null,
      prazoData,
      prazoHora: prazoHora || null,
      cobrada: true,
    });
  }

  // ---- tarefa recorrente ----
  const idFeita = (idTarefa, dia) => `${idTarefa}|${dia}`;

  function ocorre(t, dia) {
    if (t.tipo !== 'recorrente' || dia < t.data) return false;
    if (t.frequencia === 'diaria') return true;
    if (t.frequencia === 'semanal') return (t.diasSemana || []).includes(diaDaSemana(dia));
    if (t.frequencia === 'mensal') return Number(dia.slice(8)) === Math.min(t.diaMes, ultimoDiaDoMes(dia));
    return false;
  }

  function ultimasOcorrencias(t, feitas, hoje, quantas) {
    const saida = [];
    for (let dia = hoje, voltas = 0; saida.length < quantas && dia >= t.data && voltas < 400; voltas++) {
      if (ocorre(t, dia)) saida.push({ dia, feita: feitas.has(idFeita(t.id, dia)) });
      dia = somarDias(dia, -1);
    }
    return saida.reverse();
  }

  // ---- listas ----
  function comparar(a, b) {
    if (a.hora !== b.hora) {
      if (!a.hora) return 1;
      if (!b.hora) return -1;
      return a.hora < b.hora ? -1 : 1;
    }
    return PESO[a.t.importancia] - PESO[b.t.importancia] || (a.t.criadaEm || 0) - (b.t.criadaEm || 0);
  }

  function tarefasDoDia(estado, dia, hoje) {
    const itens = [];
    for (const t of estado.tarefas) {
      if (t.tipo === 'pontual') {
        const s = situacao(t, hoje);
        if (s.data !== dia) continue;
        const soPrazo = !t.hora && t.prazoData === dia && !!t.prazoHora;
        itens.push({ t, dia, hora: t.hora || (soPrazo ? t.prazoHora : null), soPrazo, feita: s.concluida, adiada: s.adiada });
      } else if (ocorre(t, dia)) {
        itens.push({ t, dia, hora: t.hora || null, soPrazo: false, feita: estado.feitas.has(idFeita(t.id, dia)), adiada: 0 });
      }
    }
    return itens.sort(comparar);
  }

  // ---- avisos: 15 e 5 minutos antes ----
  // Devolve os avisos com instante depois de "de" e até "ate".
  function avisosDaTarefa(t, feitas, de, ate) {
    const saida = [];
    const incluir = (dia, hora, tipo) => {
      const evento = instante(dia, hora);
      for (const minutos of ANTECEDENCIAS) {
        const quando = evento - minutos * MINUTO;
        // Aviso de antes da última mudança na tarefa não vale: ela foi criada ou alterada depois dele.
        if (quando > de && quando <= ate && quando > (t.em || 0)) {
          saida.push({ id: t.id, dia, hora, tipo, minutos, instante: quando, evento });
        }
      }
    };
    const inicio = dataDe(de);
    const primeiro = inicio > t.data ? inicio : t.data;
    const ultimo = dataDe(ate + ANTECEDENCIAS[0] * MINUTO);
    if (t.tipo === 'pontual') {
      if (t.concluidaEm) return saida;
      if (t.hora) {
        for (let dia = primeiro; dia <= ultimo; dia = somarDias(dia, 1)) incluir(dia, t.hora, t.cobrada ? 'cobrar' : 'tarefa');
      }
      const mesmoHorario = t.hora === t.prazoHora && t.prazoData >= t.data;
      if (t.prazoData && t.prazoHora && !mesmoHorario) incluir(t.prazoData, t.prazoHora, 'prazo');
    } else if (t.hora) {
      for (let dia = primeiro; dia <= ultimo; dia = somarDias(dia, 1)) {
        if (ocorre(t, dia) && !feitas.has(idFeita(t.id, dia))) incluir(dia, t.hora, 'tarefa');
      }
    }
    return saida;
  }

  function avisosEntre(estado, de, ate) {
    const todos = [];
    for (const t of estado.tarefas) todos.push(...avisosDaTarefa(t, estado.feitas, de, ate));
    return todos.sort((a, b) => a.instante - b.instante || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  }

  function proximoAviso(estado, depois) {
    return avisosEntre(estado, depois, depois + 45 * DIA)[0] || null;
  }

  function textoAviso(aviso, agora) {
    const falta = Math.round((aviso.evento - agora) / MINUTO);
    const quando = falta > 1 ? `faltam ${falta} minutos` : falta === 1 ? 'falta 1 minuto' : falta === 0 ? 'é agora' : 'já passou do horário';
    const inicio = aviso.tipo === 'cobrar' ? 'Cobrar de novo às' : aviso.tipo === 'prazo' ? 'Prazo às' : 'Às';
    return `${inicio} ${aviso.hora}, ${quando}`;
  }

  return {
    MINUTO, PESO, somarDias, diferencaDias, diaDaSemana, ultimoDiaDoMes, dataDe, horaDe, instante,
    situacao, cobrar, idFeita, ocorre, ultimasOcorrencias, tarefasDoDia, avisosEntre, proximoAviso, textoAviso,
  };
});
