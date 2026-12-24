# Planetarium

An interactive planetarium for the browser, with a guided tour of tonight's sky for any place and date.

Open `index.html` in a browser. There is no build step. Fonts load from Google Fonts, with local fallbacks.

- `index.html`: page and styles
- `planetarium.js`: sky rendering, controls and tour engine
- `tour.js`: tour texts, meteor showers and star distances
- `sky-data.js`: stars, constellation figures, Messier objects, Milky Way and cities
- `astronomy.browser.min.js`: Astronomy Engine 2.1.19

## Credits

- [Astronomy Engine](https://github.com/cosinekitty/astronomy) by Don Cross, MIT licence
- Sky data from [d3-celestial](https://github.com/ofrohn/d3-celestial) by Olaf Frohn, BSD 3-clause licence (full text in `sky-data.js`)
- City coordinates from the IANA time zone database, public domain, plus hand-added cities
