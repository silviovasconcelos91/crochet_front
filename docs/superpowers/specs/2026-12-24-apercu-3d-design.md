# Aperçu 3D, palette de couleurs et assemblage

**But.** Voir en 3D, dans `crochet_front`, le pattern qu'on écrit ou qu'on suit, sans double saisie. Le code vient du projet `crochet3d`.

**Correspondance.** Une étape = une pièce. Un rang (`number`, `value`) = une ligne du moteur 3D. Rien n'est fusionné, découpé ni réordonné : l'avancement est positionnel.

## Approches
1. Front seul : pas d'assemblage, réglages perdus.
2. **Front et serveur (retenue par l'utilisateur)** : tout est gardé dans le compte.
3. Page « Atelier 3D » à part, dans le navigateur : double saisie.

## Partie 1 : page d'un pattern (lecture)
- Bouton « Voir en 3D » sous les infos ; la 3D n'est téléchargée qu'à ce moment.
- Montre la pièce de l'étape en cours, le rang en cours encadré ; un choix permet de voir une autre étape.
- Toucher une maille ne change jamais l'avancement.
- Marche sur les patterns publics des autres.
- Un rang non compris est ignoré et signalé par une phrase ; une étape sans rang lisible affiche « Rien à dessiner ».
- Téléphone : hauteur limitée, au-dessus de la barre du bas ; glisser verticalement fait défiler la page, horizontalement tourne la pièce.

## Partie 2 : formulaire
- Les champs restent : un numéro et des instructions par rang.
- Le champ d'instructions accepte `/` pour ouvrir la palette et montre les pastilles de couleur.
- Sous chaque rang : nombre de mailles et remarques éventuelles. Ce sont des conseils : ils ne bloquent jamais l'enregistrement.
- Bouton « Voir en 3D » par étape, mis à jour pendant la saisie.
- Libellés, erreurs du serveur, focus, brouillon et garde « Quitter sans enregistrer » conservés.

## Partie 3 : serveur et assemblage
- `crochet_back` : migration V10, colonne `model3d TEXT` facultative sur `pattern` ; champ `model3d` (chaîne JSON, 100 000 caractères au plus) dans la requête et la réponse de détail, pas dans les listes. Le serveur ne l'interprète pas. Omis = `null`, comme les autres champs.
- Contenu, version 1 : largeur de maille, yeux, et par étape couleur de départ, rembourrée, aplatie, pincée, exemplaires et placements. Contenu illisible ou d'une version inconnue : la 3D reprend les réglages par défaut, le pattern reste utilisable.
- Dans le formulaire, les réglages d'une pièce voyagent avec son étape : la déplacer ou la supprimer garde l'assemblage cohérent.
- « Assembler » ouvre un plein écran : poser, tourner, miroir, yeux, comme dans `crochet3d`. Valider remplit le formulaire ; « Enregistrer » sauvegarde.
- La page d'un pattern propose alors « Tout l'ouvrage ».

## Choix du constructeur
- Le code 3D est copié dans `src/crochet3d/`, qui devient sa référence ; le projet `crochet3d` n'évolue plus.
- Les réglages de pièce n'apparaissent qu'en partie 3 : avant, ils ne seraient pas gardés.
- Pas de CodeMirror : les champs actuels restent, avec une palette écrite pour eux. Les pastilles sont sous le champ, un champ de texte ne pouvant pas en contenir.
- three en import dynamique ; le chargement initial ne grossit que de l'analyse des rangs (environ 40 ko, 10 ko compressés).
- Des réglages d'une version plus récente sont renvoyés tels quels tant qu'on n'y touche pas.
- « 6ms dans cercle » est ajouté aux notations comprises. Un rang sur plusieurs lignes est lu comme une seule.
- Un numéro qui n'est ni `N` ni `N-M` est toléré. Les numéros ne repartent pas forcément de 1 à chaque étape.

## Vérification
Tests des fonctions pures et des écrans (3D remplacée en jsdom), lint, build, puis vérification dans Chrome, ordinateur et téléphone simulé. Côté serveur : migration, aller-retour, taille maximale, champ omis, pattern public lu par un autre compte.

## Mise en ligne
Rien n'est poussé sans accord. Pousser `master` de `crochet_back` déclenche son déploiement : il passe avant le front de la partie 3.

## Hors sujet
Importer les projets de `crochet3d`, copier le pattern public d'un autre, départ ovale, bouton « Annuler » de l'assemblage.
