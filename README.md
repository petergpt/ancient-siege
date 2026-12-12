# Ancient Siege

**[Play in your browser](https://ancient-siege-playtest.petergostev.chatgpt.site)** · **[Watch the 60-second trailer](https://petergpt.github.io/ancient-siege/)** · [Download the 1080p60 master](https://github.com/petergpt/ancient-siege/releases/download/v0.1.0/Ancient-Siege-Master-1080p60.mp4)

A 5v5 browser shooter with three lanes, creep waves and destructible towers. Press **O** to see the fight from overhead, direct your hero through the wave, then switch back to first person for the shot.

[![A hero follows the creep wave across Mid, then switches to first person as opponents emerge from the trees. Watch Rush of Battle.](media/overhead.webp)](https://petergpt.github.io/ancient-siege/)

## Play your first match

Open the [public game](https://ancient-siege-playtest.petergostev.chatgpt.site) in a WebGL 2 browser and select **Play with bots**. No password, account or install needed. Each visitor gets a separate solo match.

1. Start the five-minute **Tower Race**. Press **J** to run with your lane.
2. Press **O** near the river. Right-click to walk and left-click to shoot. Keep your creeps alive until they get close enough to drop the tower shield.
3. Take down the tower for **5 points**. Finish an enemy hero for **1 point**. The higher score wins.

| Action | Keyboard and mouse |
| --- | --- |
| Switch between first person and overhead | **O** |
| Move or follow your lane | **W A S D** or **J** |
| Fire or reload | **Left click** or **R** |
| Zoom your weapon | **Right click** in first person, **Alt + right click** overhead |
| Use an ability or open the shop | **Q** or **B** |
| Give squad orders or see the score | **M** or hold **Tab** |

On touchscreens, use the left stick and gold trigger. Change cameras from the pause menu. In overhead view, tap to shoot, select **Walk** to move, or pinch to zoom.

## Run locally

Use [Node.js](https://nodejs.org/) 22.13 or newer and npm.

```sh
git clone https://github.com/petergpt/ancient-siege.git
cd ancient-siege
npm ci
npm start
```

Open [localhost:4173](http://localhost:4173). The first launch downloads and checks the [battlefield inputs](THIRD_PARTY.md#battlefield-data). Later starts use the local cache. If setup is interrupted, run `npm start` again.

**Play with friends** on a trusted local network. On macOS or Linux, start the host with `HOST=0.0.0.0 npm start`. Open the host computer’s LAN address on port 4173, choose **Party → Create private room**, deploy and share the invite link. The default host accepts connections only from your computer. The public ChatGPT site runs solo matches.

## Build and test

| Command | Result |
| --- | --- |
| `npm test` | Run the game, server and interface tests |
| `npm run build:sites` | Build a static solo game in `sites/dist/` |
| `npm run build:solo` | Also write an offline HTML game to `deliverables/ancient-siege-playtest/` |

Start in [game](game/) for match rules, [client](client/) for rendering and controls, [server](server/) for multiplayer, or [sites](sites/) for the browser-only host.

## Rush of Battle

The [trailer](https://petergpt.github.io/ancient-siege/) uses recorded solo matches with scripted player inputs and bots, replay cameras, edited overlays and an original score. Watch the overhead switch at **0:15**, the tower push at **0:26** and the close fight at **0:46**.

[In-repo MP4](docs/media/ancient-siege.mp4) · [Small MP4, 23 MB](https://github.com/petergpt/ancient-siege/releases/download/v0.1.0/Ancient-Siege-Highlights-720p60.mp4) · [Master MP4, 255 MB](https://github.com/petergpt/ancient-siege/releases/download/v0.1.0/Ancient-Siege-Master-1080p60.mp4)

## License

Ancient Siege’s original code is available under the [MIT License](LICENSE). This independent fan project draws on Dota 2. Valve has no affiliation with the project. [Third-party sources and credits](THIRD_PARTY.md) cover battlefield data, fonts, materials and software.
