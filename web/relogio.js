/* Bate de 5 em 5 segundos fora da página: com a aba escondida, o navegador atrasa em até 1 minuto os relógios dela. */
setInterval(() => postMessage(0), 5000);
