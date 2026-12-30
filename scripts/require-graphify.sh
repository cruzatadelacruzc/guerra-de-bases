#!/bin/sh
# Requisito de desarrollo compartido por los hooks de Husky. No es parte del juego.
# Uso: sh scripts/require-graphify.sh [--pre-commit]
# --pre-commit comprueba además la configuración local y los hooks versionados.

required=0.9.31
install="uv tool install \"graphifyy==$required\" --force"

fail() {
  echo "Graphify: $1" >&2
  echo "  Solución: $2" >&2
  exit 1
}

command -v graphify >/dev/null 2>&1 || fail "no se encuentra el comando 'graphify' en el PATH." "$install"
found=$(graphify --version 2>/dev/null) || fail "'graphify --version' ha fallado." "$install"
[ "$found" = "graphify $required" ] || fail "versión incorrecta '$found'; se requiere $required." "$install"

[ "${1:-}" = "--pre-commit" ] || exit 0

git config --get merge.graphify.driver >/dev/null \
  || fail "falta el merge driver de graph.json en este clon." "graphify hook install"
[ "$(git check-attr merge -- graphify-out/graph.json)" = "graphify-out/graph.json: merge: graphify" ] \
  || fail ".gitattributes no asigna el merge driver a graph.json." "git restore .gitattributes"

for hook in .husky/post-commit .husky/post-checkout; do
  grep -q '^# graphify.*hook-start' "$hook" 2>/dev/null \
    || fail "$hook no contiene el bloque de Graphify." "graphify hook install"
  if grep -q "^_PINNED='..*'" "$hook"; then
    fail "$hook contiene una ruta local de Python." "sed -i \"s/^_PINNED=.*/_PINNED=''/\" .husky/post-commit .husky/post-checkout"
  fi
done
