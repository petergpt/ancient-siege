# Sources and credits

The [MIT License](LICENSE) covers Ancient Siege’s original code and documentation. Third-party data, assets, names and marks retain their respective rights. This is an independent fan project. Valve does not sponsor or endorse it.

## Battlefield data

The simulation uses numerical surveys of the Dota 2 7.42 battlefield for terrain, navigation, object locations, tree placement and ground colors. Dota 2 belongs to Valve. The tools’ MIT licenses do not extend to Valve content.

The first start, test or build retrieves eight data files from two pinned public snapshots by **sikleq**.

- [Sloppy](https://github.com/sikleq/Sloppy/tree/149d1a9752df6e197f468df88ccaf3648952fea4) supplies the map survey, navigation and terrain heights.
- [Oldgrowth](https://github.com/sikleq/Oldgrowth/tree/fab858504f1adfe684af0051f1e3ba3e936e21d3) supplies vegetation, object data and reference imagery.
- See the upstream [Sloppy](https://github.com/sikleq/Sloppy#license) and [Oldgrowth](https://github.com/sikleq/Oldgrowth#license) notes and the [MIT notice](third-party/sikleq-LICENSE.txt) for their tools.

[The input manifest](scripts/world-inputs.json) records the file paths, pinned revisions and SHA-256 digests. [Setup](scripts/prepare-world.mjs) checks each file before parsing it locally. The source surveys, reference images and four generated data modules stay outside Git. The game draws its own terrain and scenery.

Run `npm run setup:world` to prepare the files separately. After that, `SIEGE_OFFLINE=1 npm start` uses the cached inputs in `var/world/` if a rebuild is needed. Consider the upstream terms before redistributing a generated game build.

## Art, sound and text

- [Poly Haven materials](assets/materials/sources.txt) are CC0 photographs, resized and adjusted for the game.
- [Cinzel](assets/fonts/cinzel-OFL.txt), [Barlow Condensed](assets/fonts/barlowcondensed-OFL.txt) and [Instrument Sans](assets/fonts/instrumentsans-OFL.txt) use the SIL Open Font License. The trailer player includes the two fonts it uses and their notices.
- The English and Spanish radio lines use Kokoro-82M speech synthesis. See the [voice credits and generation notes](assets/radio-sources.txt).
- The trailer combines match footage, custom camera work, game radio calls, sound design and an original instrumental score.

## Software

The [lockfile](package-lock.json) pins npm packages. Three.js and ws use the MIT license. The setup script decodes survey images locally with @jsquash/webp under Apache-2.0. Development tools include esbuild under MIT and Playwright Core under Apache-2.0. Their packages contain the full notices.

The static site build includes `credits.txt`. The standalone game keeps the same notices in its HTML.
