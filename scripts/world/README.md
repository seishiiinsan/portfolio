# Fabrication de la rue

La rue est modélisée en Python, son éclairage est calculé une fois pour toutes avec Cycles (Blender), puis exporté pour le site. Rien de tout cela ne tourne dans le navigateur ni au déploiement : les fichiers produits sont dans `public/world/` et `lib/street.json`.

```sh
python3.13 -m venv /tmp/rue/venv && /tmp/rue/venv/bin/pip install bpy==5.3.1 numpy pillow
PY=/tmp/rue/venv/bin/python
$PY fetch.py /tmp/rue        # modèles, matières et ciel (Poly Haven, CC0), polices (OFL)
$PY textures.py /tmp/rue     # enseignes, fenêtres, distributeurs, marquages au sol
$PY build.py /tmp/rue        # modélisation et calcul de lumière, 5 à 10 min sur 4 cœurs
$PY export.py /tmp/rue ../../public/world
./optimize.sh /tmp/rue ../../public/world
```

`$PY build.py /tmp/rue --preview -9.5 27` rend seulement des aperçus aux positions données.

- `street.py` : la composition. Immeubles, boutiques, mobilier et emplacement des panneaux.
- `build.py` : matières, intensité des lumières, ciel, cuisson.
- Le **texte** des panneaux n'est pas ici : il est dessiné dans le navigateur à partir de `lib/content.ts`.
- La courbe de la rue est aussi décrite dans `lib/street.ts` : les deux doivent rester identiques.
