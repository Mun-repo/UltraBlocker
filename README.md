<img src="icons/icon128.png" width="96" alt="Logo Ultra Blocker">

# Ultra Blocker

Bloqueur de publicités, de traqueurs et de pop-ups pour Chrome (version 121 ou plus) et les navigateurs basés sur Chromium. Projet personnel, sans collecte de données.

## Tuto rapide (2 minutes)

1. **Télécharger** : [cliquer ici](https://github.com/Mun-repo/UltraBlocker/archive/refs/heads/main.zip).
2. **Dézipper** : clic droit sur le fichier > **Extraire tout**. Garder ce dossier, ne pas le supprimer ensuite.
3. **Ouvrir Chrome** et taper `chrome://extensions` dans la barre d'adresse.
4. En haut à droite, activer **Mode développeur**.
5. Cliquer sur **Charger l'extension non empaquetée** et choisir le dossier qui contient le fichier `manifest.json`.
6. Sur Ultra Blocker, cliquer sur **Détails** et activer **Autoriser les scripts utilisateur**.

C'est fini. Désactiver les autres bloqueurs, puis attendre une à deux minutes avant de tester.

*Fonctionne avec Chrome 121 ou plus et les navigateurs basés sur Chromium. Projet personnel, sans collecte de données.*

## Mise à jour

Les **listes de filtres** se mettent à jour au lancement de Chrome et toutes les 12 h.

Pour que l'**extension** se mette aussi à jour toute seule (Windows, sans rien installer) : dans le dossier dézippé, double-cliquer une fois sur **Activer-MAJ-auto.bat**. Si Windows affiche un avertissement, c'est parce que le fichier vient d'Internet.

Une tâche planifiée vérifie alors à l'ouverture de session et toutes les heures. L'extension se recharge dans les 5 minutes quand le numéro `version` de `manifest.json` change. Ne pas déplacer le dossier ensuite (sinon, relancer le fichier).

Cette mise à jour automatique installe tout ce qui est publié sur ce dépôt, dans une extension qui a accès à tous les sites visités : ne l'activer que si l'on fait confiance à son auteur.

À la main : remplacer le contenu du dossier par celui du nouveau zip (ou `git pull`), puis ↻ dans `chrome://extensions`.

## Fonctions

- Blocage réseau, y compris de pages entières listées comme indésirables ou dangereuses.
- Masquage des emplacements publicitaires et scripts anti-détection.
- Traitement spécifique pour YouTube (y compris le retrait de l’avertissement anti-bloqueur) et Twitch.
- Fermeture des onglets pop-up publicitaires.
- Suppression de paramètres de pistage dans les liens.
- Compteur des requêtes bloquées sur l'icône.

## Utilisation

| Bouton | Effet |
|---|---|
| Interrupteur | Met le site en pause (les scripts YouTube et Twitch restent actifs). |
| Actualiser les listes | Télécharge les listes immédiatement. |
| Masquer un élément | Cliquer sur ce qui gêne ; Échap annule. |
| Réafficher | Efface les éléments masqués à la main sur le site. |
| Diagnostic | Copie un rapport à joindre pour signaler un problème. |

## En cas de problème

- **Un site est cassé** : le mettre en pause, puis recharger la page.
- **Des pubs passent** : vérifier la version, les scripts utilisateur et la date des listes, puis envoyer le diagnostic avec l'adresse de la page.

## Limites

- Aucun blocage n'est garanti. Sur Twitch, les pubs sont insérées dans le flux : elles peuvent passer, ou la qualité peut baisser pendant une coupure.
- Chrome (Manifest V3) limite le nombre et la forme des règles ; certaines règles des listes sont ignorées.
- La fermeture des pop-ups et le blocage sur Twitch et YouTube n'ont pas été vérifiés en conditions réelles.

## Développement

- Tests du compilateur : `node --test outils/test.mjs`
- Règles personnelles : `lib/mes-regles.txt`
- Augmenter `version` dans `manifest.json` à chaque changement.

## Crédits

- `content/twitch-vaft.js` : [TwitchAdSolutions](https://github.com/ryanbr/TwitchAdSolutions), licence MIT (voir `content/twitch-vaft.LICENSE`).
- Listes : EasyList, EasyPrivacy, Liste FR, uBlock filters, Fanboy Annoyance, HaGeZi Pro++.
- Le reste des scripts anti-détection a été écrit pour ce projet.
