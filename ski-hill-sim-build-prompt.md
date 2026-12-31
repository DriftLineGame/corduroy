# Build prompt: "Corduroy", a 3D ski hill operations sim

*Corduroy is what skiers call freshly groomed snow.*

You are building a 3D simulation game with me, in chunks. Read this whole document, then start with the **look test in Chunk 1**. At the end of the look test and of every chunk, stop and give me a short list of things to test. Don't continue until I say so.

**Two priorities above everything else:** a core game that works properly, and 3D models and rendering that look excellent. Extras wait until both are true.

This document is meant to leave little to guess. Where it gives a number, start with that number and tune it through testing. Where it says nothing, choose the simplest option that fits section 1 and list your choice when you hand over the chunk.

---

## 1. What this game is

I take over a small, run-down ski hill on Vancouver Island. The gear is old, the lift is basic and breaks now and then, two of the three runs are overgrown, and there's a bank loan. I do every job myself, slowly earn money, buy better gear, hire crew and grow it into a real resort.

**What must be the most fun, in this order:**

1. **Driving and grooming.** Heavy machines, perfect stripes, digging out after a storm.
2. **Growing the resort.** Clearing forest, new runs, better lifts, a second peak.
3. **Skiing and riding.** Carving, tricks and crashes on runs I made myself.

The business side supports those three. It creates pressure and reasons to act, but it should never feel like a spreadsheet.

**The mood:** calm and cozy most of the time, with quiet mornings, soft light and satisfying work. Then real stress: a blizzard burying everything, a warm spell melting the runs, a loan payment due with not enough cash. The contrast is the point, so the calm must feel calm and the storms must feel dangerous.

**Rules that settle design arguments**

- If I can see it, it's real. Snow depth, stripes, parked cars and lights come from the simulation, not decoration.
- Every job can be done by me or by paid crew.
- Always show me *why*. A bad review, a breakdown or an empty lot must have a cause I can see and fix.
- **Nights need choices.** There's rarely time for everything before opening. Groom the black run, make snow while it's cold, or plow early? Balance job lengths so I have to choose, and so two nights rarely feel the same.
- A smaller feature that works beats a bigger one that half works. No buttons that do nothing.

### Moments the game must deliver

- Dawn, alone, driving the last pass of a run and looking back at perfect corduroy.
- Being first down that run on skis before anyone arrives.
- Headlights in a whiteout, with the lot disappearing as fast as I plow it.
- Watching guests ski a run that was forest a week ago.
- Finally replacing the machine that kept breaking down, and feeling how much better the new one is.

---

## 2. A new game and the long goal

### How it starts

- **Date:** December 1, before opening. **Cash:** $60,000. **Loan:** $180,000 at 6% a year, paid $2,500 a week. (Normal difficulty.)
- **Rating:** 1.5 stars, about 40 guests on a good first day.
- **What I own:** an old narrow snowcat, an old 4x4 with a plow, one old portable snow gun, one hydrant beside the green run, skis, a snowboard, a small garage and an old double chair.
- **Runs:** the green run is usable but thin on snow. The blue and black runs are overgrown with brush and small trees and must be cleared before opening.
- **Nothing is broken at the start.** The lift works but stops for repairs now and then until I maintain or replace it.

### First hour (this is the tutorial)

Teach through real tasks with short prompts, never long text. I can skip it.

1. Walk out of the garage and look at the hill.
2. Set up the old snow gun on a thin patch of the green run and make snow on a cold night.
3. Drive the snowcat, spread the new snow and groom the green run. Then ski it.
4. Plow the lot, set a ticket price, open.
5. Fix the first lift stoppage.
6. Read the first daily report and reviews.
7. Rent a mulcher and clear the blue run.

### What keeps me playing

- **Sandbox:** no ending. I can play as many winters as I like.
- **Star rating, 1 to 5:** built from guest reviews. Stars bring more guests. **Stars never lock purchases. Money is the only requirement to buy anything.**
- **Season goals:** each winter offers three goals I pick from a short list (for example "finish at 3 stars", "open a new run", "pay down $40,000"). Rewards are cash or a reputation boost.
- **Events:** see section 3.

### The season

**Every winter is different, and I don't know in advance how it will go.** A typical winter is about **120 days** starting December 1, which is about 40 real hours at the Minecraft-style speed. Weather can make it as short as about 80 days or as long as about 150.

**Each winter has three parts:**

1. **Warm start.** Little natural snow, mild days and a few cold nights. I use snowmaking to build enough base to open the first run. Usually 1 to 3 weeks.
2. **Main winter.** It could bring huge storms, long dry cold spells, rain, or a bit of everything.
3. **Spring.** Warmer days, slush and shrinking coverage. Good snow left from winter keeps me open longer.

**How a winter is chosen:** when it begins, secretly roll these values and save them with the game:

- How warm the start is and how long it lasts
- Total snowfall, from very poor to record-breaking
- How often big storms, rain and warm spells come
- When spring arrives

Examples: a **snow drought** (cold but dry, so guns do the work), a **monster winter** (constant digging out, season runs long), a **warm wet winter** (rain and thaws, season cut short), a **late starter** (slow December, great February), or an **ordinary winter**.

- Before opening, show a **long-range outlook** with a vague hint ("Leaning warm and wet, low confidence"). It's sometimes wrong.
- **I decide when to open and when to close.** The hill must close when no run can stay open, or on about day 150. My snowmaking, grooming and base depth should really change how long I last.
- **Keep it fair:** the first winter is always close to ordinary, and the green run starts with a thin but skiable patch for the tutorial. On Relaxed and Normal, never give two terrible winters in a row. A bad winter should be survivable with good decisions.
- Loan payments are only due while it's winter, so a short season never adds a surprise bill over summer.
- At closing, show a season report with the winter's type revealed, then a **summer skip of about 15 seconds** where the snow melts, the hill turns green and winter returns. No summer gameplay. It should feel like it's always winter.
- Buildings, machines, cleared land and money carry over. Snow doesn't.

---

## 3. Core systems

### The mountain

- **Loosely inspired by Mount Washington on Vancouver Island:** huge wet coastal snowfalls, storms off the ocean, fog, trees buried in snow, a small base area, and views over the ocean and islands on one side and rugged alpine peaks on the other.
- It's a fictional mountain with its own name and layout. Don't use the real name, trail names, logos or map.
- **Map:** about 2.2 km x 2.2 km. The second peak is visible from the start but undeveloped.
- **First lift:** about 180 m of vertical. Starting runs:

| Run | Length | Width | Average grade | At the start |
|---|---|---|---|---|
| Green | about 900 m, winding | 24 m | 20% | Usable |
| Blue | about 620 m | 24 m | 30% | Overgrown |
| Black | about 440 m | 20 m | 45% | Overgrown |

- **Base area:** garage, workshop bay, ticket hut, small lodge, parking lot for about 60 cars, access road, lift station.
- Only the garage can be entered. Other buildings are exteriors.

### Snow (the heart of the game)

- **Snow grid** in typed arrays at about 2 m per cell. Each cell stores depth, density, groomed quality (0 to 1), groom direction, ice and bumps.
- The grid is the source of truth. Physics, visuals, reviews, coverage maps and crew jobs all read it.
- **Close-up detail:** a scrolling high-resolution region around the player shows tracks, corduroy ridges, ski lines and blade berms, fading into grid data farther away.
- Snowfall adds depth, wind moves it, warmth melts and compacts it, freeze after thaw makes ice, skiers create wear and bumps.
- **Minimum depth to open a run:** 30 cm average, with no bare patches wider than 3 m.
- Update in slices across frames, or in a worker. It must never cause a hitch.

### Time

- Clock speeds: **1:1**, **12x** (2-hour day), **72x** (20-minute day, like Minecraft) and **288x** (5-minute day). Also "skip to opening" and "skip to closing".
- **Time speed never changes how vehicles or skis move.** Player physics is always real time. Only the clock, weather, crew jobs and guest schedules scale.
- Lift chairs and visible guests also move at natural speed at every clock setting. They're a visual sample of the simulated crowd.
- A setting, on by default, drops the clock to 12x while I'm operating a machine, so grooming doesn't eat the whole night.
- Skipping time must give about the same results as playing through it.
- **Normal hours:** open 9:00 to 15:30. With lights, an evening session from 16:00 to 21:00.

### Weather and climate

- Clear, cloudy, flurries, snowfall, blizzard, fog, rain and thaw, with simulated temperature, wind and humidity.
- A five-day forecast that's less certain further out.
- **Blizzards** are the main drama. A warning comes 1 to 2 days ahead. They cut visibility, bury the lot and road, put the lift on wind hold, and can drop 40 to 90 cm. The day after a well-handled storm is a powder day with a big crowd.
- **Dry spells** bring cold, clear days with no new snow. Runs wear down to ice, and guns and careful grooming keep them open.
- **Warm spells** melt thin runs, turn snow to slush, then freeze it to ice.
- **Climate change:** each winter averages slightly warmer (start with 0.15 °C a year, capped at +1.5 °C). It tilts the winter rolls toward warm starts, rain and short seasons, but a monster winter can still happen. This makes snowmaking matter more over time. It's a realism switch.

### Switching between things: R1 and L1

- R1 and L1 cycle through everything I can control: **on foot, skis, snowboard, then each machine I own or rent.**
- Each one stays where I left it. Switching moves the camera there with a quick fade. A parked machine sets its brake by itself.
- If crew are using a machine, show it as busy with the time left and skip past it.
- **On foot is one of the slots.** The person starts at the garage. Walking is for the garage computer, placing small gear, and enjoying the view. Keep it simple: walk, run, interact.
- Skis and board can ride the chairlift. Hold Triangle to skip the ride.

### The equipment garage

- A real building I can walk into, with bays where machines should be put away.
- Machines left outside in a storm get buried, need digging out and wear a little faster.
- **The garage computer** is where I buy, sell, rent and return. It's also available read-only on the tablet, so I can browse from anywhere.
- **Buying:** pay, and it arrives in a garage bay the next morning. More bays can be bought.
- **Renting:** choose 1 to 14 days and pay the full fee up front. The due date shows on the HUD the day before.
- **Returning a rental is simple:** park it in the garage, go to the computer, press Return.
  - On time: nothing more to pay.
  - Late: a late fee of 1.5 times the daily rate for each late day.
  - No damage charges and no paperwork.

**Catalogue (starting prices, all in one data file)**

| Item | Buy | Rent per day | What it does |
|---|---|---|---|
| Old snowcat (owned) | - | - | 8 m effective width, about 20 km/h, struggles on the black run |
| Mid-size snowcat | $95,000 | $1,900 | 10 m, faster, more reliable |
| Large winch snowcat | $240,000 | $4,800 | 12 m, about 26 km/h, handles the steepest runs |
| Old 4x4 with plow (owned) | - | - | Slow, narrow plow |
| Heavy plow truck | $38,000 | $760 | Wide plow, tows cars easily |
| Snowmobile with rescue sled | $11,000 | $220 | Fast travel, rescues, tows snow guns |
| Forestry mulcher | $130,000 | $2,600 | Clears brush and trees |
| Old snow gun (owned) | - | - | Small area, slow |
| Portable snow gun | $14,000 | $280 | Makes snow in the area it's aimed at |
| Hydrant and pipe section | $4,000 | - | Water and power supply for guns |
| Light tower | $6,500 | $130 | Lights part of a run |
| Park features (boxes, rails) | $1,500 to $5,000 | - | Terrain park |

### Driving

- **Realistic but forgiving.** Machines have real weight, slide on ice and lose grip on steep slopes, but it's very hard to get stuck for good.
- No permanent rollovers. If I'm stuck, "reset vehicle" puts me back on safe ground for a small cost in game time.
- Each machine must feel different. The old snowcat is loud, slow and a bit loose. The big one feels planted and strong.

### Grooming

- Lower the blade to move and level snow. Run the tiller to leave corduroy.
- Quality depends on speed, depth, temperature and overlap between passes.
- **Make it satisfying:** a clean ridge texture, a change in engine note under load, light rumble if available, and a quiet "clean pass" chime for a straight, well-overlapped pass. A run's groomed percentage and grade (C to S) update live.
- The green run should take about 8 real minutes in the old snowcat and about 4 in the large one. That difference is the upgrade reward.
- Snow that falls on corduroy covers it, so timing matters.

### Skiing and snowboarding

- **Carving:** smooth, weighty and easy to start, with room to get better. Groomed snow is fast and precise, powder floats and slows, ice slides, slush drags.
- **Jumps and tricks:** ollies anywhere, natural lips, and later the terrain park. Spins, flips and grabs, with a small score and clean landings.
- **Crashes:** a tumble with snow spray when I land badly, hit a tree or go too fast. Back up in about 3 seconds. No injuries and no gore.
- **Default view is first person,** with third person one press away (see Cameras).
- Skis are more stable and faster. The snowboard floats better in powder and tricks more easily.

### Cameras

R3 cycles views. Each machine remembers the last view I used. The right stick looks around in every view, and cameras never clip through terrain, trees or the machine.

| Riding | Views, in order |
|---|---|
| Skis and snowboard | **First person (default)**, third-person chase, wide cinematic follow |
| Snowcat | Chase, cab interior, blade view, rear tiller view, free orbit |
| Trucks, snowmobile, mulcher | Chase, cab or handlebar view, tool view, free orbit |
| On foot | Third person, first person |

- **First-person skiing** shows my gloves, poles and ski tips, or the board and my front hand. The view leans gently with the turn, with wind and light camera shake at speed. Include a setting to reduce motion.
- **Third-person skiing** sits low and behind, swings with the carve and pulls back with speed, so I can see the whole body move.
- In a crash, first person pulls out to third person, then returns when I'm up.
- The cab view needs a real interior: seat, controls, working gauges, wipers, and snow on the glass.
- **Photo mode** from the quick wheel: pause, fly the camera, and save a picture.

### Guests, reviews and stars

- Cars arrive, park, and guests buy passes, ride, ski and leave. Simulate up to about 600 on the hill at once as lightweight data and draw only the nearest.
- An unplowed lot fits fewer cars. A blocked road means almost nobody comes.
- **Demand** depends on stars, price, weather, snow, open runs and day of the week.
- **Reviews:** some guests leave a rating and one short sentence, always tied to something that really happened to them ("Hit a bare patch halfway down the blue", "Too dark on the lower part"). Tapping a review shows the place on the map.
- **Stars** are a weighted average of recent reviews. Reviews change stars, and stars change how many people come.
- Rough daily guests on a good day: 40 at 1.5 stars, 120 at 2, 300 at 3, 600 at 4, 1,000 at 5.

- **Regulars:** about six named locals with their own look, habits and favourite run, such as the old skier who's always first in line. They notice what I do and mention it in reviews and short greetings. Losing one should sting, and they come back if things improve.

### Coverage maps and safe opening

This is a key planning tool. On the tablet map, I can turn on:

- **Snow coverage:** depth on every run, with thin and bare spots marked.
- **Snow gun coverage:** the area each gun reaches with its current aim and wind.
- **Light coverage:** how well each part of a run is lit, including dark gaps.

When I'm placing a gun or light, show its coverage live on the ground before I confirm.

**Opening advice:** the game recommends which runs to open and a **guest limit**, based on snow, light, groomed quality and lift capacity. For example: "Snow is thin on the blue. Open the green only and sell up to 120 passes."

I can ignore the advice. If I do, guests run into bare patches, dark sections and crowding, which leads to bad reviews, more falls and fewer visitors later. Say this clearly before I confirm, once, without nagging.

### Snowmaking

- Guns are towed into place by the truck, snowcat or snowmobile, connected to a hydrant, then aimed.
- They need a wet-bulb temperature below about -2 °C and work better as it gets colder. They use water and power.
- They're essential for the warm start of every winter, and matter again in dry spells and before spring. In warm weeks, the few cold nights are precious, so the forecast should make me plan around them.
- Man-made snow is denser and lasts longer than natural snow.
- **Stockpiles:** leave a gun running in one spot on cold nights to build a big pile. Later, push it onto thin spots with the snowcat during a thaw. Piles are real snow in the grid and shrink slowly in warm weather.

### Lift

| Lift | Price | Capacity per hour | Notes |
|---|---|---|---|
| Old double chair (owned) | - | 700 | Stops now and then |
| Fixed quad | $320,000 | 1,800 | Reliable |
| High-speed quad | $900,000 | 2,600 | Fast, sits in wind better |

- Stoppages are usually a quick fix at the lift station: go there, find the fault from a clue, hold Triangle. If ignored, the line grows and reviews suffer.
- Regular maintenance makes stoppages rare.

### Growing the hill

- **New runs:** in a planning view, draw a run's path and width. Show cost, slope and rating (green, blue, black) before I commit. It must connect to a lift at the top and the base or another run at the bottom.
- **Clearing:** I drive the mulcher, or pay crew. Trees really fall and stay gone.
- **Second peak:** a large late-game purchase ($700,000 for the lease and first lift). Steeper, more snow, more wind, open alpine terrain.
- **Night skiing:** buy and place light towers, check the light map, then open an evening session.
- **Terrain park:** pick an area, shape jumps with the snowcat using real snow from the grid, and place boxes and rails. I can ride everything I build. A good park attracts younger guests, and features need reshaping as they wear.

### Crew

- **The work shifts as I grow.** At first I do everything. Then I hire one person and still do most of it. With a full crew, I mostly choose the jobs I enjoy.
- Hire from a small list of people with a name, skill level and pay rate. No daily salary: **I pay per job.**
- **Assign a job:** choose the task (groom this run, plow the lot, make snow here, clear this section, fix this), the person and the machine. Show cost and finish time before I confirm.
- The machine is locked until the job ends. I can't use it.
- When it ends, the snow or land really changes, the person is paid once, the machine is released and I get a short radio message.
- If I'm nearby, I see them working. Far away or at high speed, it runs as numbers with the same result.
- Better skill means faster work and better quality. My own best work should beat an average crew member's.
- Later, I can save a repeating nightly plan ("groom green and blue after closing").
- Handle breakdown mid-job, no money, cancelling, a storm hitting, a rental coming due, and saving and loading mid-job.

### Events

At most one main event at a time, with several quiet days between them.

- **Holiday rushes:** Christmas to New Year, a February long weekend and spring break. Huge crowds that reward preparation.
- **Races and competitions:** prepare a run to a stated standard by a deadline (for example, 95% groomed at grade A, firm snow). Prize money and reputation. Later, park contests too.
- **Rescues and towing:** pull a stuck car off the road with the truck, or bring an injured skier down with the snowmobile sled or on skis. Time matters. Keep it calm and non-graphic.

Declining a race costs nothing. Ignoring a rescue costs reputation.

### Money

- **Income:** passes (I set the price; start at $45 a day), evening passes, rentals and food, event prizes.
- **Costs:** crew jobs, fuel, power, water, repairs, machine rentals, insurance, loan payments.
- Everything goes through one ledger, so the daily report always adds up.
- Money should be tight in the first winter. A payment I can only just make should happen more than once.
- Bills are shown at least 5 days ahead, so trouble is never a surprise.

### Snow insurance and hill history

- **Snow insurance:** an optional one-time payment before the season. If the winter is much shorter or drier than normal, it pays out at closing. Show the price and exact conditions clearly.
- **Hill history:** a page with one entry per winter: a photo, winter type, days open, snowfall, best day, stars and profit. The game picks a good photo, or I choose one from photo mode.

### Difficulty, realism and saves

| | Relaxed | Normal | Hard |
|---|---|---|---|
| Starting cash | $120,000 | $60,000 | $35,000 |
| Guests | Forgiving | Fair | Picky |
| Missed payments | Bank always gives more time | After 3 missed, the bank sells a machine, then resets the loan | After 3 missed, game over |

- **Realism switches,** separate from difficulty: breakdowns, fuel, snowmaking temperature limits, wind holds, climate change, driving assists.
- **Five save slots** in IndexedDB, with name, thumbnail, date, cash, stars and play time. Also autosave.
- **Export and import saves as a file.** Browsers can clear stored data, so this is required.
- Saves carry a version number and migrate forward. An update must never break an old save.

---

## 4. PS4 controller (main input)

Use the Gamepad API with a Bluetooth DualShock 4. Show PlayStation button icons.

| Button | In a vehicle | On skis or board | On foot |
|---|---|---|---|
| R1 / L1 | Next / previous | Same | Same |
| R2 / L2 | Throttle / brake, then reverse | Tuck / brake | Run / unused |
| Left stick | Steer | Carve; spin and flip in the air | Walk |
| Right stick | Camera | Camera | Look |
| Cross | Main tool on or off | Hold and release to jump | Confirm |
| Square | Second tool, attach or detach | Grab in the air | Pick up or place small gear |
| Triangle | Interact | Interact, load the lift | Interact |
| Circle (tap) | Handbrake; back in menus | Hockey stop; back in menus | Back |
| Circle (hold) | Quick wheel: time speed, map, lights, photo mode, reset | Same | Same |
| D-pad up / down | Raise / lower blade | Zoom | Unused |
| D-pad left / right | Angle blade | Unused | Unused |
| R3 | Next camera view | Next camera view (starts in first person) | Next camera view |
| Options | Management tablet and pause | Same | Same |

- Every menu must work fully with the controller, with a clear focus highlight. I should never have to touch the screen.
- Browsers only detect a controller after a button press, so start with a "Press any button" screen.
- Pause and show a message if the controller disconnects.
- Don't rely on the touchpad, PS button or rumble, since support varies. Use rumble if it exists.
- Add keyboard and mouse controls for the laptop. Full touch driving controls aren't needed.

---

## 5. Look, sound and interface

### Art direction

- Low winter sun, long blue shadows, warm windows at dusk, headlights cutting through snowfall, snow-loaded trees, ocean haze in the distance.
- Snow is the hardest material here, so get it right first. It needs visible detail and must never clip to flat white. Use ACES or AgX tone mapping.
- Restrained bloom. Nothing should glow that isn't a light or a sun glint.
- The hill should visibly improve: rusty and faded at the start, cleaner and livelier as I invest.

### 3D models (this matters a lot to me)

The machines, skiers and snowboarders must look like the real thing, not like boxes and capsules. If a model looks like placeholder art, it isn't finished.

**Machines**

- Correct proportions and believable parts. A snowcat has separate rubber tracks with moving links, road wheels and sprockets, a front blade on hydraulic arms, a rear tiller with a comb flap, a glass cab, light bars, mirrors, grab rails and an exhaust.
- Bevelled edges everywhere, because sharp perfect edges are what make models look fake.
- Parts really move: tracks, wheels, suspension, blade, arms, tiller, wipers and steering.
- Layered PBR materials: painted metal, rubber, glass, bare steel, with scratches, rust, grime and packed snow. Old machines look old. New ones look new. Snow builds up on them in storms.
- Working headlights and work lights at night, with lit cab interiors.

**Skiers and snowboarders**

- Realistic adult and child body proportions, with helmets, goggles, jackets with folds, pants, gloves and boots. Skis with bindings and poles, or a snowboard with bindings. Realistic but slightly simplified faces, mostly behind goggles.
- Rigged and animated. Skiers angulate, bend their knees, plant poles and shift weight through turns. Snowboarders ride sideways and switch between heel and toe edges. The two must be easy to tell apart from far away.
- Beginners snowplow and wobble. Experts carve. Also: standing in line, sitting on the chair, walking in ski boots, carrying gear, falling and getting up.
- My own character is the most detailed one, with clean blending between moves and legs that follow the snow.
- Lots of variety from a few bodies through clothing colours, helmets, gear and height.

**Also at this quality:** trees with snow-loaded branches, the chairlift and chairs, the garage, the lodge, trucks and parked cars.

**How to make them**

- **Don't build the important models from simple Three.js shapes.** Make them in Blender, run from Python scripts without its window if needed, then bake normal and ambient occlusion maps and export compressed GLB files with several LODs. Keep the scripts in the project so models can be improved later.
- CC0 or clearly licensed models, characters and motion data may be used as a starting point if the quality fits. Check the licence and list each one in `CREDITS.md`.
- If you can't use Blender or can't reach good assets here, **tell me before building**, and explain what I could provide. Don't quietly fall back to basic shapes.
- **Rough triangle targets, nearest LOD:** player machine 60,000 to 100,000, player character 30,000 to 40,000, nearby guest about 8,000, then lower LODs and impostors.
- **Review every important model on its own** before it goes in the game: render front, side, back and close-up views in daylight and at night, compare them critically with how the real thing is built, fix the weak spots, then show me. I approve each hero model.

### Sound

- **Calm days:** soft wind, snow underfoot, distant lift hum, and sparse, gentle original music that comes and goes.
- **Storms:** the music drops out. Wind, creaking, muffled engine and radio warnings take over.
- Engines follow load and speed. Synthesize sound with Web Audio, and start only after the first button press. Separate sliders for music, machines, ambience and interface.

### Interface

- **HUD:** small and quiet. Time, temperature, cash, current equipment and its key readings, and one line for the current task. It fades when nothing needs attention.
- **Tablet tabs:** Overview, Forecast, Map and coverage, Runs, Crew, Equipment, Finances, Reviews, Build, Settings.
- Text must be readable on an iPad at arm's length. Don't rely on colour alone, including on coverage maps.

### SCODE branding (required)

- On load, a SCODE splash like a studio logo before a game: a melted-together white liquid-glass "SC" inside a colourful Liquid Glass bubble, with a pink to violet to blue gradient and no green. Short, and skippable.
- "Powered by SCODE" on the title screen and in the pause menu.

---

## 6. Platform and tech

- **Runs in a browser** on a laptop and on an iPad Air M4 (12 GB RAM, Safari, iPadOS 26 or later). Landscape only.
- **Three.js with `WebGPURenderer` and TSL shaders**, with the WebGL 2 fallback working. Three.js changes quickly, so check the current docs and examples before writing renderer, TSL or post-processing code. Pin the exact version.
- **TypeScript and Vite, split into modules.** The build must be a static folder that works on GitHub Pages from a sub-path. Bundle every dependency; no CDN loads at runtime.
- **Physics:** a custom multi-point ground-contact vehicle model on the terrain heightfield. Add Rapier only if a real need appears, and tell me why.
- **Assets:** follow the 3D models part of section 5. Terrain, snow and simple textures can be procedural. All names, brands and machine designs must be original.
- **Ray tracing:** browsers don't give web games access to hardware ray tracing as far as I know, so don't base the look on it. Screen-space ray marching (contact shadows, light shafts) is fine as a High-only extra.

### Graphics presets

| Feature | Low (weak laptop) | Medium | High (iPad M4, good laptop) |
|---|---|---|---|
| PBR materials and normal maps | Yes, smaller textures | Yes | Yes, plus detail normals |
| Sun shadows | 1 cascade | 2 cascades | 3 cascades, soft |
| Ambient occlusion | Baked only | GTAO, half resolution | GTAO, half resolution, better quality |
| Fog | Height and distance fog | Height fog plus cheap light shafts | Volumetric ray-marched, quarter resolution, upsampled |
| Bloom | Off | Subtle | Subtle |
| Snow sparkle | Off | On | On |
| Snow deformation | Normal map only | Mesh near the camera | Mesh near the camera, finer |
| Visible guests | 40 | 80 | 140 |
| Shadow-casting lights at night | 1 | 2 | 4 |
| Anti-aliasing | FXAA | TAA or MSAA | TAA |

- On first launch, run a short benchmark and choose a preset. I can change it in settings.
- Use dynamic resolution scaling to hold the frame rate.
- **Targets:** 60 fps on High on the iPad, never below 30 in a blizzard. At least 30 fps on Low on a laptop with weak integrated graphics.
- Low must still look good. Spend its budget on lighting, colour and composition.
- **Budgets on High:** under 300 draw calls, under 2 million triangles, under 1 GB total memory. Use instancing, LODs, tree impostors, terrain chunk culling and object pools. Avoid allocating memory in the frame loop.
- Light towers shouldn't each be a full real-time light. Bake or project their light onto the snow, and keep real lights for the nearest few.
- Include a toggleable debug overlay: fps, frame time, draw calls, triangles, resolution scale, in-game time.

---

## 7. Build order

Each chunk ends with something I can play. The game must keep working after every one.

### Stage A: the core game

This must be fun and solid before anything else is added.

| Chunk | What gets built | It's done when |
|---|---|---|
| **1. The mountain** | **Look test first:** one small snowy patch with trees, the old snowcat, one skier and one snowboarder, at dawn, midday and night. **Stop for my approval.** Then: project setup, presets, benchmark, terrain, forest, runs (two overgrown), base area, lift model (not running), sky and sun, free camera, controller input, splash, title screen, save format, debug overlay | I've approved the look, I can fly the mountain with the PS4 controller, and it hits the frame rate |
| **2. Drive and groom** | Snow grid, close-up deformation, old snowcat, old truck and plow, R1/L1 switching, all machine cameras with cab interiors, engine sound | I can groom the green run, see corduroy, a grade and a percentage, and it's still there after saving and loading |
| **3. Ski and walk** | Skis, snowboard, full rider animation, first and third person, snow-dependent grip, ollies, basic tricks, crashes, walking on foot | Groomed, powder and ice each feel clearly different, riders look right in third person, and skiing is fun with no goals at all |
| **4. Weather and seasons** | Clock speeds, weather, forecast, blizzards, build-up, melt, basic snowmaking with the old gun, variable winters, opening and closing dates, summer skip | I can make enough snow to cover the green run, a blizzard buries my work, and two different winters play out very differently |

**Core check:** fix every known bug, tune the feel, and test performance. I play it for a while and approve it before Stage B.

### Stage B: the full game

| Chunk | What gets built | It's done when |
|---|---|---|
| **5. Open for business** | Running lift, stoppages, guests, cars, parking, passes, ledger, reviews, stars, loan, daily report | I can run a full day, the money adds up and every review has a real cause |
| **6. The garage** | Walk-in garage, computer, buying, selling, renting, returning, late fees, snowmobile, better machines, fuel, wear, repair | I can rent a machine, return it on time for free, and pay a fee when late |
| **7. Crew** | Hiring, per-job pay, machine locks, nightly plan | Crew groom a run while I plow, then get paid once |
| **8. Expand** | Mulcher and clearing, run planner, more snow guns and hydrants, stockpiles, coverage maps, opening advice, new lifts | I can open a brand new run, save it from a thaw with a stockpile, and see the effect of ignoring the advice |
| **9. Life on the hill** | Light towers and night skiing, events, regulars, season goals, snow insurance, hill history, photo mode | I can run an evening session, and the hill feels like it has people and a past |
| **10. Finish** | Difficulty and realism options, full save-slot screen, tutorial, climate change, music, balance, polish | A new player can start and get through a first week without help |

**Full game check:** a complete bug hunt across every system, at least one whole winter played through, old saves loading, and performance on the iPad and laptop. No known serious bugs, and I approve it as finished.

### Stage C: expansions, only after the full game check

| Chunk | What gets built |
|---|---|
| **11. Terrain park** | Shaping jumps with real snow, boxes and rails, more tricks, park guests and contests |
| **12. Second peak** | New terrain, lift, steeper runs, stronger wind |

Don't build any of Stage C early. Just make sure the terrain, snow grid and saves can grow to fit it. The undeveloped second peak can be simple background scenery until then.

**Later ideas, not planned yet:** lodge and village building, avalanche control, more mountains, multiplayer.

---

## 8. How to work with me

- **Before each chunk**, tell me in a few lines what you'll build and any decision you need from me. Make sensible choices on small things yourself and list them.
- **Build the riskiest part first.** In Chunk 1 that's the look test: snow, the snowcat and the riders. In Chunk 2 it's snow deformation. In Chunk 3 it's how carving feels and how riders animate.
- **Test before you hand it over.** Run the build, check the console is clean, take screenshots at several times of day and look at them critically. Fix what looks cheap.
- **Write automated tests** for the parts that aren't visual: snow grid changes, crew payment and machine locks, rental fees, ledger totals, review causes, coverage maps, save and load, and save migration.
- **From Chunk 5 on, simulate at least 50 full winters without graphics** on each difficulty, covering every winter type. Show how season length, snowfall and profit vary. On Normal, sensible play in an ordinary winter should have a tight December, turn a profit by February and end the first winter able to afford one major upgrade. A terrible winter should hurt but be survivable. Neglect should lose money. Show me the numbers.
- **Be honest about what you couldn't test**, such as the real iPad, Safari or a physical controller. Tell me exactly what to check.
- **Fun check:** at the end of each chunk, tell me the most fun part, the most boring part, and one change that would help.
- **Versions:** each finished chunk bumps the whole number (Chunk 1 is v1.0, Chunk 2 is v2.0). Every bug fix or small tweak bumps .1 (v1.1, v1.2). Show the version on the title screen and keep a `CHANGELOG.md`.
- **Keep the last approved build separate** from the one in progress. Only replace it after I approve.
- **Keep `DESIGN.md` up to date** with decisions, file layout and known issues, so a new chat can pick up where this one stopped.
- If something here won't perform well or conflicts with something else, say so and suggest a better option.

**Start now with the look test in Chunk 1.** First, tell me which 3D tools and asset sources you can actually use here.
