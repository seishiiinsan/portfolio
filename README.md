# Portfolio

Portfolio de Gabin Hallosserie : une rue en 3D que l'on descend en faisant défiler la page.

```sh
npm install
npm run dev
```

- `lib/content.ts` : tout le contenu. Les panneaux de la rue et la version texte s'en servent.
- `components/world/` : la scène (React Three Fiber). `panels.ts` dessine les panneaux, `Ground.tsx` le sol mouillé.
- `lib/season.ts` : les fêtes, leurs dates et comment en ajouter une. `?fete=` suivi de `nouvel-an`, `saint-valentin`, `cerisiers`, `paques`, `halloween` ou `noel` montre une fête hors saison, `?fete=aucune` la rue ordinaire.
- `lib/arcade.ts` : « Saute-flaques », le jeu de la borne. `Vending.tsx`, `Arcade.tsx` et le chat (`Life.tsx`) sont les surprises de la rue.
- `lib/train.ts` et `components/world/Train.tsx` : le métro aérien, son horaire, son pont et sa lumière sur les façades.
- `lib/alley.ts` et `components/world/Alley.tsx` : la ruelle cachée, son petit bar et le sanctuaire. Les plaques du parcours viennent de `lib/content.ts`.
- `lib/sound.ts` : chaque bruit est placé dans la rue et s'entend de sa vraie direction (casque conseillé).
- `scripts/world/` : la fabrication de la rue elle-même, voir son README.

Trois versions sont servies selon l'appareil : complète sur ordinateur, allégée sur mobile, et une version texte pour les navigateurs sans WebGL 2, l'économie de données ou les animations réduites. Le bouton en haut à droite permet de passer de l'une à l'autre.
