#!/usr/bin/env bash
# Monta o APK com o SDK do Android, sem Gradle: o app é Java puro e não usa nenhuma biblioteca.
# Uso: android/montar.sh saida.apk numero-da-versao [endereco]
# Com um endereço, sai a versão de teste: conversa com aquele banco e deixa inspecionar as telas por cabo.
# Para assinar, defina CHAVE (arquivo .p12) e SENHA_CHAVE. Sem elas, sai um APK sem assinatura.
set -euo pipefail
saida=$(realpath -m "$1")
versao=$2
teste=${3:-}
cd "$(dirname "$0")"

ferramentas=$(ls -d "$ANDROID_HOME"/build-tools/36.* | sort -V | tail -1)
plataforma=$ANDROID_HOME/platforms/android-36/android.jar
t=$(mktemp -d)
trap 'rm -rf "$t"' EXIT
mkdir -p "$t/assets/web" "$t/java" "$t/classes" "$t/dex" "$t/res/raw"

# As telas são as mesmas do webapp; o modo sem internet, o relógio e o manifesto só servem no navegador.
cp -r ../web/index.html ../web/estilo.css ../web/*.js ../web/icones "$t/assets/web/"
rm "$t/assets/web/sw.js" "$t/assets/web/relogio.js"
cp -r res/. "$t/res/"
cp ../web/sons/*.ogg "$t/res/raw/" # os mesmos toques do webapp
cp AndroidManifest.xml "$t/AndroidManifest.xml"
if [[ -n "$teste" ]]; then
  aviso=$(sed -n 's/.*"publica": "\([^"]*\)".*/\1/p' ../testes/chave-de-teste.json)
  echo "const CONFIG = { url: '$teste', chave: 'teste', aviso: '$aviso' };" > "$t/assets/web/config.js"
  sed -i 's/usesCleartextTraffic="false"/usesCleartextTraffic="true"/' "$t/AndroidManifest.xml"
fi

"$ferramentas/aapt2" compile --dir "$t/res" -o "$t/res.zip"
"$ferramentas/aapt2" link -o "$t/base.apk" -I "$plataforma" --manifest "$t/AndroidManifest.xml" --java "$t/java" -A "$t/assets" \
  --min-sdk-version 26 --target-sdk-version 36 ${teste:+--debug-mode} --version-code "$versao" --version-name "1.$versao" "$t/res.zip"
javac -encoding UTF-8 -Xlint:-options -source 8 -target 8 -bootclasspath "$plataforma" -d "$t/classes" $(find java "$t/java" -name '*.java')
"$ferramentas/d8" --release --min-api 26 --lib "$plataforma" --output "$t/dex" $(find "$t/classes" -name '*.class')
(cd "$t/dex" && zip -q "$t/base.apk" classes.dex)
"$ferramentas/zipalign" -f 4 "$t/base.apk" "$t/alinhado.apk"

if [[ -n "${CHAVE:-}" ]]; then
  "$ferramentas/apksigner" sign --ks "$CHAVE" --ks-type PKCS12 --ks-pass env:SENHA_CHAVE --ks-key-alias tarefas --out "$saida" "$t/alinhado.apk"
  rm -f "$saida.idsig"
  "$ferramentas/apksigner" verify --min-sdk-version 26 "$saida"
else
  cp "$t/alinhado.apk" "$saida"
fi
echo "Pronto: $saida (versão 1.$versao)"
