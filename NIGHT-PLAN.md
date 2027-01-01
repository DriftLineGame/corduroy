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
- [ ] Machine details: exhaust, snow and ice build-up, dirty glass, hydraulics, antennas, gauges, beepers, cab lights
- [ ] Sunrise, sunset and first light on corduroy
- [ ] Real night sky for Vancouver Island: constellations, Milky Way, moon phases
- [ ] Weakest models, materials and animations

## 4. Opening and loading
- [ ] Corduroy logo and loading animation
- [ ] Skippable intro of the mountain after the SCODE splash
- [ ] Title screen

## 5. More to do
- [ ] Contracts: task, deadline, pay, bonus
- [ ] More jobs and equipment, each with model, sound, handling, purpose
- [ ] Modes: Career, Free Play, Challenges with medals
- [ ] Options: gameplay, realism, controls, camera, graphics, sound, accessibility

## 6. Final polish
- [ ] Menus, HUD, sounds, camera, transitions
- [ ] Controller feel: curves, dead zones, sensitivity, rumble
- [ ] Full play-through with the simulated controller

## 7. Extras, only after 1 to 6
- [ ] Critique loop with scores
- [ ] Quicker or livelier trip back up
- [ ] Living mountain
- [ ] Satisfying feedback
- [ ] Photo mode: focus, time of day, logo on the picture
- [ ] Hints only when needed

## Before stopping
- [ ] All tests, an old save, the production build
- [ ] Pictures in `docs/night-build`, with before and after pairs
- [ ] Version, CHANGELOG, DESIGN
- [ ] Pull request (not merged) and report

## Log
- Performance, same tour of plowing, grooming, swapping, opening and night: shaders built in the middle of play went from 59 to 0. Two causes built nearly the whole scene again: swapping machines (the lamps changed place in the scene), and every refresh of the sky light, which happens all day long. `tools/play/hitch.cjs` now checks for it.
- Lamps that are off are no longer worked out for every pixel. Software drawing got about 4% faster; a real graphics chip could gain more or less, and that is not measured.
