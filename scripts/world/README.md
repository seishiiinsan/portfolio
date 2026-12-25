# Fabrication de la rue

La rue est modélisée en Python, son éclairage est calculé une fois pour toutes avec Cycles (Blender), puis exporté pour le site. Rien de tout cela ne tourne dans le navigateur ni au déploiement : les fichiers produits sont dans `public/world/` et `lib/street.json`.

```sh
python3.13 -m venv /tmp/rue/venv && /tmp/rue/venv/bin/pip install bpy==5.3.1 numpy pillow
PY=/tmp/rue/venv/bin/python
$PY fetch.py /tmp/rue        # modèles, matières et ciel (Poly Haven, CC0), polices (OFL)
$PY textures.py /tmp/rue     # enseignes, fenêtres, distributeurs, livres, lettrages, marquages au sol
$PY atlas.py /tmp/rue        # textures des objets de vitrine réunies en un atlas
$PY build.py /tmp/rue        # modélisation et calcul de lumière, 15 min environ sur 4 cœurs
$PY daylight.py /tmp/rue     # la même rue en plein jour : ciel, soleil rasant et soleil haut, 5 min
$PY export.py /tmp/rue ../../public/world
$PY alley.py /tmp/rue ../../public/world  # la ruelle, après build.py (--preview pour des aperçus)
$PY life.py /tmp/rue ../../public/world   # le chat (ajouter --look pour un aperçu)
$PY people.py /tmp/rue                     # les passants (--look aussi)
./optimize.sh /tmp/rue ../../public/world
```

`$PY build.py /tmp/rue --preview -9.5 27` rend seulement des aperçus aux positions données ; `--front 1 8` rend de face les vitrines de ces numéros (ordre de `panes` dans `lib/street.json`). `--only scan` recuit seulement les objets scannés, `--reflections` seulement les reflets des vitres.

- `street.py` : la composition. Immeubles, boutiques, mobilier et emplacement des panneaux.
- `shops.py` : l'intérieur des boutiques, un thème par enseigne ; `shops_models.py` liste les objets scannés.
- `build.py` : matières, intensité des lumières, ciel, cuisson.
- `alley.py` : la ruelle, éclairée par la rue déjà cuite. Son fichier ne contient pas de texture : le site reprend les matériaux de la rue par leur nom.
- `people.py` : les passants, avec les corps, vêtements et coiffures MakeHuman (CC0). Avant de le lancer, télécharger depuis makehumancommunity.org les packs `makehuman_system_assets`, `hair01`, `shirts01`, `pants01`, `shoes01` et `suits01`, les décompresser tous dans `/tmp/rue/makehuman/`, et poser l'extension Blender MPFB dans `/tmp/rue/mpfb.zip`.
- Deux fichiers sortent de l'export : `street.glb` (la rue, chargée d'abord) et `shops.glb` (le garni des boutiques, chargé ensuite). `panes.webp` contient ce que chaque vitre reflète.
- Le **texte** des panneaux n'est pas ici : il est dessiné dans le navigateur à partir de `lib/content.ts`.
- La courbe de la rue est aussi décrite dans `lib/street.ts` : les deux doivent rester identiques.
