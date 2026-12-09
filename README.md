# PlanRepas MAS

Application de conception, d'organisation 2D/3D et d'impression des plans de salles à manger pour Maison d'Accueil Spécialisée (MAS).

## Fonctionnalités principales

- **Maisons et salles** : gestion multi-maisons, dimensions exactes en cm/m, pièces rectangulaires ou polygonales modifiables sur le plan.
- **Éditeur de plan 2D** : déplacement, rotation, redimensionnement par 8 poignées (largeur, profondeur et coins), duplication, sélection multiple, alignement/répartition, grille magnétique, cotes, annulation/rétablissement (`Ctrl+Z` / `Ctrl+Y`).
- **Tables & mobilier PMR** : tables standards, table ergonomique PMR fidèle au modèle 3D (`table pmr 3d.glb` / `table pmr.png`) et éditeur de plateaux sur mesure avec bibliothèque réutilisable.
- **Places et résidents** : places et résidents avec photo locale ajustable, nom lisible, ajout en lot et garantie d'unicité par configuration.
- **Éléments fixes** : piliers, portes avec sens d'ouverture, baies vitrées, fenêtres, cloisons, radiateurs, espace cuisine, plans de travail et éviers avec verrouillage.
- **Vue 3D synchronisée** : rendu temps réel Three.js avec modèle GLB PMR, photos, noms, annotations simples et captures exportables (PNG, JPEG, PDF).
- **Confidentialité & stockage local** : 100 % local dans le navigateur (IndexedDB + sauvegarde/restauration JSON), sans envoi de données ni de photos vers un serveur externe.
- **Export & impression** : PNG HD, JPEG, PDF A4, texte d'en-tête personnalisable, impression directe et exports 3D.

## Démarrage local

```bash
npm install
npm run dev
```

L'application démarre sur `http://localhost:3000`.

## Déploiement sur GitHub Pages

Le dépôt est configuré pour **GitHub Pages** (`base: './'` dans `vite.config.ts`, `public/.nojekyll` et workflow `.github/workflows/deploy.yml`) :

1. Dans votre dépôt GitHub, vérifiez que **Settings → Pages** est activé (sur un compte gratuit, le dépôt doit être **Public**) et choisissez **GitHub Actions** sous **Build and deployment → Source** **avant** de lancer le workflow (sinon `configure-pages` renverra `HttpError: Not Found`).
2. Poussez les fichiers sur la branche `main` (ou `master`) ou relancez le workflow depuis l'onglet **Actions**.

Le site sera automatiquement compilé (`npm run build`) et publié à chaque push.
