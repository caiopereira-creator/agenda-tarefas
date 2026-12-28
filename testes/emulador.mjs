// Usa o APK de teste num Android emulado e fotografa o que aparece.
// Uso: node testes/emulador.mjs teste.apk pasta-de-saida [apk-de-verdade] [parte], onde parte é "tudo", "chamado" ou "toques"
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

const [, , APK, SAIDA, APK_REAL, PARTE = 'tudo'] = process.argv;
const PACOTE = 'io.github.caiopereira_creator.tarefas';
const BANCO = 'http://127.0.0.1:8787/rest/v1/rpc/';
fs.mkdirSync(SAIDA, { recursive: true });
const linhas = [];
const anota = (t) => { linhas.push(t); console.log(t); fs.writeFileSync(`${SAIDA}/resultado.txt`, linhas.join('\n') + '\n'); };
const adb = (...a) => {
  for (let i = 0; ; i++) {
    try { return execFileSync('adb', a, { maxBuffer: 1 << 28, timeout: 120000 }).toString(); } catch (e) {
      if (i === 4 || !/offline|no devices/.test(e.stderr)) throw e;
      anota(`     o emulador parou de responder (${a.slice(0, 3).join(' ')}); reconecto`); execFileSync('sh', ['-c', 'adb reconnect offline; sleep 10; timeout 90 adb wait-for-device; adb root; sleep 3; timeout 90 adb wait-for-device; true']); // às vezes a ligação cai, não o Android
    }
  }
};
const sh = (c) => adb('shell', c).trim();
const tenta = (f, padrao) => { try { return f(); } catch (e) { return padrao; } };
const dorme = (s) => new Promise((ok) => setTimeout(ok, s * 1000));
async function espera(f, segundos, oque) {
  for (const fim = Date.now() + segundos * 1000; Date.now() < fim; await dorme(0.5)) {
    const r = await Promise.resolve().then(f).catch(() => null);
    if (r) return r;
  }
  throw new Error(`não aconteceu em ${segundos}s: ${oque}`);
}
let numero = 0;
const foto = (nome) => tenta(() => fs.writeFileSync(`${SAIDA}/${String(++numero).padStart(2, '0')}-${nome}.png`, execFileSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 1 << 28 })));
let falhas = 0;
const registro = (nome, quantas) => fs.writeFileSync(`${SAIDA}/${nome}`, tenta(() => adb('logcat', '-d', '-v', 'time').split('\n').filter((l) => /tarefas|Tarefas|AndroidRuntime|FATAL|ANR in|GCM/.test(l)).slice(-quantas).join('\n'), ''));
async function passo(nome, f, parte) {
  if (PARTE !== 'tudo' && !['sempre', PARTE].some((x) => (parte || '').split(' ').includes(x))) return;
  try { const d = await f(); anota(`ok   ${nome}${d ? ` (${d})` : ''}`); } catch (e) { falhas++; anota(`ERRO ${nome}: ${e.message}`); foto(`erro-${nome.replace(/[^a-z0-9]+/gi, '-').slice(0, 40)}`); registro(`erro-${numero}.txt`, 300); }
}
const confere = (c, m) => { if (!c) throw new Error(m); };

// ---- relógio, bloqueio e estado do app ----
const relogio = async (quando) => { // "2026-12-24 08:44:55"
  const [, a, m, d, h, min, s] = quando.match(/(\d+)-(\d+)-(\d+) (\d+):(\d+):(\d+)/);
  sh(`date ${m}${d}${h}${min}${a}.${s}`);
  await dorme(1);
};
const estado = () => JSON.parse(sh(`cat /data/user_de/0/${PACOTE}/files/estado.json`));
const tarefa = (titulo) => { const r = estado().registros; const id = Object.keys(r).find((k) => r[k].dados.titulo === titulo); return id && { id, ...r[id].dados }; };
const naFrente = () => (sh('dumpsys activity activities').match(/(?:topResumedActivity|mResumedActivity|ResumedActivity)[:=].*?(\S+\/\S+)/) || [])[1] || '';
const acesa = () => /mWakefulness=Awake/.test(sh('dumpsys power'));
const trancado = () => (sh('dumpsys window policy').match(/\bshowing=(\w+)/) || [])[1];
const bloquear = async () => { sh('input keyevent KEYCODE_SLEEP'); await espera(() => !acesa(), 10, 'apagar a tela'); await dorme(2); };
const desbloquear = async () => { sh('input keyevent KEYCODE_WAKEUP'); await dorme(1); sh('wm dismiss-keyguard'); await dorme(1); sh('input text 1234'); sh('input keyevent KEYCODE_ENTER'); await dorme(2); };
const notificacoes = () => sh('dumpsys notification --noredact').split(/(?=NotificationRecord\()/).filter((b) => b.startsWith('NotificationRecord(') && b.includes(`pkg=${PACOTE}`))
  .map((b) => ({ canal: (b.match(/channel=(\S+)/) || [])[1], flags: (b.match(/flags=(\S+)/) || [])[1], titulo: (b.match(/android\.title=\w+ \((.*)\)/) || [])[1], texto: (b.match(/android\.text=\w+ \((.*)\)/) || [])[1] }))
  .filter((n, i, l) => n.titulo && l.findIndex((x) => x.titulo === n.titulo && x.canal === n.canal && x.texto === n.texto) === i);
const focos = () => [...new Set([...sh('dumpsys window').matchAll(/m(?:CurrentFocus|FocusedWindow)=.*/g)].map((m) => m[0]))];
const receberToque = (qual) => espera(() => focos().some((l) => l.includes(qual)), 10, '').catch(() => anota(`     ${qual} abriu, mas não vi o foco nela: ${focos().join(' | ')}`)); // quem decide é o toque que vem depois
const alarmeNaTela = async () => { await espera(() => naFrente().includes('AlarmeActivity') && acesa(), 15, 'a tela de alarme aparecer por cima do bloqueio'); await receberToque('AlarmeActivity'); };
const limparAvisos = () => sh(`service call notification 1 s16 ${PACOTE} i32 0`);
const proximoAlarme = () => { const m = sh('dumpsys alarm').match(new RegExp(`(?:RTC_WAKEUP|RTC|ELAPSED\\w*) #?\\d*:? ?Alarm\\{[^}]*${PACOTE}\\}[\\s\\S]{0,600}?origWhen=(\\d{4}-\\d\\d-\\d\\d \\d\\d:\\d\\d:\\d\\d)`)); return m && m[1]; };
async function tocar(texto, qual = 0) { // toca num botão nativo pelo texto
  const achados = await espera(() => {
    const l = [...xmlDaTela().matchAll(/<node [^>]*?text="([^"]*)"[^>]*?bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/g)].filter((m) => m[1].toLowerCase() === texto.toLowerCase());
    return l.length > qual ? l : null;
  }, 25, `achar o botão "${texto}"`);
  const [x1, y1, x2, y2] = achados[qual].slice(2).map(Number);
  sh(`input tap ${Math.round((x1 + x2) / 2)} ${Math.round((y1 + y2) / 2)}`);
  await dorme(1.5);
}
async function tocarNoAviso(titulo) { // a gaveta às vezes fecha sozinha: abre de novo
  for (let i = 0; i < 4; i++) { sh('cmd statusbar expand-notifications'); await dorme(2.5); if (new RegExp(`text="${titulo}"`).test(xmlDaTela())) break; }
  await tocar(titulo);
}
async function fecharAlarme() { // o que chega logo que a tela aparece não vale: toca de novo
  await dorme(1); for (let i = 0; i < 3 && naFrente().includes('AlarmeActivity'); i++) { await tocar('Fechar'); await dorme(1); }
}

// ---- telas do app (WebView de teste) ----
// São duas janelas do mesmo navegador interno: a do app e a de resposta, que abre por cima do bloqueio.
async function naPagina(js, resposta) {
  const pid = sh(`pidof ${PACOTE}`).split(' ')[0];
  adb('forward', 'tcp:9333', `localabstract:webview_devtools_remote_${pid}`);
  for (const p of (await (await fetch('http://127.0.0.1:9333/json')).json()).filter((x) => x.url.includes('index.html'))) {
    const ws = new WebSocket(p.webSocketDebuggerUrl);
    await new Promise((ok, erro) => { ws.onopen = ok; ws.onerror = () => erro(new Error('sem conexão com a tela')); });
    const roda = (expression) => new Promise((ok) => { ws.onmessage = (m) => ok(JSON.parse(m.data)); ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true, userGesture: true } })); });
    const eResposta = (await roda(`typeof Dados !== 'undefined' && !!Dados.resposta`)).result.result.value;
    const r = eResposta === resposta && await roda(js);
    ws.close();
    if (!r) continue;
    if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || 'erro na tela');
    return r.result.result.value;
  }
  throw new Error(resposta ? 'a tela de resposta não está aberta' : 'o app não está aberto');
}
const naTela = (js) => naPagina(js, false);
const naResposta = (js) => naPagina(js, true);
const respostaNaTela = async () => { await espera(() => naFrente().includes('RespostaActivity') && acesa(), 15, 'a tela de resposta aparecer por cima do bloqueio'); await receberToque('RespostaActivity'); await dorme(1); };
const textoDaResposta = () => naResposta(`[...document.querySelectorAll('dialog[open]')].pop()?.textContent || ''`);
const esperaNaResposta = (texto) => espera(async () => (await textoDaResposta()).includes(texto), 20, `a tela de resposta mostrar "${texto}"`);
let origem; // onde a página começa na tela
async function tocarNaResposta(texto) { // toque de verdade, no meio do botão
  origem ||= (await espera(() => xmlDaTela().match(/class="android\.webkit\.WebView"[^>]*?bounds="\[(\d+),(\d+)\]/), 30, 'achar a página na tela')).slice(1).map(Number);
  const b = await espera(() => naResposta(`(()=>{const d=[...document.querySelectorAll('dialog[open]')].pop(); const b=d&&[...d.querySelectorAll('button')].find((x)=>x.offsetParent&&x.textContent.trim()===${JSON.stringify(texto)}); if(!b)return null; const r=b.getBoundingClientRect(); return {x:(r.left+r.width/2)*devicePixelRatio,y:(r.top+r.height/2)*devicePixelRatio};})()`), 20, `o botão "${texto}" na tela de resposta`);
  sh(`input tap ${Math.round(origem[0] + b.x)} ${Math.round(origem[1] + b.y)}`); await dorme(1);
}
const AJUDA = `const $=(s)=>document.querySelector(s); const poe=(s,v)=>{$(s).value=v; $(s).dispatchEvent(new Event('input',{bubbles:true}));};`;
const nova = (t) => naTela(`(()=>{${AJUDA} $('#nova').click(); $('#ficha [name=tipo][value=${t.tipo || 'tarefa'}]').click(); poe('#f-titulo', ${JSON.stringify(t.titulo)}); poe('#f-importancia','${t.imp}'); poe('#f-categoria','${t.cat || 'sirtec'}');
  poe('#f-frequencia','${t.freq || 'nao'}'); poe('#f-hora','${t.hora || ''}'); poe('#f-fim','${t.fim || ''}'); poe('#f-link','${t.link || ''}'); poe('#f-prazo-data','${t.pd || ''}'); poe('#f-prazo-hora','${t.ph || ''}');
  ${t.quem ? `const quem=[...$('#f-responsavel').options].find((o)=>o.text==='${t.quem}'); poe('#f-responsavel', quem ? quem.value : 'novo'); poe('#f-pessoa','${t.quem}');` : ''} $('#ficha-salvar').click(); return $('#ficha').open ? $('#ficha-erro').textContent : $('#recado').textContent;})()`);
const tela = (nome) => naTela(`document.querySelector('.abas [data-tela=${nome}]').click()`);
const xmlDaTela = () => {
  tenta(() => sh('uiautomator dump /data/local/tmp/tela.xml')); const x = tenta(() => sh('cat /data/local/tmp/tela.xml'), '');
  const travou = x.match(/text="([^"]*isn(?:'|&apos;|’)t responding)"/); const fechar = travou && x.match(/text="(?:Close app|Wait)"[^>]*?bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/);
  if (fechar) { // o emulador às vezes trava um programa dele, e a janela cobre o app
    if (travou[1].includes('Minhas Tarefas')) falhas++;
    anota(`     ${travou[1]}`); const [a, b, c, d] = fechar.slice(1).map(Number); sh(`input tap ${(a + c) >> 1} ${(b + d) >> 1}`);
  }
  return x;
};
const despertador = () => sh('dumpsys audio').split('\n').some((l) => /USAGE_ALARM/.test(l) && /state:started/.test(l));
const toca = async (oque) => {
  if (await espera(despertador, 10, 'tocar').catch(() => false)) return;
  fs.writeFileSync(`${SAIDA}/som-audio.txt`, sh('dumpsys audio')); fs.writeFileSync(`${SAIDA}/som-servicos.txt`, sh(`dumpsys activity services ${PACOTE}`)); fs.writeFileSync(`${SAIDA}/som-registro.txt`, adb('logcat', '-d', '-v', 'time').split('\n').slice(-6000).join('\n'));
  throw new Error(`o som de despertador não está tocando: ${oque}`);
};
const toques = () => adb('logcat', '-d', '-v', 'raw', '-s', 'Tarefas:I').split('\n').filter((l) => l.startsWith('Tocando ')).map((l) => l.trim()); // "Tocando reuniao: endereço do som"
const tocouPorUltimo = (qual, som = '') => { const l = toques().pop() || 'nada'; confere(l.startsWith(`Tocando ${qual}: `) && l.includes(som), `o último som foi "${l}"`); return l.split(': ')[1]; };
const paraDeTocar = (segundos, oque) => espera(() => !despertador(), segundos, `o som parar ${oque}`);
const volume = (v) => { // o de alarme; sem número, só lê
  if (v != null) tenta(() => sh(`cmd media_session volume --stream 4 --set ${v}`)) ?? tenta(() => sh(`media volume --stream 4 --set ${v}`));
  return Number((sh('dumpsys audio').match(/- STREAM_ALARM:[\s\S]*?(?:streamVolume|speaker\)):\s*(\d+)/) || [])[1]);
};
const abrirApp = async () => { sh(`am start -W -n ${PACOTE}/.PrincipalActivity`); await espera(() => naTela('document.readyState==="complete"'), 40, 'o app abrir'); };
const banco = async (f, corpo) => (await fetch(BANCO + f, { method: 'POST', body: JSON.stringify(corpo) })).json();

// ================= roteiro =================
anota(`Android ${sh('getprop ro.build.version.release')} (API ${sh('getprop ro.build.version.sdk')}), WebView ${(tenta(() => sh('dumpsys webviewupdate'), '').match(/Current WebView package.*?, ([\d.]+)/) || [])[1]}`);
const API = Number(sh('getprop ro.build.version.sdk'));
await espera(() => { adb('root'); return true; }, 60, 'adb root'); await dorme(2); adb('wait-for-device');
sh('settings put global auto_time 0'); sh('settings put global auto_time_zone 0'); sh('setprop persist.sys.timezone America/Bahia'); tenta(() => sh('cmd alarm set-timezone America/Bahia')); sh('settings put system time_12_24 24'); sh('settings put system screen_off_timeout 600000');
sh('settings put global hide_error_dialogs 1'); // o emulador às vezes trava o próprio launcher e a janela dele cobre o app
tenta(() => sh('cmd statusbar collapse')); await relogio('2026-12-24 08:30:00');

const sobrepor = (como) => ['', '--uid '].forEach((x) => tenta(() => sh(`appops set ${x}${PACOTE} SYSTEM_ALERT_WINDOW ${como}`)));
await passo('instala', async () => { adb('install', '-r', '-g', APK); await espera(() => sh('ping -c 1 -W 2 10.0.2.2'), 60, 'o emulador ter rede'); }, 'sempre');
await passo('cria o acesso e entra', async () => {
  await abrirApp();
  await espera(() => naTela(`document.querySelector('#entrada-enviar').textContent==='Criar acesso'`), 20, 'botão Criar acesso'); await dorme(1); foto('entrada');
  await naTela(`(()=>{${AJUDA} poe('#entrada-usuario','caio'); poe('#entrada-senha','senha-teste'); $('#entrada-enviar').click();})()`);
  await espera(() => naTela(`!document.querySelector('#app').hidden`), 15, 'entrar');
}, 'sempre');
await passo('anota as tarefas e marca o alarme', async () => {
  await nova({ titulo: 'Passar o resumo do dia', imp: 'alta', freq: 'diaria', hora: '08:00' });
  await nova({ titulo: 'Reunião de resultados', tipo: 'reuniao', imp: 'alta', hora: '10:00', fim: '11:00', link: 'https://meet.google.com/abc-defg-hij' });
  await nova({ titulo: 'Enviar fotos da frota', imp: 'media', hora: '09:00', quem: 'Marcos' });
  await nova({ titulo: 'Conferir EPI da equipe nova', imp: 'media' });
  await nova({ titulo: 'Comprar água', imp: 'baixa', cat: 'pessoal', hora: '09:30' });
  await nova({ titulo: 'Fechar o ponto', imp: 'media', pd: '2026-12-28' });
  await nova({ titulo: 'Conferir a escala', imp: 'alta', hora: '09:10' });
  const recado = await nova({ titulo: 'Ligar para o supervisor de Itaberaba', imp: 'alta', hora: '09:00', pd: '2026-12-24', ph: '16:00', quem: 'João Batista' });
  await dorme(1); foto('hoje'); await tela('semana'); await dorme(1); foto('semana'); await tela('responsaveis'); await dorme(1); foto('responsaveis'); await tela('dia');
  confere(recado === 'Tarefa salva. Toca hoje às 08:45', recado); const r = await nova({ titulo: 'Só para ver a parada', imp: 'media' }); confere(r === 'Tarefa salva. Aparece hoje na parada das 13h', r); await naTela(`Dados.gravar([{ id: '${tarefa('Só para ver a parada').id}', dados: { k: 'tarefa', excluida: true } }])`);
  const p = proximoAlarme(); confere(!p || p.endsWith('08:45:00'), `próximo alarme às ${p}`); return `próximo alarme ${p}`;
}, 'toques');
await passo('o campo de anotar fica acima do teclado, a frase vira tarefa na hora e dá para desfazer', async () => {
  sh('settings put secure show_ime_with_hard_keyboard 1'); const web = (await espera(() => xmlDaTela().match(/class="android\.webkit\.WebView"[^>]*?bounds="\[(\d+),(\d+)\]/), 30, 'achar a tela do app')).slice(1).map(Number);
  const campo = () => naTela(`(()=>{const r=document.querySelector('#anotar-texto').getBoundingClientRect(); return {x:(r.left+r.width/2)*devicePixelRatio, y:(r.top+r.height/2)*devicePixelRatio, fim:r.bottom, alto:innerHeight, foco:document.activeElement.id};})()`);
  const antes = await campo(); sh(`input tap ${Math.round(web[0] + antes.x)} ${Math.round(web[1] + antes.y)}`); const depois = await espera(async () => { const c = await campo(); return c.alto < antes.alto - 100 && c; }, 20, 'o teclado abrir'); await dorme(1); foto('teclado');
  confere(depois.foco === 'anotar-texto' && depois.fim <= depois.alto, JSON.stringify(depois)); sh("input text 'Marcos%sver%sa%sescala%samanha%s9h%simportante'"); sh('input keyevent KEYCODE_ENTER'); await espera(() => tarefa('Ver a escala'), 15, 'salvar pela frase'); await dorme(1.5); foto('frase-anotada');
  const t = tarefa('Ver a escala'); confere(t.data === '2026-12-25' && t.hora === '09:00' && t.importancia === 'alta' && t.responsavel === Object.keys(estado().registros).find((k) => estado().registros[k].dados.nome === 'Marcos'), JSON.stringify(t));
  const nota = await naTela(`document.querySelector('#anotada').textContent`); confere(/Marcos.*Seg 28\/12 às 09:00.*Importante.*25\/12 é feriado \(Natal\)/.test(nota), nota); await naTela(`[...document.querySelectorAll('#anotada button')].find((b)=>b.textContent==='Desfazer').click()`); await dorme(1);
  confere(tarefa('Ver a escala').excluida && await naTela(`document.querySelector('#anotar-texto').value`) === 'Marcos ver a escala amanha 9h importante', 'não desfez'); await naTela(`document.querySelector('#anotar-texto').value=''; document.activeElement.blur()`);
});
await passo('atalho Anotar: abre o app direto no campo, com o teclado', async () => {
  confere(/anotar/.test(sh(`dumpsys shortcut ${PACOTE}`)), 'o Android não conhece o atalho'); sh('input keyevent KEYCODE_HOME'); await dorme(1); sh(`am start -W -a ${PACOTE}.ANOTAR -n ${PACOTE}/.PrincipalActivity`); const aberto = () => /mInputShown=true/.test(sh('dumpsys input_method'));
  await espera(aberto, 15, 'o teclado abrir com o app já aberto'); confere(await naTela(`document.activeElement.id`) === 'anotar-texto', 'o foco não está no campo'); await dorme(1); foto('atalho-anotar'); sh('input keyevent KEYCODE_HOME'); await dorme(1); sh(`am force-stop ${PACOTE}`); await dorme(1); sh(`am start -W -a ${PACOTE}.ANOTAR -n ${PACOTE}/.PrincipalActivity`); await espera(aberto, 20, 'o teclado abrir com o app fechado'); await naTela(`document.activeElement.blur()`); sh('input keyevent KEYCODE_BACK'); await dorme(1);
});
await passo('criar o atalho na tela inicial', async () => {
  await abrirApp(); await espera(() => naTela(`document.querySelector('#corpo').textContent.includes('Atalho Anotar na tela inicial')`), 10, 'oferecer o atalho'); foto('oferta-do-atalho'); await naTela(`[...document.querySelectorAll('.liberar button')].find((b)=>b.textContent==='Criar atalho').click()`); await dorme(3); foto('android-pergunta-do-atalho');
  const botao = [...xmlDaTela().matchAll(/<node [^>]*?text="([^"]*)"[^>]*?bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/g)].filter((m) => /^add\b/i.test(m[1])).pop(); confere(botao, `sem botão: ${xmlDaTela().match(/text="[^"]+"/g)}`); const [x1, y1, x2, y2] = botao.slice(2).map(Number); sh(`input tap ${(x1 + x2) >> 1} ${(y1 + y2) >> 1}`); await dorme(3);
  sh('input keyevent KEYCODE_HOME'); await dorme(2); foto('atalho-na-tela-inicial'); await abrirApp(); await espera(() => naTela(`!document.querySelector('#corpo').textContent.includes('Atalho Anotar na tela inicial')`), 15, 'parar de oferecer'); return botao[1];
});
await passo('envia ao banco', async () => { await espera(() => !Object.values(estado().registros).some((r) => r.sujo), 20, 'enviar tudo'); });

// ---- mudanças feitas no computador, com o app fechado no celular ----
let computador;
const doComputador = async (id, em, dados, esperar = true) => {
  computador ||= (await banco('tarefas_entrar', { p_usuario: 'caio', p_senha: 'senha-teste' })).token;
  const atual = estado().registros[id]; const base = { k: 'tarefa', tipo: 'pontual', importancia: 'alta', categoria: 'sirtec', data: '2026-12-24', hora: null, adiada: 0, criadaEm: em };
  await banco('tarefas_sincronizar', { p_token: computador, p_cursor: 1e12, p_mudancas: [{ id, em, dados: { ...base, ...(atual ? atual.dados : {}), ...dados } }] });
  let comecou; let avisados;
  for (let i = 0; i < 3; i++) { // às vezes o Google cancela o endereço de um emulador recém-ligado: espera o app pedir outro
    comecou = Date.now(); ({ avisados } = await (await fetch(BANCO.replace('rest/v1/rpc', 'functions/v1') + 'tarefas-avisar', { method: 'POST', body: JSON.stringify({ token: computador, urgente: true }) })).json());
    if (avisados.length && avisados[0].status === 201) break;
    const antes = estado().aviso; await espera(async () => { tenta(() => sh(`cmd jobscheduler run -f ${PACOTE} 1`)); await dorme(6); return estado().avisoEntregue && estado().aviso !== antes; }, 120, 'pedir outro endereço').catch(() => null);
  }
  confere(avisados.length === 1 && avisados[0].status === 201, `o Google respondeu ${JSON.stringify(avisados)}`);
  if (!esperar) return ''; await espera(() => (estado().registros[id] || {}).em === em, 40, 'chegar no celular'); return `${((Date.now() - comecou) / 1000).toFixed(1)} s`;
};
const as = (hora) => Date.parse(`2026-12-24T${hora}-03:00`);
await passo('o Google dá ao celular o endereço para ser chamado', async () => { // com o emulador recém-ligado, ele demora a aceitar
  for (let i = 1; !estado().avisoEntregue; i++) { confere(i < 30, `o Google não deu o endereço: ${estado().avisoErro}`); await dorme(10); if (i % 2 === 0) tenta(() => sh(`cmd jobscheduler run -f ${PACOTE} 1`)); }
  const direto = adb('logcat', '-d', '-v', 'raw', '-s', 'Tarefas:I').includes('recebido na conversa'); return `${estado().aviso.slice(0, 44)}..., ${direto ? 'na conversa com o Google Play' : 'pelo aviso'}`;
}, 'chamado');
await passo('anotada no computador 3 minutos antes, com o app fechado: chega em segundos e toca na hora', async () => {
  sh('input keyevent KEYCODE_HOME'); await relogio('2026-12-24 08:32:00'); const demorou = await doComputador('pc-1', as('08:32:02'), { titulo: 'Teste do computador', hora: '08:35' }); confere(!notificacoes().some((x) => x.titulo.includes('Teste do computador')), 'tocou antes da hora');
  await relogio('2026-12-24 08:34:56'); await espera(() => notificacoes().some((x) => x.titulo.includes('Teste do computador') && x.texto === 'Às 08:35, é agora'), 15, 'avisar na hora'); await toca('na hora'); await dorme(1); foto('na-hora'); return `chegou em ${demorou}`;
}, 'chamado');
await passo('concluir no computador cala e tira do celular', async () => { await doComputador('pc-1', as('08:35:05'), { concluidaEm: as('08:35:05') }); await paraDeTocar(5, 'ao concluir no computador'); confere(!notificacoes().some((x) => x.titulo.includes('Teste do computador')), 'a notificação ficou'); }, 'chamado');
await passo('chegou depois do horário: toca assim que chega', async () => {
  await relogio('2026-12-24 08:38:30'); await doComputador('pc-2', as('08:36:00'), { titulo: 'Chegou atrasada', hora: '08:37' }); await espera(() => notificacoes().some((x) => x.titulo.includes('Chegou atrasada') && x.texto === 'Às 08:37, já passou do horário'), 10, 'avisar'); await toca('atrasada'); await dorme(1); foto('chegou-atrasada');
  const antes = estado().avisados['pc-2']; await doComputador('pc-2', as('08:38:50'), { titulo: 'Chegou atrasada, com outro nome' }); await dorme(3); confere(estado().avisados['pc-2'] === antes, 'tocou de novo só porque mudou o nome'); await doComputador('pc-2', as('08:39:00'), { concluidaEm: as('08:39:00') });
}, 'chamado');
await passo('com o celular parado, economizando energia, também chega', async () => {
  sh('dumpsys battery unplug'); sh('input keyevent KEYCODE_SLEEP'); await dorme(3); const como = sh('dumpsys deviceidle force-idle'); await dorme(2); const demorou = await doComputador('pc-3', as('08:41:00'), { titulo: 'Com o celular parado', hora: '20:00' }); sh('dumpsys deviceidle unforce'); sh('dumpsys battery reset'); sh('input keyevent KEYCODE_WAKEUP'); await dorme(1); sh('wm dismiss-keyguard');
  await doComputador('pc-3', as('08:41:30'), { concluidaEm: as('08:41:30') }); return `${como}; chegou em ${demorou}`;
}, 'chamado');
await passo('o computador chama e a internet falha bem na hora: o celular tenta de novo sozinho', async () => {
  const em = as('08:41:40'); const chegou = () => (estado().registros['pc-5'] || {}).em === em; sh('iptables -I OUTPUT -p tcp --dport 8787 -j REJECT');
  try { await doComputador('pc-5', em, { titulo: 'Com a internet falhando', hora: '20:00' }, false); await espera(() => adb('logcat', '-d', '-v', 'raw', '-s', 'Tarefas').includes('Sem internet para sincronizar'), 40, 'o chamado chegar'); confere(!chegou(), 'chegou mesmo sem internet'); } finally { sh('iptables -D OUTPUT -p tcp --dport 8787 -j REJECT'); }
  const comecou = Date.now(); await espera(chegou, 150, 'tentar de novo'); return `chegou ${Math.round((Date.now() - comecou) / 1000)} s depois de a internet voltar`;
}, 'chamado');
await passo('endereço que deixou de valer é trocado sozinho', async () => {
  const antes = estado().aviso; await banco('matar_endereco', { p_token: 't1' }); await espera(async () => { tenta(() => sh(`cmd jobscheduler run -f ${PACOTE} 1`)); await dorme(6); const e = estado(); return e.avisoEntregue && e.aviso !== antes; }, 150, 'trocar o endereço');
  return `chegou em ${await doComputador('pc-4', as('08:42:00'), { titulo: 'Pelo endereço novo', concluidaEm: as('08:42:00') })}`;
}, 'chamado');

if (PARTE === 'tudo') { // o que sobrou daqui não pode entrar nas paradas
  const doTeste = ['pc-1', 'pc-2', 'pc-3', 'pc-4', 'pc-5']; for (const id of doTeste) await banco('tarefas_sincronizar', { p_token: 't1', p_cursor: 1e12, p_mudancas: [{ id, em: as('08:43:00'), dados: { k: 'tarefa', excluida: true } }] });
  await espera(async () => { tenta(() => sh(`cmd jobscheduler run -f ${PACOTE} 1`)); await dorme(3); const r = estado().registros; return doTeste.every((id) => r[id] && r[id].dados.excluida); }, 60, 'tirar as do computador').catch((e) => anota(`     ${e.message}`)); limparAvisos();
}
sh('locksettings set-pin 1234'); await dorme(1);
await passo('15 minutos antes, bloqueado e com o volume de alarme no mínimo: abre a tela e toca só a importante', async () => {
  volume(1); const antes = volume(); tenta(() => sh('cmd audio set-ringer-mode SILENT'));
  await bloquear(); await relogio('2026-12-24 08:44:56'); await alarmeNaTela(); await toca('bloqueado'); await dorme(1); foto('bloqueado-15-minutos'); const som = tocouPorUltimo('importante'); const n = notificacoes(); anota(`     notificações: ${JSON.stringify(n)}`);
  confere(n.some((x) => x.titulo.includes('Itaberaba') && x.texto === 'Às 09:00, faltam 15 minutos. Responsável: João Batista'), 'faltou o aviso'); confere(!n.some((x) => x.titulo.includes('fotos da frota')), 'a de importância média tocou sozinha');
  const xml = xmlDaTela(); confere(xml.includes('Itaberaba') && xml.includes('Responsável: João Batista') && xml.includes('text="Cobrar agora"') && !xml.includes('text="Concluir"'), 'a tela não mostrou a tarefa com o responsável e o Cobrar agora');
  const durante = volume(); confere(!(antes <= 1) || durante > 2, `volume ${antes}, tocando em ${durante}`); return `${som}; volume de alarme ${antes}, tocando em ${durante}`;
});
await passo('depois de 1 minuto o som para, o volume volta e a tarefa fica no bloqueio', async () => {
  await dorme(20); confere(despertador(), 'parou antes de 1 minuto'); await paraDeTocar(50, 'depois de 1 minuto'); await dorme(2);
  confere(!Object.keys(estado().tocando).length, 'continuou marcada como tocando'); confere(!/isForeground=true/.test(sh(`dumpsys activity services ${PACOTE}`)), 'o serviço de som continuou ligado');
  await espera(() => !naFrente().includes('AlarmeActivity'), 20, 'a tela de alarme fechar'); sh('input keyevent KEYCODE_WAKEUP'); await dorme(2); foto('bloqueio-com-a-tarefa'); confere(notificacoes().filter((x) => x.canal === 'quieto_1').length === 1, JSON.stringify(notificacoes())); const v = volume(); confere(!(v > 1), `volume ficou em ${v}`); volume(5);
});
await passo('dois avisos no bloqueio: Adiar 10 min em um e Concluir no outro, sem abrir o app', async () => {
  await bloquear(); await relogio('2026-12-24 08:54:56'); await alarmeNaTela(); await toca('5 minutos antes'); const xml = await espera(() => { const x = xmlDaTela(); return x.includes('Itaberaba') && x.includes('Conferir a escala') && x; }, 20, 'as duas na tela'); foto('bloqueado-duas');
  const alta = tarefa('Ligar para o supervisor de Itaberaba'); await tocar('Adiar 10 min', xml.indexOf('Itaberaba') < xml.indexOf('Conferir a escala') ? 0 : 1); const s = estado().sonecas[alta.id]; confere(s, 'não guardou o adiamento'); confere(!notificacoes().some((x) => x.titulo.includes('Itaberaba')), 'a notificação continuou');
  await tocar('Concluir'); confere(tarefa('Conferir a escala').concluidaEm, 'não concluiu'); await espera(() => !naFrente().includes('AlarmeActivity'), 10, 'fechar a tela de alarme'); confere(!despertador(), 'o som continuou depois de resolver as duas');
  await espera(async () => (await banco('tarefas_sincronizar', { p_token: 't1', p_cursor: 0, p_mudancas: [] })).registros.some((r) => r.dados.titulo === 'Conferir a escala' && r.dados.concluidaEm), 40, 'chegar no banco'); return `a adiada volta em ${Math.round((s.quando - s.criada) / 60000)} min`;
});
await passo('Cobrar agora no alarme, por cima do bloqueio: fechar deixa pendente, Novo prazo muda o dia', async () => {
  await bloquear(); await relogio('2026-12-24 09:04:50'); await espera(() => notificacoes().some((x) => x.titulo.includes('Itaberaba')), 40, 'avisar de novo'); await alarmeNaTela(); await toca('adiada'); foto('voltou-do-adiamento');
  await tocar('Cobrar agora'); await respostaNaTela(); await esperaNaResposta('Novo prazo'); await paraDeTocar(3, 'ao cobrar'); await dorme(1); foto('cobrar-no-bloqueio'); confere(trancado() !== 'false', 'o celular foi desbloqueado');
  await naResposta(`document.querySelector('#cobrar [data-fecha]').click()`); await espera(() => naFrente().includes('AlarmeActivity'), 10, 'voltar para o alarme'); confere(!tarefa('Ligar para o supervisor de Itaberaba').cobrada, 'mudou sem resposta'); await dorme(1); foto('fechou-sem-responder');
  await tocar('Cobrar agora'); await respostaNaTela(); await tocarNaResposta('Novo prazo'); await dorme(1); foto('novo-prazo-no-bloqueio'); await naResposta(`(()=>{const c=document.querySelector('#c-data'); c.value='2026-12-24'; c.dispatchEvent(new Event('input',{bubbles:true})); document.querySelector('#c-hora').value='16:00';})()`); await tocarNaResposta('Salvar prazo');
  const t = await espera(() => { const x = tarefa('Ligar para o supervisor de Itaberaba'); return x.cobrada && x; }, 10, 'guardar o novo prazo'); confere(t.data === '2026-12-24' && t.hora === '16:00' && t.prazosAMais === 1, JSON.stringify(t)); await espera(() => !naFrente().includes(PACOTE), 15, 'fechar as telas'); confere(!notificacoes().some((x) => x.titulo.includes('Itaberaba')), 'a notificação antiga ficou');
});
const nosAjustes = async (qual, botao) => { await abrirApp(); await tela('dia'); await naTela(`document.querySelector('#ajustes').open || document.querySelector('.topo [aria-label=Ajustes]').click()`); await dorme(1); await naTela(`[...document.querySelectorAll('#ajustes section')].find((s)=>s.textContent.startsWith('Toque da ${qual}')).querySelectorAll('button')[${['Trocar', 'Testar', 'Padrão'].indexOf(botao)}].click()`); };
const testar = (qual = 'tarefa importante') => nosAjustes(qual, 'Testar');
await passo('teste do alarme com o app aberto: abre a tela por cima e toca; Concluir encerra', async () => {
  await desbloquear(); await abrirApp(); await naTela(`document.querySelector('.topo [aria-label=Ajustes]').click()`); await dorme(1); foto('ajustes'); await naTela(`document.querySelector('#ajustes').close()`); await testar(); await dorme(1); foto('teste-pedido');
  await alarmeNaTela(); await toca('teste'); tocouPorUltimo('importante'); await dorme(1); foto('teste-com-app-aberto'); confere(xmlDaTela().includes('Teste do alarme'), 'não é o teste'); await tocar('Concluir'); await espera(() => naFrente().includes('PrincipalActivity'), 10, 'voltar para o app'); await paraDeTocar(3, 'ao concluir o teste'); confere(!notificacoes().some((x) => x.titulo.includes('Teste')), 'a notificação do teste ficou');
});
await passo('em uso, com "Sobrepor a outros apps": abre a tela cheia por cima de outro app', async () => {
  sobrepor('deny'); await desbloquear(); await abrirApp(); await espera(() => naTela(`(document.querySelector('.liberar')||{textContent:''}).textContent.includes('Sobrepor a outros apps')`), 10, 'o app pedir a permissão'); foto('falta-liberar'); sobrepor('allow'); await dorme(1);
  await testar(); sh('am start -a android.settings.SETTINGS'); await dorme(2); confere(!naFrente().includes(PACOTE), naFrente()); await alarmeNaTela(); await toca('em uso'); await dorme(1); foto('em-uso-tela-cheia'); sh('input keyevent KEYCODE_VOLUME_DOWN'); await paraDeTocar(3, 'no botão de volume'); confere(naFrente().includes('AlarmeActivity'), 'o volume fechou a tela');
  await fecharAlarme(); await espera(() => naFrente() && !naFrente().includes(PACOTE), 10, 'voltar para o outro app'); foto('de-volta-ao-outro-app');
  await testar(); sh('input keyevent KEYCODE_HOME'); await alarmeNaTela(); await toca('em uso de novo'); sh('input keyevent KEYCODE_HOME'); await paraDeTocar(4, 'ao sair pelo botão início'); sh('cmd statusbar expand-notifications'); await dorme(2); foto('gaveta-depois-do-teste'); sh('cmd statusbar collapse'); await abrirApp(); confere(!(await naTela(`(document.querySelector('.liberar')||{textContent:''}).textContent.includes('Sobrepor')`)), 'continuou pedindo a permissão');
});
const textosDaTela = () => [...xmlDaTela().matchAll(/<node [^>]*?text="([^"]+)"[^>]*?bounds="\[(\d+),(\d+)\]/g)].map((m) => ({ texto: m[1], y: Number(m[3]) }));
await passo('trocar o toque da reunião pela lista de sons do celular', async () => {
  sobrepor('allow'); await nosAjustes('reunião', 'Trocar'); await espera(() => !naFrente().includes(PACOTE), 15, 'abrir a lista de sons'); await dorme(3); foto('lista-de-sons');
  await tocar('Pixel Sounds'); await dorme(2); foto('sons-da-lista'); const sons = textosDaTela().filter((x) => x.y > 700 && !/^\d|sounds?$/i.test(x.texto)); confere(sons.length > 2, `a lista tinha ${JSON.stringify(textosDaTela())}`);
  await tocar(sons[1].texto); await dorme(1); foto('som-marcado'); await tocar('Save'); await espera(() => estado().toques && estado().toques.reuniao, 15, 'guardar o som'); await espera(() => naFrente().includes('PrincipalActivity'), 10, 'voltar'); await dorme(1); foto('toque-trocado');
  const { nome } = estado().toques.reuniao; confere(await naTela(`document.querySelector('#ajustes').textContent.includes(${JSON.stringify(nome)})`), `os Ajustes não mostraram ${nome}`); await testar('reunião'); await alarmeNaTela(); await toca('o som escolhido'); tocouPorUltimo('reuniao', '/toque-reuniao'); await dorme(1); foto('teste-de-reuniao'); await espera(() => xmlDaTela().includes('text="Reunião"'), 15, 'o teste vir como reunião'); await tocar('Fechar'); await paraDeTocar(3, 'ao fechar o teste');
  await nosAjustes('reunião', 'Trocar'); await espera(() => !naFrente().includes(PACOTE), 15, 'abrir a lista de sons de novo'); await dorme(3); foto('lista-com-o-escolhido'); for (let i = 0; i < 3 && !naFrente().includes(PACOTE); i++) { sh('input keyevent KEYCODE_BACK'); await dorme(1.5); } confere(estado().toques.reuniao.nome === nome, 'voltar sem escolher mudou o som');
  await nosAjustes('reunião', 'Padrão'); confere(!estado().toques.reuniao, 'não voltou ao padrão'); await testar('reunião'); await alarmeNaTela(); await toca('o som do app'); tocouPorUltimo('reuniao', '/raw/reuniao'); await tocar('Fechar'); await abrirApp(); await naTela(`document.querySelector('#ajustes').close()`); return `escolhi ${nome}`;
}, 'toques');
await passo('dois avisos juntos: um Fechar só para tudo e cala os dois', async () => {
  await relogio('2026-12-25 09:04:35'); await abrirApp(); for (const [titulo, imp, hora] of [['Junto um', 'alta', '09:20'], ['Junto dois', 'alta', '09:20']]) await nova({ titulo, imp, hora, cat: 'pessoal' }); sh('input keyevent KEYCODE_HOME'); await espera(() => naFrente().includes('AlarmeActivity') && acesa(), 40, 'a tela de alarme abrir'); await toca('os dois juntos'); await dorme(1); foto('dois-juntos');
  const xml = await espera(() => { const x = xmlDaTela(); return x.includes('Junto um') && x.includes('Junto dois') && x; }, 20, 'os dois na tela'); confere((xml.match(/text="Fechar"/g) || []).length === 1, 'mais de um Fechar'); await tocar('Fechar'); await paraDeTocar(3, 'ao fechar'); await espera(() => !naFrente().includes('AlarmeActivity'), 10, 'fechar a tela'); confere(!Object.keys(estado().tocando).length, 'continuou marcado como tocando');
  await abrirApp(); for (const titulo of ['Junto um', 'Junto dois']) await naTela(`Dados.gravar([{ id: Dados.listas().tarefas.find((t) => t.titulo === '${titulo}').id, dados: { k: 'tarefa', excluida: true } }])`); await relogio('2026-12-24 09:30:00');
}, 'toques');
await passo('reunião no bloqueio: Entrar pede o desbloqueio, abre o link e cala o aviso seguinte', async () => {
  await bloquear(); await relogio('2026-12-24 09:44:56'); await alarmeNaTela(); await dorme(1.5); foto('bloqueado-reuniao'); await toca('reunião'); tocouPorUltimo('reuniao', '/raw/reuniao'); confere(notificacoes().some((x) => x.titulo.includes('Reunião de resultados') && x.texto === 'Reunião às 10:00, faltam 15 minutos'), JSON.stringify(notificacoes()));
  await tocar('Entrar'); await dorme(1); foto('entrar-pede-desbloqueio'); sh('input text 1234'); sh('input keyevent KEYCODE_ENTER'); await espera(() => naFrente() && !naFrente().includes(PACOTE), 20, 'abrir o link em outro app'); await dorme(3); foto('link-aberto'); const onde = naFrente();
  confere(Object.keys(estado().registros).some((id) => id.endsWith('|2026-12-24') && estado().registros[id].dados.tarefa === tarefa('Reunião de resultados').id), 'não marcou que entrou'); confere(!notificacoes().some((x) => x.titulo.includes('Reunião de resultados')), 'a notificação continuou');
  sh('input keyevent KEYCODE_HOME'); await relogio('2026-12-24 09:54:56'); await dorme(12); confere(!notificacoes().some((x) => x.titulo.includes('Reunião de resultados')), 'avisou de novo'); return `abriu ${onde}`;
});
await passo('reunião com o celular em uso: Entrar direto da notificação', async () => {
  await abrirApp(); const r = await nova({ titulo: 'Alinhamento com o RH', tipo: 'reuniao', imp: 'media', hora: '10:30', fim: '11:00', link: 'https://meet.google.com/xyz-abcd-efg' }); confere(r === 'Reunião salva. Toca hoje às 10:15', r); sobrepor('deny'); sh('input keyevent KEYCODE_HOME'); limparAvisos(); await dorme(1); // tira a notificação antiga, para a gaveta mostrar só esta
  await relogio('2026-12-24 10:14:56'); await espera(() => notificacoes().some((x) => x.titulo.includes('Alinhamento')), 15, 'avisar'); await dorme(1.5); foto('reuniao-em-uso'); sh('cmd statusbar expand-notifications'); await dorme(2); foto('reuniao-na-gaveta'); await tocar('Entrar');
  await espera(() => Object.values(estado().registros).some((x) => x.dados.k === 'feita' && x.dados.tarefa === tarefa('Alinhamento com o RH').id), 10, 'marcar que entrou'); await dorme(2); const onde = naFrente(); confere(!onde.includes(PACOTE), onde); sh('input keyevent KEYCODE_HOME'); return `abriu ${onde}`;
});
const naParada = async () => ({ conta: await naResposta(`document.querySelector('#parada-conta').textContent`), oque: await naResposta(`document.querySelector('#parada .oque').textContent`), botoes: await naResposta(`[...document.querySelectorAll('#parada-botoes button')].map((b)=>b.textContent).join(', ')`) });
const daVez = async (oque) => { const v = await espera(async () => { const x = await naParada(); return x.oque === oque && x; }, 20, `a parada mostrar "${oque}"`); return v; };
await passo('parada das 13h por cima do bloqueio: som curto uma vez e as cinco tarefas, uma por vez', async () => {
  await bloquear(); const antes = toques().length; await relogio('2026-12-24 12:59:56'); await respostaNaTela(); const v = await daVez('Passar o resumo do dia'); await espera(() => toques().length === antes + 1, 10, 'tocar'); const som = tocouPorUltimo('rapido'); await paraDeTocar(12, 'o som curto acabar'); await dorme(1); foto('parada-no-bloqueio');
  confere(v.conta === '1 de 5' && v.botoes === 'Fiz, Não vou fazer, Ainda não', JSON.stringify(v)); const n = notificacoes().find((x) => x.titulo === 'Parada das 13h'); confere(n && n.texto === '5 tarefas: Passar o resumo do dia, Enviar fotos da frota, Comprar água, Conferir EPI da equipe nova e Fechar o ponto', JSON.stringify(notificacoes()));
  confere(toques().length === antes + 1, `tocou ${toques().length - antes} vezes`); return `${v.conta}; ${som}`;
});
await passo('responde na própria tela: Fiz, Novo prazo, Não vou fazer com Desfazer, Ainda não e Mudar o dia', async () => {
  await tocarNaResposta('Fiz'); const fotos = await daVez('Enviar fotos da frota'); confere(Object.keys(estado().registros).some((id) => id === `${tarefa('Passar o resumo do dia').id}|2026-12-24`), 'não marcou a de todo dia'); confere(fotos.conta === '2 de 5' && fotos.botoes === 'Cobrar agora, Mudar o dia, Não vou fazer, Ainda não', JSON.stringify(fotos)); await dorme(0.5); foto('parada-com-responsavel');
  await tocarNaResposta('Cobrar agora'); await dorme(1); foto('parada-cobrar'); await tocarNaResposta('Novo prazo'); await tocarNaResposta('Salvar prazo'); await daVez('Comprar água'); const t = tarefa('Enviar fotos da frota'); confere(t.data === '2026-12-28' && t.prazoData === '2026-12-28' && t.prazosAMais === 0, JSON.stringify(t));
  await tocarNaResposta('Não vou fazer'); await daVez('Conferir EPI da equipe nova'); confere(tarefa('Comprar água').excluida, 'não eliminou'); await dorme(0.5); foto('parada-desfazer'); await tocarNaResposta('Desfazer'); await daVez('Comprar água'); confere(!tarefa('Comprar água').excluida, 'não desfez'); await tocarNaResposta('Ainda não');
  await daVez('Conferir EPI da equipe nova'); await tocarNaResposta('Mudar o dia'); await dorme(1); foto('parada-mudar-o-dia'); await tocarNaResposta('Mudar para seg 28/12'); await daVez('Fechar o ponto'); confere(tarefa('Conferir EPI da equipe nova').data === '2026-12-28', JSON.stringify(tarefa('Conferir EPI da equipe nova')));
  const n = await espera(() => notificacoes().find((x) => x.titulo === 'Parada das 13h' && x.texto === '1 tarefa: Fechar o ponto'), 10, 'a notificação ficar só com a que falta'); return n.texto;
});
await passo('responder no computador tira a parada do celular', async () => {
  await doComputador(tarefa('Fechar o ponto').id, as('13:02:00'), { concluidaEm: as('13:02:00') }); await espera(() => !naFrente().includes('RespostaActivity'), 15, 'a tela fechar'); confere(!notificacoes().some((x) => x.titulo.startsWith('Parada')), JSON.stringify(notificacoes())); confere(trancado() !== 'false', 'o celular foi desbloqueado');
});
await passo('cobrada volta no horário do novo prazo, também na hora', async () => {
  await bloquear(); await relogio('2026-12-24 15:44:56'); await alarmeNaTela(); await dorme(1.5); foto('cobrar-de-novo'); confere(notificacoes().some((x) => x.texto === 'Cobrar de novo às 16:00, faltam 15 minutos. Responsável: João Batista'), JSON.stringify(notificacoes())); await fecharAlarme();
  await bloquear(); await relogio('2026-12-24 15:59:56'); await alarmeNaTela(); await toca('na hora da cobrança'); foto('cobrar-na-hora'); confere(notificacoes().some((x) => x.texto === 'Cobrar de novo às 16:00, é agora. Responsável: João Batista'), JSON.stringify(notificacoes())); confere(xmlDaTela().includes('É agora'), 'a tela não disse que é agora'); await fecharAlarme(); await paraDeTocar(3, 'ao fechar');
});
await passo('parada das 17h: volta a de "Ainda não" e entra a importante que tocou sem resposta', async () => {
  await bloquear(); await relogio('2026-12-24 16:59:56'); await respostaNaTela(); const v = await daVez('Comprar água'); confere(v.conta === '1 de 2', JSON.stringify(v)); confere(notificacoes().some((x) => x.texto === '2 tarefas: Comprar água e Ligar para o supervisor de Itaberaba'), JSON.stringify(notificacoes())); await dorme(0.5); foto('parada-das-17h');
});
await passo('arrastar o aviso da parada deixa tudo para a próxima, também no computador', async () => {
  await desbloquear(); sh('input keyevent KEYCODE_HOME'); await dorme(1); sh('cmd statusbar expand-notifications'); await dorme(2); foto('parada-na-gaveta'); const no = await espera(() => xmlDaTela().match(/text="Parada das 17h"[^>]*?bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]/), 20, 'achar o aviso na gaveta'); const [x1, y1, , y2] = no.slice(1).map(Number); const y = (y1 + y2) >> 1;
  const p = await espera(async () => { const r = estado().registros.parada; if (r && r.dados.hora === '17:00') return r.dados; sh(`input swipe ${x1 + 20} ${y} 1070 ${y} ${[120, 250, 400][numero % 3]}`); numero++; await dorme(2); }, 30, 'guardar que fechou'); confere(p.vistas.length === 2, JSON.stringify(p)); sh('cmd statusbar collapse'); confere(!notificacoes().some((x) => x.titulo.startsWith('Parada')), 'o aviso continuou');
  await espera(async () => (await banco('tarefas_sincronizar', { p_token: 't1', p_cursor: 0, p_mudancas: [] })).registros.some((r) => r.id === 'parada' && r.dados.hora === '17:00'), 40, 'chegar no banco'); await espera(() => !naFrente().includes('RespostaActivity'), 10, 'a tela de resposta fechar');
});
await passo('com o celular em uso, a parada abre por cima; tocar no aviso com ela fechada abre só a resposta', async () => {
  sobrepor('allow'); await abrirApp(); await relogio('2026-12-25 07:59:30'); await nova({ titulo: 'Regar as plantas', imp: 'baixa', cat: 'pessoal' }); await dorme(2); limparAvisos(); // o Android 16 junta os avisos do app num só, e o toque nele abre o app
  sh('am start -a android.settings.SETTINGS'); await dorme(1); await relogio('2026-12-25 07:59:56'); await respostaNaTela(); await daVez('Comprar água'); await dorme(1); foto('parada-em-uso'); sh('input keyevent KEYCODE_HOME'); await dorme(1);
  await tocarNoAviso('Parada das 8h'); await dorme(3); await respostaNaTela(); await daVez('Comprar água'); for (let i = 0; i < 2; i++) { await tocarNaResposta('Ainda não'); } await espera(() => !naFrente().includes('RespostaActivity'), 10, 'fechar depois da última'); confere(!notificacoes().some((x) => x.titulo.startsWith('Parada')), 'o aviso continuou');
});
await passo('feriado: no Natal não vem resumo nem alarme do que é da Sirtec', async () => {
  await abrirApp(); for (const x of ['Comprar água', 'Regar as plantas']) if (tarefa(x)) await naTela(`(()=>{const { id, ...dados } = ${JSON.stringify(tarefa(x))}; Dados.gravar([{ id, dados: { ...dados, concluidaEm: Date.now() } }]);})()`); // só sobra o que é da Sirtec
  await relogio('2026-12-25 06:50:00'); await naTela(`Android.definirResumo('07:00')`); limparAvisos(); // o do dia já tinha vindo, com a tarefa pessoal
  await bloquear(); await relogio('2026-12-25 06:59:56'); await dorme(12); confere(!notificacoes().some((x) => x.canal === 'resumo_1'), JSON.stringify(notificacoes())); await relogio('2026-12-25 07:44:56'); await dorme(12); confere(!naFrente().includes('AlarmeActivity') && !notificacoes().some((x) => x.titulo.includes('Passar o resumo')), 'a tarefa de todo dia tocou no feriado');
  await desbloquear(); await abrirApp(); await tela('dia'); await dorme(2); foto('feriado'); const x = await naTela(`document.querySelector('.folha-do-dia').textContent`); confere(x.startsWith('Feriado: Natal') && !x.includes('Com horário') && !x.includes('Sem horário'), x);
});
await passo('sábado: não vem resumo nem alarme do que é da Sirtec', async () => {
  await bloquear(); const antes = toques().length; await relogio('2026-12-26 06:59:56'); await dorme(12); confere(!notificacoes().some((x) => x.canal === 'resumo_1'), JSON.stringify(notificacoes())); for (const h of ['07:44:56', '07:59:56', '12:59:56', '15:44:56']) { await relogio(`2026-12-26 ${h}`); await dorme(10); } confere(toques().length === antes, `tocou no sábado: ${toques().slice(antes)}`);
}, 'toques');
await passo('dia seguinte ao feriado: resumo da manhã e tarefa adiada', async () => {
  sh('input keyevent KEYCODE_HOME'); await bloquear(); await relogio('2026-12-28 06:59:56'); const r = await espera(() => notificacoes().find((x) => x.canal === 'resumo_1'), 30, 'resumo da manhã'); await desbloquear(); sh('cmd statusbar expand-notifications'); await dorme(2); foto('resumo-da-manha'); sh('cmd statusbar collapse');
  await abrirApp(); await tela('dia'); await dorme(2); foto('dia-seguinte'); confere((await naTela(`document.querySelector('#corpo').textContent`)).includes('adiada 1 vez'), 'não contou o adiamento'); return r.titulo;
});
await passo('responsáveis: mostra quem está devendo', async () => {
  await tela('responsaveis'); await dorme(1); await naTela(`[...document.querySelectorAll('.pessoa .cabeca')].find((b)=>b.textContent.includes('João Batista')).click()`); await dorme(1); foto('devendo'); const x = await naTela(`document.querySelector('.pessoas').textContent`); confere(/^DevendoJoão Batista1 tarefa, 1 prazo a mais1 devendo.*Devendo desde qui 24\/12.*Marcos1 tarefa1 devendo/.test(x), x); // o novo prazo não zera o atraso await tela('dia');
});
await passo('tarefa anotada no computador ganha alarme depois da sincronização', async () => {
  const em = Date.parse('2026-12-28T07:05:00-03:00'); await relogio('2026-12-28 07:06:00');
  await banco('tarefas_sincronizar', { p_token: 't1', p_cursor: 0, p_mudancas: [{ id: 'web-1', em, dados: { k: 'tarefa', tipo: 'pontual', titulo: 'Veio do computador', importancia: 'alta', categoria: 'sirtec', data: '2026-12-28', hora: '08:00', adiada: 0, criadaEm: em } }] });
  sh('input keyevent KEYCODE_HOME'); await dorme(1); anota(`     ${tenta(() => sh(`cmd jobscheduler run -f ${PACOTE} 1`), 'sem jobscheduler')}`); await espera(() => tarefa('Veio do computador'), 30, 'chegar no celular com o app fechado');
});
await passo('celular reiniciou e ninguém desbloqueou: o alarme toca mesmo assim', async () => {
  await relogio('2026-12-28 07:40:00'); adb('reboot'); await dorme(15); adb('wait-for-device'); await espera(() => sh('getprop sys.boot_completed') === '1', 240, 'ligar'); await dorme(12); await espera(() => { adb('root'); return true; }, 60, 'adb root'); await dorme(3); adb('wait-for-device'); await espera(() => sh('id').includes('uid=0'), 30, 'adb como root'); sh('settings put global auto_time 0'); sh('settings put global auto_time_zone 0'); tenta(() => sh('cmd alarm set-timezone America/Bahia'));
  const aberto = tenta(() => sh('dumpsys user'), '').match(/RUNNING_\w+/); await relogio('2026-12-28 07:44:50'); await espera(() => notificacoes().some((x) => x.titulo.includes('Veio do computador')), 40, 'avisar'); await alarmeNaTela(); await toca('antes do primeiro desbloqueio'); await dorme(1); foto('depois-de-reiniciar'); return `usuário ${aberto && aberto[0]}`;
});
await passo('às 8 da manhã, antes do primeiro desbloqueio: o alarme na tela, com um Fechar só, e a parada no aviso', async () => {
  await relogio('2026-12-28 07:59:56'); await espera(() => notificacoes().some((x) => x.titulo.includes('Veio do computador') && x.texto === 'Às 08:00, é agora'), 15, 'avisar'); await alarmeNaTela(); await espera(() => notificacoes().some((x) => x.titulo === 'Parada das 8h'), 15, 'a parada vir no aviso'); await toca('8 da manhã'); tocouPorUltimo('importante'); await dorme(1); foto('oito-da-manha'); const n = notificacoes();
  confere(n.some((x) => x.titulo === 'Parada das 8h' && x.texto.includes('Conferir EPI') && x.texto.includes('Enviar fotos da frota')) && n.some((x) => x.titulo.includes('Passar o resumo') && x.texto === 'Às 08:00, é agora'), JSON.stringify(n)); const xml = await espera(() => { const x = xmlDaTela(); return ['Veio do computador', 'Passar o resumo'].every((y) => x.includes(y)) && x; }, 20, 'as duas na tela'); confere((xml.match(/text="Fechar"/g) || []).length === 1, 'mais de um Fechar');
  await fecharAlarme(); await paraDeTocar(3, 'ao fechar tudo'); await espera(() => !naFrente().includes('AlarmeActivity'), 10, 'fechar a tela');
});
await passo('dias sem usar: um aviso só, às 8h, chamando para escolher; as atrasadas não tocam e a do dia toca', async () => {
  await desbloquear(); await abrirApp(); await relogio('2026-12-28 09:00:00'); await nova({ titulo: 'Último uso', imp: 'baixa' }); sh('input keyevent KEYCODE_HOME'); limparAvisos(); await bloquear(); await relogio('2027-01-04 07:44:56'); await alarmeNaTela(); await relogio('2027-01-04 07:59:56'); await espera(() => notificacoes().some((x) => x.titulo === 'Escolha o que fica para hoje'), 20, `o aviso para escolher: ${JSON.stringify(notificacoes())}`); await alarmeNaTela(); await dorme(2); foto('volta-no-bloqueio'); const n = notificacoes();
  confere(n.some((x) => x.titulo === 'Escolha o que fica para hoje' && /^\d tarefas ficaram dos dias anteriores\./.test(x.texto)), JSON.stringify(n)); confere(!n.some((x) => x.titulo.startsWith('Parada') || /Veio do computador|Itaberaba/.test(x.titulo)), JSON.stringify(n)); confere(n.some((x) => x.titulo.includes('Passar o resumo')), 'a importante do dia não tocou'); await fecharAlarme(); return n.find((x) => x.titulo.startsWith('Escolha')).texto;
});
await passo('tocar no aviso abre a escolha: até 3 para hoje e o resto guardado', async () => {
  await desbloquear(); sh('input keyevent KEYCODE_HOME'); await dorme(1); await tocarNoAviso('Escolha o que fica para hoje'); await espera(() => naTela(`document.querySelector('#volta').open`), 20, 'abrir a escolha'); await dorme(1); foto('volta-escolher'); const quantas = await naTela(`document.querySelectorAll('#volta-lista li').length`);
  await naTela(`for (const x of ['Itaberaba', 'fotos da frota']) [...document.querySelectorAll('#volta-lista li')].find((l)=>l.textContent.includes(x)).querySelector('input').click()`); await dorme(0.5); await naTela(`document.querySelector('#volta-salvar').click()`); await dorme(1); foto('volta-escolhida'); const l = Object.values(estado().registros).map((r) => r.dados);
  confere(tarefa('Enviar fotos da frota').data === '2027-01-04' && !tarefa('Enviar fotos da frota').guardada, JSON.stringify(tarefa('Enviar fotos da frota'))); confere(l.filter((d) => d.guardada).length === quantas - 2, `${l.filter((d) => d.guardada).length} guardadas de ${quantas}`); confere(estado().registros.uso.dados.dia === '2027-01-04' && !estado().registros.uso.dados.volta, JSON.stringify(estado().registros.uso));
  sh('input keyevent KEYCODE_HOME'); await bloquear(); await relogio('2027-01-04 12:59:56'); await respostaNaTela(); const v = await daVez('Passar o resumo do dia'); confere(v.conta === '1 de 2', JSON.stringify(v)); return `${quantas} para escolher`;
});
if (APK_REAL) {
  await passo('APK de verdade conversa com o banco de verdade', async () => {
    await bloquear(); await desbloquear(); await dorme(2); tenta(() => sh('locksettings clear --old 1234')); await bloquear(); await desbloquear(); adb('uninstall', PACOTE); adb('install', APK_REAL); sh(`date ${new Date().toLocaleString('sv-SE', { timeZone: 'America/Bahia' }).replace(/(\d+)-(\d+)-(\d+) (\d+):(\d+):(\d+)/, '$2$3$4$5$1.$6')}`);
    // Uma senha errada de propósito: só o banco de verdade sabe responder que ela não confere.
    sh(`am start -W -n ${PACOTE}/.PrincipalActivity`); await dorme(12); foto('apk-de-verdade'); const campos = await espera(() => { const l = [...xmlDaTela().matchAll(/class="android\.widget\.EditText"[^>]*?bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/g)].map((m) => m.slice(1).map(Number)); return l.length >= 2 && l; }, 30, 'os campos de entrada');
    const [x1, y1, x2, y2] = campos[0]; sh(`input tap ${(x1 + x2) >> 1} ${(y1 + y2) >> 1}`); await dorme(1.5); sh('input text teste-emulador'); sh('input keyevent KEYCODE_TAB'); await dorme(0.5); sh('input text senha-errada'); await dorme(1); sh('input keyevent KEYCODE_ENTER'); await dorme(8); foto('resposta-do-banco');
    await espera(() => /não conferem/.test(xmlDaTela()), 30, 'o banco responder que a senha não confere');
  });
}
registro('registro.txt', 400);
anota(`API ${API}: ${falhas ? `${falhas} falha(s)` : 'tudo certo'}`);
process.exit(falhas ? 1 : 0);
