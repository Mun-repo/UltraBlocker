<img src="icons/icon128.png" width="96" alt="">

# Ultra Blocker (usage personnel)

## Installation
1. `git clone` ce dépôt dans un dossier que tu gardes .
2. Chrome : `chrome://extensions` > activer **Mode développeur** > **Charger l'extension non empaquetée** > choisir le dossier.
3. Désactiver les autres bloqueurs (deux bloqueurs Twitch en même temps se gênent).

4. Dans les **Détails** de l'extension, activer **Autoriser les scripts utilisateur** (anti-détection fiable).

## Mise à jour automatique (Windows, nécessite git et un dépôt cloné)
Clic droit sur `outils/installer-maj-auto.ps1` > **Exécuter avec PowerShell**, ou :

    powershell -ExecutionPolicy Bypass -File outils\installer-maj-auto.ps1

L'extension se recharge quand le numéro `version` de `manifest.json` change : l'augmenter à chaque mise à jour.
Les listes de filtres, elles, se mettent à jour seules au lancement de Chrome et toutes les 12 h.

## Outils
- **Masquer un élément** : cliquer sur ce qui gêne ; Échap annule. **Réafficher** efface les choix du site.
- **Diagnostic** (copie un rapport) : à envoyer quand quelque chose ne marche pas.
- Tests du compilateur : `node --test outils/test.mjs`

## Limites
- Twitch injecte ses pubs dans le flux : le contournement peut casser ou passer en basse qualité pendant une pub.
- Chrome (Manifest V3) limite le nombre de règles ; les syntaxes avancées des listes sont ignorées.

## Crédits
- `content/twitch-vaft.js` : [TwitchAdSolutions](https://github.com/ryanbr/TwitchAdSolutions), licence MIT (voir `content/twitch-vaft.LICENSE`).
- Listes : EasyList, EasyPrivacy, Liste FR, uBlock filters, Fanboy Annoyance, HaGeZi Pro++. Scriptlets : écrits pour ce projet.
