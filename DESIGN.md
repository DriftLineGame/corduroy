# Corduroy: design notes

Read this first if you are picking the project up in a new session. The brief is `ski-hill-sim-build-prompt.md`.

## Status

Chunk 1 (v1.0) and Chunk 2 (v2.0) are built. v2.1 to v2.5 answer the owner's first iPad test: collisions, ground contact, snow pushing, real sound and a to-do list. The owner approved the look on December 31, 2026.
`main` holds the approved build, which is also the public one. Work in progress stays on branches until the owner approves it.
Both were built in one unattended night session, with the owner's permission to skip the stops for that session only.
v2.6 to v2.9 fix the owner's later bug reports: a bouncing plow, missing ground, tires that dug, stiff snow, a slow truck and an awkward snowcat.
Chunk 3 (v3.0) is live: skis, snowboard and walking. The owner then said the game kept crashing, and that skiing is a side quest, not the main game. v3.1 (live) cuts graphics memory by a third.
Chunks 4 to 10 and both expansions (the terrain park and the second mountain) are built as v12.0, at the owner's request to make the whole game without stopping. The version number follows the chunk number. The owner played v12.0 on an iPad ("so fun", 30 fps).
v12.1 to v13.0 answer that test: tippy trucks, walking in and out of machines, thicker plowing, jump shaping, in-game help, a trailer, new lift models, a roped line and a ticket booth. v13.1 to v13.5 answer the next one: soft snow spray again, a snowmobile for every mountain, one-button machine swapping, less graphics work and a clean blade edge. v13.6 fixes a fault that stopped the game after a long time grooming, and is the public build.
v13.7 to v14.1 (live) bring proper towing, no detail popping in, lifelike and varied guests, rare wild weather, and nothing sinking into the snow.
v15.0 is the overnight build and the public one. Its plan, log and critique scores are in `NIGHT-PLAN.md`, and its pictures in `docs/night-build`.
**v15.1 to v18.0 answer the owner's v15.0 test and are on the branch, not public yet**: smooth snow, grip, new people, falls, opening hours, weather that fits the temperature, more money, a bus, a bigger lot, new machines, a lodge with a food court, and a designer for jumps and parks. Pictures are in `docs/v16`.

## 3D tools and asset sources (checked in this environment)

| Source | Usable? | Notes |
|---|---|---|
| Blender 4.5.9 LTS, no window, driven by Python | **Yes** | From `download.blender.org`. Modelling, cloth, rigging, Cycles baking (CPU only) and GLB export all work |
| Blender Studio "Human Base Meshes" bundle v1.4.1 | **Yes** | CC0 (checked in the file's own asset data). Real anatomical male and female bodies, used under the riders' clothes |
| three.js 0.188.0 with `WebGPURenderer` and TSL | **Yes** | Pinned. Both WebGPU and the WebGL 2 fallback run here, but only on a software renderer |
| Poly Haven | **No** | The catalogue API answers, but the files are on `dl.polyhaven.org`, which this environment blocks |
| ambientCG | **No** | The site answers, but downloads redirect to `acg-download.struffelproductions.com`, which is blocked |
| Motion capture libraries | Not used | None reachable that I could verify the licence of |

**Choice:** Blender scripts for every important model, with materials baked to textures (base colour, normal, roughness, metal, AO).
Textures are made by our own scripts, so nothing depends on the blocked sites. The CC0 human meshes give the riders real proportions.
Nothing important falls back to basic Three.js shapes.

**Would help later:** allowing `dl.polyhaven.org` in the environment's network settings (scanned bark, rock and wood textures).

## Swapping a model

1. Models are made by `tools/blender/*.py` and written as GLB files. `node tools/pack-models.mjs` compresses them into `public/models`.
2. To use a different model, replace the GLB and keep the names of its moving parts (tracks, wheels, blade, tiller, wipers, needles, lamps).
3. Everything that knows those names is in one file per machine: `src/vehicles/snowcatmodel.ts` and `truckmodel.ts`. Both follow `MachineView` in `view.ts`.
4. Physics never reads the model. Sizes are in `src/sim/machines.ts`, so a new look cannot change how a machine drives.

Models face +Z, and their +X is the machine's **left**.

## File layout

| Folder | What is in it |
|---|---|
| `src/world` | Terrain, layout (buildings, runs, parking), forest, snow grid, run grades, lift line. No drawing |
| `src/sim` | Rigid body, tracks and wheels, blade, plow, tiller, the two machines, skier, snowboarder and walker (`skier.ts`), test autopilot. No drawing |
| `src/resort` | The business and the living hill: weather, snow and melt, guests, reviews, money, crew, garage, events, terrain park. No drawing, so tests can play whole winters |
| `src/render` | Quality presets, pipeline, sky, snow surface, tool marks, trees, shadows, spray, materials |
| `src/vehicles` | Links each machine's physics to its model: moving parts, cab glass, wipers, gauges, lamps |
| `src/game` | The game itself (`game.ts`), base area, clock, cameras, saves, settings, benchmark, title scene |
| `src/ui`, `src/input`, `src/audio` | Menus and HUD, controller and keyboard, recorded and synthesized sound |
| `tests` | `npm test` |
| `tools/play` | Scripts that play the real game through a simulated PS4 controller |

## Decisions

- **Snow** has two layers. A grid of 2 m cells holds depth, density, quality, direction, ice and bumps for the whole hill. Where a machine has worked, 25 cm cells (`finesnow.ts`) add the exact shape: heaps, rows, ruts and scraped ground. Physics, drawing and saves all use the sum of both, so wheels rest on what you see.
- **Close-up snow has a limit** of 1,600 tiles of 8 m, about one well groomed run. Past it the oldest far tiles are folded into the grid, 24 at a time. Folding for that must never make a tile: up to v13.5 it could, and the game stopped with "Maximum call stack size exceeded". `mend` in `snow.ts` takes out the false tower of snow that left in saves.
- **Snow mass is conserved.** Moving snow moves kilograms. Old fine tiles fold back into the grid without the surface jumping.
- **Pushing** (`Blade` in `tools.ts`) works in a small moving window: cut what is above the edge, put it in front of the face, then let it slump with the blade as a wall. Snow gets past only round the ends, or over the top once the heap is that high. `snowKind(temp)` decides wet or dry.
- **The truck's push is eased.** With real numbers it stalled in half a metre of heavy snow, so its load drag is under half of what it should be.
- **Physics** runs in steps of 1/120 s at most, whatever the frame rate. Snow work happens per distance travelled, so grooming does not depend on frame rate either. Parked machines sleep.
- **The snowcat's blade levels itself.** At its normal setting it skims humps and never takes the bed too thin for a good groom. Lowering it with the D-pad digs.
- **A clean pass** is 90 m in a row that is straight, slow enough and overlaps the last pass.
- **Lights** come on at dusk and go off at sunrise by themselves. The quick wheel overrides that until the next change.
- **Anti-aliasing on High is MSAA**, not the TAA in the brief. TAA was not tried, so compare the two on the iPad if fine lines shimmer.
- **See-through materials** must blend into the normals target (`setBlendMode` in `pipeline.ts`), or they leave dark squares.
- **Machine sounds** are CC0 recordings (`public/audio`, 1.1 MB), made into steady loops by `tools/sound/build.py` and mixed in `src/audio/sound.ts`: idle, load and high layers per engine, plus tracks or tires, hydraulics and snow. Wind, chimes and menu sounds are still synthesized. OpenGameArt blocks AI tools and Freesound blocks automated search, so find sounds by web search and check each page's licence. Browsers only allow it after a tap, click or key. A controller press may not count, so the game asks for one tap if needed.
- **Saves** are packed in a worker (`pack.worker.ts`). Save version is 8, and old versions step up through `MIGRATE` in `save.ts`.
- **The to-do list** is `src/game/jobs.ts`. Add a job there when a chunk adds something to do, and take its line out of `LATER`. Finished jobs stay finished.
- **Frame rate** is never limited by the game. `perf.ts` shrinks the picture when frames are slow, but if that does not help and frames sit at 33 ms, the device is holding the page to 30, so it aims for 30 at full sharpness.
- **Tires and tracks only press snow.** They never dig (`SnowSurface` in `machines.ts`). A fully raised blade never cuts (`Blade.stowed`), and it is drawn where its edge really is (`Blade.shown`).
- **The rolling wave** on the plow and blade (`render/roll.ts`) is a sheet drawn over the real heap, `SLICES` across. A smoothing pass keeps heaps flowing.
- **The snowcat gets help steering**, a turning force like the counter-rotating tracks of a real one.
- **`render/guard.ts`** checks that the ground really drew, builds it again if not, and restarts after a graphics reset.
- **Three people**, on foot, skis and snowboard, each with their own place on the hill, as the brief says: each one stays where you left it. The skier and snowboarder start at the top of Lantern and the walker at the garage.
- **Skiing feel** is all in `skier.ts`. `feel()` turns the snow grid and temperature into grip and drag; `GEAR` holds the numbers for skis and board. Snow is felt at the tips, and untouched powder is ridden at one depth, so skis do not climb out of their own trench.
- **Figures are posed, not played back.** `rider.ts` solves arms and legs every frame from a `Pose`; `folk.ts` fills the pose from the simulation and lays the body on the snow. The jacket takes its bone weights only from skin that faces the same way (`tools/blender/rider.py`), or the hem sticks to the arms.
- **First person** hides the head and collar and sits a little ahead of the face. A fall pulls the camera out, then back in.
- **Back to the top** on the quick wheel goes to the top of the nearest run. It costs 10 minutes of game time.
- **The resort** (`resort.ts`) moves only in steps of three minutes, so skipping a night and playing through it run the same code. Weather comes from the seed. There is one snow grid, and guests, advice and crew all read and change it. All money goes through `Ledger.put`.
- **Reviews** are written only from causes a guest really felt (`feel()` and `SAY` in `guests.ts`), with the run and place.
- **Machines are data** (`MODEL` in `data.ts`). `Hill.match()` makes or removes the real machines to fit `resort.s.rigs`.
- **`hill.ts`** joins the resort to the world: weather to sky, gear, the lift, Triangle, carrying things and crew machines. `life.ts` moves the visible guests and cars. Their number depends on the graphics preset, never on the money.
- **Guests are baked** into textures of poses (`crowd.ts`), so a hundred cost a few draw calls. Bodies come from `tools/crowd.mjs`, and hats, hair, packs and carried skis from `tools/blender/extras.py`. Each guest's look follows from one number. Only those in view are drawn.
- **Rare weather** (`WILD` and `addWild` in `weather.ts`) is laid over the ordinary days with its own random numbers, so every other day stays as it was. One or two a winter, never in the first 24 days. A winter already under way when the feature arrived gets it from five days ahead (`wildFrom`). `npm test` keeps it honest, and over 16 automatic winters it took about 7% off the profit on Normal and closed nobody.
- **Loose things stand on the snow.** `BaseArea.seat` keeps racks and tables on top, and `Machine.lifted` moves a parked, sleeping machine with the snow under it. Anything new that is not fixed to the ground needs the same.
- **Balance** was set with `npm run winters`, 50 winters a level with a sensible automatic player. On Normal the first winter ended with about $80,000 to $190,000 and no hill lost. On Hard 2 hills of 10 went under in the first winter. Doing nothing loses money on Normal and Hard.
- **Skiing is a side activity**: its jobs are all marked extra.
- **The second mountain** (`PEAK` in `layout.ts`) is always in the terrain. Buying it cuts its runs and makes a second `BaseArea` with only a lift.
- **Designs** (`park.ts`): everything in a park is a kind plus its measures (`Dims`), and `spec()` works out the rest: price, snow, height along the way, how hard it is. `PRESETS` are ready-made designs and `LINES` whole parks. `fit` keeps any design inside what the 2 m snow grid can hold, and is run on every loaded save. `render/built.ts` makes the steel for any size and the see-through outline of a pile. `ui/designer.ts` is the screen. Features saved before v18 have no measures and keep their old shape.
- **The terrain park** (`park.ts`): a jump is only a marked place, and `shapeOf` compares the snow that is really there with the shape it should be. `shape` moves snow from beside it and makes none. Skiers leave the snow when the ground curves away faster than they fall (`free` and `reach` in `skier.ts`).
- **Parked machines** are drawn as one merged copy a few steps away (`shell.ts`). Nine machines in one view went from 592 draw calls to 235.
- **Bake loose things apart.** Models that share one file stand on the same spot, and shaded each other black until `bake(..., apart=True)`.
- **Textures** are packed as KTX2, which stays compressed on the graphics chip. `pack-models.mjs` needs `toktx` (set `TOKTX`).
- **After a crash** `blackbox.ts` offers the autosave and lists what happened at the bottom of Settings.
- **The headlamp** borrows one of the machine lamps, so no shaders are rebuilt.

- **The trailer** (`sim/trailer.ts`) follows the ball on its truck and has no rigid body of its own. Its weight is taken out of the truck's change of speed. `game/haul.ts` hitches, loads and pins what is on the deck; loaded machines are skipped by the physics.
- **Lift ends** share one file, `world/liftside.ts`: where people get on and off, the roped line, the booth windows, signs and fences. Drawing, collisions, guests and tests all read it. The rope is level for `LEVEL` metres at each end, the terrain is flat there, and `Hill.pads` keeps the snow `PAD_SNOW` deep so seats meet people at knee height.
- **Signs, nets and rope posts** are one mesh (`game/liftside.ts`) whose pieces stand on whatever snow is there.
- **L1 and R1 swap machines and L3 changes gear**, from anywhere (`cycle` and `gear` in `game.ts`). A stick click while steering at speed is ignored, as it is nearly always an accident.
- **Each mountain's own snowmobile** (`GIFT` in `resort.ts`) takes no garage place and cannot be sold, by the player or the bank.
- **Shadows take turns** (`render/shadows.ts`). The near ring is drawn every frame, the middle one every second and the far one every third, sooner if the view turns or jumps. Parts cast rough copies, so add one (`rough` in `casters.ts`) for anything with more than a few hundred triangles.
- **Trees** are drawn nearest first and only where the camera looks. Distant ones are cards cut to each tree's outline, measured from the picture when the game loads (`outline.ts`). Trees and their shadows are the biggest cost in the game, so start there when looking for speed.
- **Snow spray** is a sheet of four painted puffs (`puffTex`), one picture read each. Patterns made from sine waves showed as a grid on a sharp screen.
- **The snow's edge at a blade** is straight because the nearest points of the snow mesh move onto the blade (`terrainmesh.ts`), and the smallest triangles follow it.
- **Help** is `ui/help.ts`. `topicHere` picks the page from what is close by. Add a topic when something new needs explaining.
- **Shaping a jump** (`shape` in `park.ts`) finds how much of the snow beside it to use, then levels the rest. An older version balanced weight instead of height and got stuck near 88% in deep snow.
- **The snow shader is at its limit** of 16 textures on High. One more and the ground vanishes on WebGPU, while WebGL shows nothing wrong. Put new data in a spare channel, as the slope map does.

- **The snowcat on slopes:** each road wheel has its own spring (`travel`), the belts bend over what they touch, and a last net (`machines.ts`) lifts a hull the snow has come through. The blade tilts and the tiller floats to the snow under them.
- **Solids** are measured from the models. `Machine.solids`, trunks and furniture all go through `Obstacles`. Settings > Picture has a view that draws them, and `tools/play/shapes.cjs` compares them with the picture.
- **The plow's load is capped** at a little over its own height (the spill step in `Blade.work`). The rest lands in rows beside it, so weight is kept.
- **Warm-up** (`showAll` in `game.ts`) draws everything once while loading, hidden things too. Anything that hides itself every frame must stay visible while `warming` is set, or its shader is built in the middle of play. It makes loading longer: about 27 s here against 16 s before, on a software renderer.
- **Modes:** Career, Free Play (any weather, no bills) and Challenges (`challenges.ts`, never saved as hills; medals live apart in `corduroy.medals`). The slalom holds you at the gate until you push off.
- **Paid jobs** are `resort/contracts.ts`: what is offered depends on the weather and what you own. The county lends a loader for drifts.
- **The blowers** (`sim/blower.ts`) feed snow to a fan and throw it where the chute points, as far as `reach` says. None is made or lost. `BLOWERS` holds the numbers for both sizes; the big one shares the loader's model, scaled and repainted.
- **The bus** (`game/shuttle.ts`) follows `ROUTE`. People appear only at its doors or beside a parked car (`come` in `life.ts`), and leave the same way. How many come is still the resort's business.
- **The lot grows** by `ANNEX` in `layout.ts`. `LOTS` lists what is paved now, and `resort/lot.ts` levels the ground. Never change how the forest is made: trees on new ground are only cut.
- **The quad** (`Quad` in `machines.ts`) balances with the rider's weight, and eases the gas when it spins. **The forklift** steers with its back wheels. Its forks pass into walls marked `pallet`.
- **The lodge inside** (`game/hall.ts`) is its own scene, drawn instead of the mountain, so neither costs the other anything. `world/hallplan.ts` holds the plan that the model (`tools/blender/hall.py`), the walls and the people all share. Its light is baked: lamps, daylight and fire are the three channels of one picture, and each is turned up or down live. The room stands where the lodge does, so the map never jumps. A save made inside starts on the porch.
- **The food court** (`resort/food.ts`) keeps the menu, prices, stock and orders. Guests who eat use up portions, and every sale goes through the ledger. `sim/pallet.ts` decides when the forks may pass into a pallet, lift it and set it down.
- **Rounds** (`rounds.ts`) time a run or the lot from under 25% to done, and keep personal bests in `corduroy.bests`. `nextLane` picks the next stripe from the snow grid itself.
- **Hints** (`tips.ts`) wait until a trouble has lasted. Add one there, never as a pop-up on a timer.
- **The living mountain** is `render/living.ts`: smoke, falling snow and ridge plumes are `Spray`s, and the ravens are one draw.
- **Photo mode** (`photo.ts`) only changes the picture. The blur needs extra graphics memory, so it is built when focus is first used and freed on leaving.
- **Sleeves and glove cuffs** hang on the forearm (`cuffs` and `tuck` in `rider.ts`). Left on the hand they tear.
- **The sky** holds real star positions, turned by date and time for 49.7° north, and a moon worked out from the date.
- **The logo** is drawn by `ui/logo.ts` and nowhere else, so the title, loading screen and photos always match.

## Testing

| Command | What it checks |
|---|---|
| `npm test` | Snow, blade, plow, grading, physics, driving feel, snow grip, jumps, falls, collisions, ground contact, pushing, reset, cameras, saves, migration, clock, to-do list, picture scaling |
| `node tools/play/chunk2.cjs drive`, `groom` or `sound` | Driving and tools by controller; groom the green run, save, load, reload, export, import; sound levels, gaps and how different the machines are |
| `node tools/play/ride.cjs OUT foot`, `ski`, `air`, `save` or `sound` | Walking, skiing and riding by controller; jumps, falls and cameras; saves and switching; how each kind of snow sounds |
| `node tools/play/poses.cjs OUT "name|skier|{lean:.5}"` | Close-ups of any pose, on the look-test page |
| `npm run winters -- normal 1 5 3` | Plays whole winters automatically: level, first seed, hills, winters each. Prints money, guests and stars |
| `node tools/play/lodge.cjs OUT inside` or `pallet`, `node tools/play/park.cjs OUT design`, `change` or `line` | The food court and the forklift job; designing, placing, shaping and skiing a park |
| `node tools/play/day.cjs open`, `crew`, `year`, `peak` or `park` | Running the hill by controller: snowmaking, opening, guests, faults, crew, garage, seasons, the second mountain, the park |
| `node tools/play/haul.cjs OUT load` or `tow` | The trailer: hitch, load, tow, save, unload, and the help page |
| `node tools/play/guests.cjs OUT base` or `top` | Guests buy tickets, walk the line and sit down; seat height; pictures of both ends of the lift |
| `node tools/play/wild.cjs OUT [kinds] [pages]` | Pictures of each kind of rare weather, lightning, the forecast and the choice to stay closed |
| `node tools/play/tow.cjs OUT truck` (or `cat`, `sled`, `foot`, `car`, `hurt`, `skis`) | Hitching and towing everything that can be towed |
| `node tools/play/limits.cjs OUT high day` | WebGPU errors and textures per shader. Run it for `medium` and `high`, `day` and `night`, after touching any material |
| `node tools/play/long.cjs` | A hill groomed for hours: full close-up snow, more grooming on top, saving, and mending a hurt save |
| `node tools/play/soak.cjs 1 40` | 40 minutes of random play, faster than real time: faults, bad numbers and leaks |
| `node tools/play/heal.cjs OUT once` | The game repairs a missing ground |
| `node tools/play/challenge.cjs OUT slalom` (or any challenge) | A timed challenge from menu to medal |
| `node tools/play/free.cjs OUT`, `options.cjs OUT`, `photo.cjs OUT` | Free Play; every new setting; photo mode |
| `node tools/play/first20.cjs OUT high 20` | A new player's first evening by controller, with numbered pictures |
| `node tools/play/days.cjs 8`, `hitch.cjs`, `shapes.cjs` | Several days with saves and memory; shaders built mid-play; solid shapes against the picture |
| `node tools/play/resume.cjs` | Keyboard, changing graphics preset mid-game, autosave recovery |
| `node tools/play/menus.cjs OUT 1` or `2` | Every menu by controller, controller lost and found |
| `node tools/play/look.cjs OUT "name:js" high 960x540 [webgpu]` | Screenshots of any situation |
| `URL=http://.../ node tools/play/smoke.cjs [webgpu]` | A built copy: loads, plays, saves, asks no other site for anything |

The `tools/play` scripts need `npm run dev` running, except `smoke.cjs`, which takes the address of a built copy. `?test` in the address exposes `window.game`, `?webgl` forces WebGL 2, `?lite` stops drawing.
The Chromium switches for WebGPU without a graphics card are in `tools/play/pad.cjs`.

## Publishing

`.github/workflows/pages.yml` tests and builds every pull request to `main`. Every push to `main` is also published to GitHub Pages at `/corduroy/`.
Settings > Pages > Source must be set to "GitHub Actions" once. Merging to `main` replaces the public build, so merge only what the owner has approved.
Paths in the build are relative (`base: './'`), so it works from any folder. To check one, use `smoke.cjs` above.

## Known issues

- **Never run on real graphics hardware.** Frame rates here come from a software renderer and say nothing about the iPad.
- Sound has only been measured, never heard.
- On first person on the snowboard, the board is out of view unless you look down.
- From the snowcat's cab the blade hides most of the snow it pushes. The heap shows best in the chase and orbit views.
- Loading takes longer than in v14.1, because shaders are prepared up front. Not measured on a real device.
- The snowcat is too big for the trailer.
