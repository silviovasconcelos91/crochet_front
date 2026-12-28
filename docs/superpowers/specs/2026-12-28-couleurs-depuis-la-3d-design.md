# Colorer depuis la 3D : conception

Statut : validée et réalisée. Branche `couleurs-3d`, partie de `apercu-3d`.

## Intention

Aujourd'hui la couleur va du texte vers la 3D. On veut aussi l'inverse : sélectionner des mailles sur le modèle, choisir une couleur, et voir le texte des rangs modifié. Il faut pouvoir faire de grandes zones **et** des mailles précises.

## Buts

- Sélectionner par maille, par zone ou par rang entier, en combinant les trois.
- Réécrire les rangs touchés dans la notation actuelle, lisible par quelqu'un qui crochète.
- Marcher à la souris et au doigt.

## Hors du projet

- Changer le nombre ou le type des mailles depuis la 3D.
- Colorer depuis la page d'un pattern (lecture seule) ou depuis l'assemblage.
- Colorer une moitié d'augmentation : la notation ne le permet pas.
- Symétrie automatique, import d'image. Changement du serveur.

## À éviter absolument

- Changer le nombre, le type ou l'ordre des mailles d'un rang.
- Modifier un rang que l'appli ne sait pas lire, ou perdre une note.
- Ajouter une ligne sans l'accord de la personne : l'avancement est positionnel.

## Approches

1. **Sélectionner, puis colorer (choisie).** On peut corriger la sélection, et le texte n'est réécrit qu'une fois. Un geste de plus.
2. **Peindre au pinceau.** Plus spontané, mais chaque erreur va dans le texte et le doigt déborde.

## Écran

Dans le formulaire, sur la vue 3D d'une étape :

    [ Tourner ] [ Sélectionner ]                    [ Annuler ]
    +------------------------------------------------------+
    |                        3D                            |
    +------------------------------------------------------+
      Maille | Zone | Rang            24 mailles  [Vider]
      Couleur : (rose) (rouge) (écru) [Autre…]

- **Tourner** est le mode de départ et se comporte comme maintenant.
- **Sélectionner** (la vue s'agrandit et défile avec la page, pour ne pas cacher les rangs) : un doigt ou le clic gauche sélectionne ; deux doigts ou le clic droit tournent la pièce. La page ne défile pas quand le geste part de la 3D ; elle défile partout ailleurs.
- **Maille** : toucher ajoute ou enlève. Une augmentation ou une diminution va d'un bloc.
- **Zone** : glisser d'une maille à une autre ajoute le rectangle sur le tricot : tous les rangs entre les deux et, sur chaque rang, les mailles entre les deux angles, par le côté le plus court. Aperçu pendant le geste. Le dos n'est jamais pris au travers de la pièce.
- **Rang** : toucher ajoute ou enlève le tour ; glisser ajoute tous les tours traversés.
- Les mailles sélectionnées restent repérables quelle que soit leur couleur.
- **Couleur** : celles de la pièce d'abord, puis toutes les couleurs nommées et une couleur libre, comme la palette « / ».
- Après le choix : le texte change, la sélection se vide, un message dit quels rangs ont changé.
- **Annuler** remet les rangs d'avant, plusieurs fois de suite. Il ne remonte pas au-delà d'une modification faite à la main dans l'étape, pour ne pas l'écraser.
- La sélection se vide si le texte change ou si on ferme la 3D.
- Au clavier ou au lecteur d'écran, la palette « / » reste le moyen de colorer.

## Réécriture du texte

La sélection donne une couleur voulue pour chaque maille. Une fonction (`src/crochet3d/recolor.ts`) sans React ni three.js reçoit les rangs et ces couleurs, et rend les rangs modifiés ou un refus expliqué.

- Seuls les rangs dont une maille est sélectionnée changent, plus au besoin le début du rang dessiné suivant : une couleur continue d'un rang à l'autre, il faut donc y redire celle d'avant.
- Dans un rang touché, ce qui n'est pas coupé reste écrit tel quel. Une répétition coupée est découpée en gardant les répétitions possibles :

      [1 ms, 1 aug] x6 (18)
      [1 ms, 1 aug] x2, [rouge] 1 ms, 1 aug, [rose] [1 ms, 1 aug] x3 (18)

- Cercle magique, maille coulée de fermeture, mailles en l'air, « fermer », compte annoncé et notes sont conservés.
- Avant une ligne « 4-7 » où la couleur change d'un rang à l'autre, la couleur est rendue à la fin du rang d'avant.
- Une note prise au milieu d'une répétition à découper : refus, elle n'aurait plus de place.
- Pas de couleur écrite pour rien : ni en double, ni quand elle est déjà en cours.
- Une couleur connue s'écrit par son nom, une autre par son code.
- **Contrôle obligatoire :** le nouveau texte est relu par le moteur. Il n'est gardé que si chaque rang a les mêmes mailles qu'avant et exactement les couleurs voulues. Sinon rien ne change et un message invite à colorer ce rang avec « / ».

## Lignes qui décrivent plusieurs rangs (« 4-7 »)

Si la même sélection couvre tous les rangs de la ligne, elle est réécrite directement. Sinon une question est posée :

- **Colorer les rangs 4 à 7** : la même couleur sur les mêmes mailles de chaque rang.
- **Séparer la ligne** : par exemple 4, 5-7. Seulement les lignes nécessaires.
- **Annuler** : rien ne change, la sélection reste.

La question prévient que séparer ajoute des lignes et peut décaler l'avancement, le sien et, sur un pattern public, celui des autres. Annuler rassemble les lignes. Les lignes dont le numéro n'est pas une plage lisible ne sont pas séparables.

## Limites assumées

- Un motif irrégulier donne un texte long.
- Une fois la couleur de départ écrite dans un rang (« [rose] »), changer la couleur de départ de la pièce ne change pas ce mot.
- Les mailles se décalent un peu à chaque rang dans un vrai ouvrage : un dessin précis peut pencher.

## Vérification

- Tests d'abord. Pour la réécriture : exemples ci-dessus, puis suites de rangs et de sélections tirées au hasard, avec le contrôle « mêmes mailles, couleurs voulues ».
- Écrans : sélection, couleur, annulation, question sur les plages, enregistrement.
- Chrome, à la souris et au doigt simulé : les trois outils, rotation à deux doigts, défilement de la page.

## Laissé à qui construit

Découpage des fichiers, dessin de la sélection, regroupement exact des répétitions, textes des messages.
