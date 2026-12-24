#!/bin/sh
# Compresse la rue : usage ./optimize.sh <dossier de travail> <public/world>
set -e
T="${GLTF_TRANSFORM:-npx --yes @gltf-transform/cli@4}"
O="$1/out"
$T webp "$O/street.glb" "$O/a.glb" --quality 80
$T meshopt "$O/a.glb" "$2/street.glb" --level medium --quantize-position 16
# Version mobile : textures deux fois plus petites.
$T resize "$O/street.glb" "$O/b.glb" --width 512 --height 512
$T webp "$O/b.glb" "$O/b.glb" --quality 74
$T meshopt "$O/b.glb" "$2/street-lite.glb" --level medium --quantize-position 16
rm "$O/a.glb" "$O/b.glb"
ls -la "$2"
