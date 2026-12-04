# Coordonnées des pays

`countries.json` est un extrait du [jeu de données public REST Countries v3.1](https://github.com/restcountries/restcountries/blob/bfadee4f951682c29970e53677707bc558e80b74/src/main/resources/countriesV3.1.json). Pour chaque pays affiché, il conserve le code ISO, le nom français et les coordonnées de référence du pays (pas celles de sa capitale).

Cet extrait est distribué sous [Mozilla Public License 2.0](https://github.com/restcountries/restcountries/blob/bfadee4f951682c29970e53677707bc558e80b74/LICENSE). Le texte de la licence est fourni dans [LICENSE](LICENSE).

Les images dans `flags/` proviennent du [CDN public REST Countries](https://restcountries.com/flags), au format PNG de 160 pixels de large (`https://flags.restcountries.com/v5/w160/{code}.png`). Elles sont servies localement pour que WebGL puisse les charger sans dépendre des en-têtes CORS du CDN.
