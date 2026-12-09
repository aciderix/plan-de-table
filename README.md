# PlanRepas MAS

Application de conception, d'organisation 2D/3D et d'impression des plans de salles à manger pour Maison d'Accueil Spécialisée (MAS).

## Fonctionnalités principales

- **Maisons et salles** : gestion multi-maisons, dimensions exactes en cm/m, pièces rectangulaires ou polygonales modifiables sur le plan.
- **Éditeur de plan 2D** : déplacement, rotation, redimensionnement, duplication, sélection multiple, alignement/répartition, grille magnétique, cotes, annulation/rétablissement (`Ctrl+Z` / `Ctrl+Y`).
- **Tables & mobilier PMR** : tables standards, table ergonomique PMR fidèle au modèle 3D (`table pmr 3d.glb` / `table pmr.png`) et éditeur de plateaux sur mesure avec bibliothèque réutilisable.
- **Places et résidents** : places chaises et fauteuils PMR attachées aux tables, glisser-déposer des résidents avec photo locale et garantie d'unicité par configuration.
- **Éléments fixes** : piliers, portes avec sens d'ouverture, baies vitrées, fenêtres, cloisons, radiateurs, espace cuisine, plans de travail et éviers avec verrouillage.
- **Vue 3D synchronisée** : rendu temps réel Three.js avec modèle GLB PMR, vues isométrique, supérieure et hauteur humaine.
- **Confidentialité & stockage local** : 100 % local dans le navigateur (IndexedDB + sauvegarde/restauration JSON), sans envoi de données ni de photos vers un serveur externe.
- **Export & impression** : PNG HD, JPEG, PDF A4 imprimable avec légende, impression directe et captures 3D.

## Démarrage local

```bash
npm install
npm run dev
```

L'application démarre sur `http://localhost:3000`.
