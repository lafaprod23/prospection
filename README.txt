PROSPECTION DE NUIT - VERSION MOBILE GRATUITE

C'est une application web installable (PWA). Elle tourne dans ton navigateur Android.
- Commerces: OpenStreetMap (gratuit, sans clé)
- IA: Gemini de Google (palier gratuit, clé gratuite)
- Données: gardées sur ton téléphone (pense à exporter une sauvegarde dans Réglages)

1) METTRE EN LIGNE GRATUITEMENT (GitHub Pages, depuis ton cellulaire)
   a. Décompresse ce zip avec l'app Fichiers.
   b. Va sur github.com (Chrome, "Version pour ordinateur" si besoin) et crée un compte gratuit.
   c. Nouveau dépôt (New repository): nom "prospection", Public, Create.
   d. "uploading an existing file": sélectionne TOUS les fichiers décompressés
      (index.html, app.js, sw.js, manifest.webmanifest, icon-192.png, icon-512.png). Commit.
   e. Settings > Pages > Source: "Deploy from a branch" > main / (root) > Save.
   f. Après 1-2 minutes, ton adresse est: https://TON-NOM.github.io/prospection/
   Ce lien est ce que tu mets sur ton site ou ta plateforme.

2) L'INSTALLER COMME UNE APP
   Ouvre le lien dans Chrome > menu (3 points) > "Installer l'application" (ou "Ajouter à l'écran d'accueil").

3) CONFIGURER
   Réglages > colle ta clé Gemini (aistudio.google.com/apikey) > "Tester la clé" >
   remplis ton entreprise et ta signature > Enregistrer.

4) UTILISER
   Appuie sur "Lancer". Garde l'app ouverte et l'écran allumé (le téléphone peut être
   branché, posé sur la table). Quand c'est fini, va dans "À contacter".
   Si tu fermes l'app, rien n'est perdu: elle reprend où elle était au prochain lancement.

5) VRAI FICHIER APK (optionnel)
   Une fois l'adresse en ligne, va sur pwabuilder.com, entre ton adresse, choisis Android
   et télécharge l'APK.

LIMITES À CONNAÎTRE
- L'app doit rester ouverte pendant la recherche (un navigateur ne peut pas travailler en arrière-plan).
- OpenStreetMap est moins complet que Google Maps: moins de commerces, parfois sans coordonnées.
  Tu peux ajouter des prospects à la main (bouton +).
- Gemini gratuit: quelques requêtes par minute et un plafond par jour. L'app ralentit
  toute seule et te dit quand le quota du jour est atteint. Le palier gratuit permet à Google
  d'utiliser les données envoyées pour améliorer ses produits (ici: infos publiques de commerces).
- Les courriels trouvés par l'IA sont marqués "à vérifier".
- LCAP (Canada): garde la ligne "non merci" dans les courriels et respecte les refus.
