#!/usr/bin/env bash
# Confere se o webapp e o APK avisam nos mesmos instantes e mostram o mesmo em cada parada. Uso: comparar.sh caminho/do/json.jar
set -e
cd "$(dirname "$0")"
json=${1:-/usr/share/java/com.android.json.jar}
saida=$(mktemp -d)
J=../android/java/io/github/caiopereira_creator/tarefas
javac -encoding UTF-8 -nowarn -d "$saida" -cp "$json" $J/Tarefa.java $J/Aviso.java $J/Parada.java $J/Feriados.java $J/Planejador.java comparar/Comparar.java 2>&1 | grep -v "Picked up" || true
for tz in America/Bahia America/New_York; do TZ=$tz node comparar/comparar.js "$saida" "$json"; done
