# TD5 · Air Gesture

Une sculpture orbitale manipulable à la main. Le site utilise des modules JavaScript natifs, Three.js et MediaPipe Hand Landmarker. Il n’y a ni framework ni étape de compilation.

Depuis la racine du dépôt, lance un serveur statique.

```sh
python3 -m http.server 8765 --bind 127.0.0.1
```

Ouvre <http://127.0.0.1:8765/TD5/> et active la caméra. Sur un autre appareil, ouvre le site en HTTPS. Le navigateur doit prendre en charge WebGL 2. Une connexion Internet est nécessaire pour charger Three.js, MediaPipe et le modèle de détection. L’application n’enregistre ni n’envoie les images de la webcam.

| Geste | Effet |
| --- | --- |
| Viser un objet puis pincer | Saisir et faire glisser l’objet. Relâcher les doigts pour lâcher la prise. La sélection est conservée. |
| Rapprocher ou écarter les deux mains | Redimensionner la sélection. Sans sélection, dézoomer ou zoomer. |
| Tourner le poignet, main détendue | Pivoter la sélection sur trois axes. Sans sélection, faire orbiter la vue. |
| Ouvrir une paume | Déclencher une onde. Refermer la main pour réarmer le geste. |

L’aperçu miroir est facultatif. Sans webcam, on peut aussi saisir à la souris ou au toucher. Le canevas accepte Entrée, les flèches, +, −, Espace et Échap.

La détection tourne jusqu’à 30 fois par seconde selon l’appareil. Les 21 points de chaque main sont projetés dans la scène. Les déplacements suivent un plan face à la caméra, la profondeur des points est relative et non une mesure en mètres. L’onde utilise de petites impulsions amorties, sans moteur de collisions externe.

Tests du moteur gestuel (Node.js 22 ou supérieur) :

```sh
node --test TD5/gestures.test.mjs
```
