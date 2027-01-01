# Night plan

Branch `claude/night-build`. Work in this order, finish and test each item before the next, commit and push after each.
The terrain park and the second mountain already exist from v12.0. They are left as they are.

## 1. Bugs and physics
- [x] Snowcat on slopes: tracks, body, blade and tiller follow the visible snow; weight, tilt, suspension, grip, sliding
- [x] Collision shapes match what is drawn, for every object and machine, with a debug view
- [x] Unstuck option that always works
- [x] Bug scan of every system, worst first
- [x] Long play over several in-game days: memory, slowdown, saves, errors

## 2. Performance
- [x] Measure: where a frame goes, stutters, memory
- [x] Fix the slowest parts without losing quality, with before and after numbers
- [x] iPad Safari: background, return, graphics reset

## 3. Visuals
- [x] New lodge: timber, stone, lit interiors, signs, deck, railings, snow, icicles
- [x] Other plain buildings (the garage: cedar gable, timber belt, bay numbers, deeper roof snow)
- [x] Machine details: exhaust, snow and ice build-up, dirty glass, hydraulics, antennas, gauges, beepers, cab lights
- [x] Sunrise, sunset and first light on corduroy
- [x] Real night sky for Vancouver Island: constellations, Milky Way, moon phases
- [x] Weakest models, materials and animations

## 4. Opening and loading
- [x] Corduroy logo and loading animation
- [x] Skippable intro of the mountain after the SCODE splash
- [x] Title screen

## 5. More to do
- [x] Contracts: task, deadline, pay, bonus
- [x] More jobs and equipment, each with model, sound, handling, purpose
- [x] Modes: Career, Free Play, Challenges with medals
- [x] Options: gameplay, realism, controls, camera, graphics, sound, accessibility

## 6. Final polish
- [x] Menus, HUD, sounds, camera, transitions
- [x] Controller feel: curves, dead zones, sensitivity, rumble
- [ ] Full play-through with the simulated controller

## 7. Extras, only after 1 to 6
- [x] Critique loop with scores
- [x] Quicker or livelier trip back up
- [x] Living mountain
- [x] Satisfying feedback
- [x] Photo mode: focus, time of day, logo on the picture
- [x] Hints only when needed

## Before stopping
- [ ] All tests, an old save, the production build
- [ ] Pictures in `docs/night-build`, with before and after pairs
- [x] Version, CHANGELOG, DESIGN
- [ ] Pull request (not merged) and report

## Log
- Performance, same tour of plowing, grooming, swapping, opening and night: shaders built in the middle of play went from 59 to 0. Two causes built nearly the whole scene again: swapping machines (the lamps changed place in the scene), and every refresh of the sky light, which happens all day long. `tools/play/hitch.cjs` now checks for it.
- Lamps that are off are no longer worked out for every pixel. Software drawing got about 4% faster; a real graphics chip could gain more or less, and that is not measured.

## Critique, played as a new player

Scores out of 10, from a controller-only run through the real new-game screen (about 10 minutes of play to the first finished run) and close-up pictures of each part. Sound is scored from how it is built and measured, not by ear.

| Area | First score | What was wrong | What changed | Score now |
|---|---|---|---|---|
| First impression | 8 | The "Get out" sign sat over the first instruction | Sign gone, task moved to the top | 8.5 |
| Driving | 6 | Truck carried a wall of snow taller than its hood; snowcat cab had a post and wipers across the view | Plow spills what it cannot hold into rows; driver sits left of the post; wipers park low | 8 |
| Grooming | 7 | Fresh corduroy was hidden behind the tiller; nothing said where the run was; long drives back | New chase view, marker to the run, "Next stripe", before and after picture | 8.5 |
| Skiing | 6 | Torn sleeve cuffs in first person; skis went on facing the machine | Cuffs rebuilt; skis point down the clearest way | 7 |
| Visuals | 8 | The mountain stood still | Smoke, ravens, snow off branches, ridge plumes | 8.5 |
| Sound | 6 | Quiet hill: no lift, nothing alive | Lift hum and rattle, owls at night, snow landing | 7 |
| Menus | 8 | Map names overlapped | Names stack; settings in six sections | 8.5 |
| Fun | 7 | No sense of finishing | Summary with grade, time and personal best | 8 |
