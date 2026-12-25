#!/bin/sh
# Compresse la rue et le garni des boutiques : usage ./optimize.sh <dossier de travail> <public/world>
set -e
T="${GLTF_TRANSFORM:-npx --yes @gltf-transform/cli@4}"
O="$1/out"
# Dossier node_modules où se trouvent @gltf-transform/core, extensions, functions et meshoptimizer
MODULES="${GLTF_MODULES:-node_modules}"

# simplifie un fichier : source, cible, part gardée, écart toléré
thin() {
  $T weld "$1" "$2"
  $T simplify "$2" "$2" --ratio "$3" --error "$4"
}

# fichier, niveau meshopt, bits de position, taille des textures mobiles
pack() {
  $T webp "$O/$1.glb" "$O/$1-a.glb" --quality 80
  [ "$1" != shops ] || thin "$O/$1-a.glb" "$O/$1-a.glb" 0.5 0.0002
  $T meshopt "$O/$1-a.glb" "$2/$1.glb" --level "$3" --quantize-position "$4" --quantize-normal 8
  # Version mobile : textures réduites, pièces menues allégées.
  cp "$O/$1.glb" "$O/$1-b.glb"
  [ "$1" != street ] || node "$(dirname "$0")/lighten.mjs" "$O/$1.glb" "$O/$1-b.glb" "$MODULES"
  $T resize "$O/$1-b.glb" "$O/$1-b.glb" --width "$5" --height "$5"
  $T webp "$O/$1-b.glb" "$O/$1-b.glb" --quality 74
  [ "$1" != shops ] || thin "$O/$1-b.glb" "$O/$1-b.glb" 0.18 0.0014
  $T meshopt "$O/$1-b.glb" "$2/$1-lite.glb" --level "$3" --quantize-position "$4" --quantize-normal 8
  rm "$O/$1-a.glb" "$O/$1-b.glb"
}
# Passants : part de triangles gardée, taille et qualité des textures, écart toléré.
crowd() {
  thin "$O/people.glb" "$O/people$1-a.glb" "$2" "$5"
  $T resize "$O/people$1-a.glb" "$O/people$1-a.glb" --width "$3" --height "$3"
  $T webp "$O/people$1-a.glb" "$O/people$1-a.glb" --quality "$4"
  $T meshopt "$O/people$1-a.glb" "$P/people$1.glb" --level medium
}
P="$2"
crowd "" 0.3 2048 80 0.00018 &
crowd -lite 0.15 768 76 0.0005 &
pack street "$2" high 16 512 &
pack shops "$2" high 14 1536
# La ruelle n'est pas simplifiée : ses murs portent leur lumière sur des sommets coplanaires.
$T meshopt "$O/alley.glb" "$P/alley.glb" --level high --quantize-position 16 &
$T meshopt "$O/life.glb" "$2/life.glb" --level medium &
wait
ls -la "$2"
