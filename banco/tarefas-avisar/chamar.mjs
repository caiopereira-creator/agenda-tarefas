// Chama o celular pelo serviço de avisos do Google, o mesmo dos sites (Web Push assinado com VAPID).
// Usado pela função do Supabase e pelo teste no Android emulado.
const CURVA = { name: 'ECDSA', namedCurve: 'P-256' };
const bytes = (texto) => new TextEncoder().encode(texto);
const base64 = (dados) => btoa(String.fromCharCode(...new Uint8Array(dados))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export async function novaChave() {
  const par = await crypto.subtle.generateKey(CURVA, true, ['sign', 'verify']);
  return { publica: base64(await crypto.subtle.exportKey('raw', par.publicKey)), privada: await crypto.subtle.exportKey('jwk', par.privateKey) };
}

/** Manda um aviso vazio. Devolve a resposta do Google: 201 deu certo; 404 e 410 dizem que o endereço não existe mais. */
export async function chamar(endereco, chave, urgente) {
  const pedido = [{ typ: 'JWT', alg: 'ES256' }, { aud: new URL(endereco).origin, exp: Math.floor(Date.now() / 1000) + 43200, sub: 'https://caiopereira-creator.github.io/agenda-tarefas/' }]
    .map((parte) => base64(bytes(JSON.stringify(parte)))).join('.');
  const privada = await crypto.subtle.importKey('jwk', chave.privada, CURVA, false, ['sign']);
  const assinatura = base64(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, privada, bytes(pedido)));
  const resposta = await fetch(endereco, {
    method: 'POST',
    headers: {
      Authorization: `vapid t=${pedido}.${assinatura}, k=${chave.publica}`,
      TTL: '900', // depois de 15 minutos o celular já procurou sozinho
      Topic: 'tarefas', // vários avisos com o celular desligado viram um só
      Urgency: urgente ? 'high' : 'normal',
    },
  });
  return { status: resposta.status, texto: await resposta.text() };
}
