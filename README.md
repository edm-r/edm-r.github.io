# TD1 · Géolocalisation et cartographie

Les deux exercices utilisent le même fichier JavaScript : `TD1/script.js`.

- **Exercice 1** : mesure ponctuelle avec `getCurrentPosition`, suivi avec `watchPosition`, précision, altitude, vitesse et horodatage. Le suivi peut être arrêté et relancé.
- **Exercice 2** : carte Leaflet centrée sur votre position, marqueur et cercle de précision, Nice, Marseille, segment Marseille–Nice, triangle des Bermudes rouge, distance à Marseille à vol d’oiseau, communes en GeoJSON et itinéraire routier OSRM Nice–Marseille.

Depuis ce dossier, lancez un serveur local :

```sh
python3 -m http.server 8765 --bind 127.0.0.1
```

Ouvrez <http://127.0.0.1:8765/TD1/> puis choisissez un exercice. Autorisez la localisation dans le navigateur et dans les réglages de votre appareil. La géolocalisation nécessite un contexte sécurisé : `localhost`, `127.0.0.1` ou HTTPS. Une connexion Internet est nécessaire pour Leaflet, les tuiles et les API.

Sur la carte, utilisez le contrôle en haut à droite pour choisir **OpenStreetMap** ou **OpenTopoMap** et activer les couches. Le bouton **Ma position** recentre la carte ; les autres boutons permettent de voir Marseille–Nice ou les Bermudes. La carte reste explorable pendant le suivi. Sans autorisation de localisation, Nice sert de vue initiale et les autres fonctions restent disponibles.

Les communes et l’itinéraire se chargent à l’ouverture. Les boutons permettent de réessayer ou d’actualiser ces données. La distance à Marseille est une distance du grand cercle calculée par `map.distance`, en kilomètres ; la distance OSRM suit la route, avec une durée estimée hors trafic.

Sources et documentation :

- [Leaflet 1.9.4](https://leafletjs.com/reference-1.9.4.html), chargé via unpkg, sans installation npm.
- [OpenStreetMap](https://operations.osmfoundation.org/policies/tiles/) et [OpenTopoMap](https://github.com/der-stefan/OpenTopoMap) pour les fonds. Aucune clé API nécessaire. Le service raster OpenTopoMap est ancien et peut être indisponible ; OpenStreetMap reste sélectionnable.
- [API Découpage administratif](https://geo.api.gouv.fr/decoupage-administratif/communes) : centres des communes des Alpes-Maritimes, département 06.
- [OSRM](https://project-osrm.org/docs/v5.24.0/api/) : serveur de démonstration public pour le trajet Nice–Marseille.
- [Place Masséna, Office de tourisme de Nice](https://www.explorenicecotedazur.com/culture/la-place-massena/) pour le repère de Nice ; Marseille est représentée par le Vieux-Port.

Les coordonnées utilisent l’ordre `[latitude, longitude]` dans Leaflet et `[longitude, latitude]` dans GeoJSON et OSRM. Les données de localisation sont affichées sur la page ; l’itinéraire OSRM utilise uniquement les points fixes de Nice et Marseille.
