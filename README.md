# FireReady: Fire Safety & Evacuation Training Simulator

FireReady is a browser-based 3D simulator that puts staff in a realistic office while a fire develops. Trainees must:

- raise the alarm,
- decide whether to fight the fire or get out,
- pick and use the right extinguisher,
- warn colleagues and get everyone out safely.

Every action is logged with a timestamp. At the end, each attempt gets a scored assessment report, a certificate when it passes, and an entry in the training records.

It runs in any modern desktop browser. There is nothing to install, so IT departments can deploy it on a normal web server or intranet.

## What the trainee does

| Scenario | Level | What it teaches |
|---|---|---|
| Waste-bin fire | Foundation | Raise the alarm first, then tackle a small class A fire using the P.A.S.S. technique |
| Electrical fire in the server room | Intermediate | Feel doors for heat before opening, use CO₂ on live electrics, and never use water |
| Cooking-oil fire | Intermediate | Use wet chemical on class F fires; water causes a fireball |
| Fast-spreading fire: evacuate | Advanced | Don't fight a large fire, warn people who can't hear the alarm, close doors, avoid the lift |
| Night shift: smoke-logged corridor | Advanced | Power failure: stay low under the smoke, follow exit signs, use emergency lighting |

Each scenario can be run in two modes:
- **Guided practice:** on-screen hints and a direction arrow.
- **Assessment:** no hints, and the attempt is scored for the record.

### Simulation features

- **Fire spread.** Every 1 m² cell has its own fuel load, flame intensity and fire class. Fire spreads to combustible neighbours. Closed doors hold it back.
- **Smoke.** A smoke layer forms at the ceiling and descends. It leaks slowly past closed doors and vents through open exits. Standing in it reduces visibility and causes damage; crouching keeps you below it.
- **Extinguishers.** Five types (water, foam, CO₂, dry powder, wet chemical) with realistic ratings for fire classes A, B, E and F.
  - Wrong choices have consequences: water on electrics causes electrocution, and water on oil causes a flare-up.
  - Technique is measured: pulling the pin, aiming at the base of the fire, and sweeping.
- **Colleagues.** NPCs react to the alarm after a realistic delay and find their own route out, avoiding fire. Some can't hear the alarm (headphones, washroom) and have to be warned in person. Anyone left behind is reported at the roll call.
- **Doors.** You can feel a door for heat before opening it. Opening a hot door causes a burst of flame and smoke. Closing doors behind you is rewarded.
- **Signage and equipment.** Exit signs point along the real routes to the assembly point. The building also has call points, extinguisher signs and wall-mounted evacuation plans (also viewable in-game with `M`).
- **Realistic people and furniture.** Colleagues are rigged, motion-captured 3D people. They sit at their desks working, look around when the alarm sounds, stand up and walk out. The office is furnished with scanned real-world chairs, sofas, bookcases and drawer units. If the model files can't be loaded, the simulator falls back to simple shapes.
- **Sound.** The alarm sounder, flames, extinguisher discharge, coughing and doors are all synthesised in the browser, with no audio files.

## Assessment and reporting

Each attempt is scored out of 100, with 20 points in each of these areas:

1. **Raised the alarm.** Scored on speed.
2. **Fight-or-flight decision.**
3. **Extinguisher selection and technique** (fight scenarios), or **moving safely through smoke and heat** (evacuation scenarios).
4. **Evacuation and reporting.** Covers reaching the assembly point and calling the emergency services.
5. **Colleagues and building.** Covers who got out, who you warned, and doors closed behind you.

Mistakes deduct points. **Critical errors** mean the attempt fails whatever the score, for example water on an electrical fire or being overcome by smoke. The pass mark is configurable (70% by default).

The report includes a full timeline of what the trainee did, a "what to do differently" list, and the status of each colleague. Passed attempts produce a printable certificate showing the organisation's name.

**Training records** keep every attempt in the browser and can be copied as CSV for an HR system or LMS.

## Controls

| Key | Action |
|---|---|
| `W A S D` / arrows | Move / turn |
| Mouse | Look around (click the view to capture the mouse) |
| `Shift` | Hurry |
| `E` | Use, pick up, open/close, or warn a person |
| `Q` | Feel a door for heat |
| `C` | Crouch (stay under smoke) |
| `R` | Pull the extinguisher pin |
| Left mouse / `Space` | Discharge the extinguisher (hold) |
| `G` | Put the extinguisher down |
| `P` | Phone the emergency services |
| `M` | Evacuation plan |
| `F` | Torch |
| `Esc` | Pause |

If the browser blocks mouse capture (for example in some embedded frames), drag with the mouse to look around, and hold the right mouse button or `Space` to discharge.

## Running it

It's a static site with no build step. Serve the folder with any web server:

```bash
python3 -m http.server 8080
```

Then open http://localhost:8080.

Three.js 0.170 is loaded from the jsDelivr CDN through the import map in `index.html`. For offline or air-gapped sites, download the `three` package and point the import map's `three` and `three/addons/` entries at the local copies (FireReady uses `RoomEnvironment`, `GLTFLoader`, `SkeletonUtils` and the meshopt decoder from the addons).

Opening `index.html` directly from disk (`file://`) won't work, because browsers block ES modules there.

## Modelling a client's own building

Charging a setup fee to rebuild a client's real premises is where the selling value is. The whole floor is defined in [`src/building.js`](src/building.js):

- `MAP` is an ASCII plan where one character is 1 m × 1 m. The legend is at the top of the file: walls, doors, fire exits, desks, cabinets, kitchen, server racks, lift and assembly point.
- `ZONES` names each area and sets its floor finish and fire class. The zone names appear in the HUD and the reports.
- `FIXTURES` places the call points, the extinguishers (with their type), the hanging exit signs and the evacuation-plan posters. Exit-sign arrows are calculated automatically from the real routes.

Scenarios live in [`src/scenarios.js`](src/scenarios.js). Each one defines:
- the start position,
- where the fire starts and how fast it grows,
- which extinguishers are correct,
- which doors start open or closed,
- the colleagues, including which of them can't hear the alarm.

Settings (in-app) cover the organisation name for certificates, the emergency number (default 1122), the pass mark, mouse sensitivity, volume and graphics quality.

## Project layout

```
index.html          UI shell: menus, HUD, report and certificate styles
src/main.js         game loop, interactions, assessment wiring
src/building.js     floor plan, zones, fixtures  ← edit to model a new site
src/scenarios.js    training scenarios          ← edit to add exercises
src/fire.js         fire & smoke simulation (grid based)
src/fx.js           flames, embers, smoke layer, extinguisher spray
src/world.js        3D construction of the building, doors, signage
src/agents.js       route finding + colleagues (NPCs), walk and sit animation
src/models.js       loads the 3D people, motion clips and furniture
src/asset-map.js    optional: serve the asset files from another URL (e.g. a CDN)
src/player.js       first-person movement and collisions
src/equipment.js    extinguisher types and fire-class ratings
src/scoring.js      scoring rubric and report data
src/audio.js        synthesised sound
src/ui.js           menus, records, report, certificate
assets/people/      rigged 3D people (Microsoft Rocketbox, MIT)
assets/motions/     motion-capture clips (Microsoft Rocketbox, MIT)
assets/furniture/   scanned furniture (Amazon Berkeley Objects, CC BY 4.0)
assets/CREDITS.md   asset credits and licences
```

## 3D asset credits

The people and motion clips are from the Microsoft Rocketbox Avatar Library (Copyright (c) 2020 Microsoft, MIT License; Gonzalez-Franco et al. 2020). The furniture models are by Amazon.com from the Amazon Berkeley Objects dataset (CC BY 4.0). Full details, the changes made, and the licence texts are in [`assets/CREDITS.md`](assets/CREDITS.md). Keep that folder's licence files with any copy you deploy. The assets add about 17 MB, loaded once when the app opens.

## Notes

- This is a training aid that supports, not replaces, practical fire-safety training, fire drills and each site's own fire procedure. The guidance follows widely used practice: raise the alarm, P.A.S.S., don't use lifts, close doors, and stay low in smoke.
- Extinguisher colour bands follow the European BS EN 3 convention. Other countries use different colours.
- Records are stored in the browser (`localStorage`). To manage records centrally across many PCs, add a small backend or LMS integration (for example SCORM or xAPI). This is a natural paid add-on.
