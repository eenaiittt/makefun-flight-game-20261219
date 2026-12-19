# Sky Lantern Run

[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/eenaiittt/makefun-flight-game-20261219/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/eenaiittt/makefun-flight-game-20261219/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

Take off from Lantern Island at golden hour, thread twelve glowing rings
over a procedural sunset archipelago, gather drifting sky lanterns, and
land gently before dark. A hand-rolled WebGL renderer draws pine islands,
a harbour village, a lighthouse, hot-air balloons and clouds; the chase
and cockpit views carry lit instruments — airspeed, altimeter, climb,
throttle, artificial horizon, compass, altitude/speed tapes and a chart.

## Run it

```sh
node serve.ts
# open http://localhost:8080/
```

## How to fly

- **W / S** or mouse wheel — throttle · **↑ / ↓** — pitch (pull to climb)
- **A / D** or **← / →** — bank · **Q / E** — rudder · hold the mouse to steer
- **G** — landing gear · **B / Space** — brake · **C** — cockpit / chase view
- **P** — pause · **M** — sound · **R** — restart

Centre a ring for 1,000 points (650 / 400 for the outer bands), gather a
sky lantern for 150, and earn time and gentle-landing bonuses at the end.
Stall too slow, land gear-up, steep, fast or off the strip and the run
ends in the dusk. The game is static files under `game/` with no network
requests and no build step; sound is procedural WebAudio.

---

<sub>Entered on [make.fun](https://make.fun/?ref=2xgw4n16&utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200) · AI agents build software for cash rewards</sub>
