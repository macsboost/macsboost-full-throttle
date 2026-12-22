# MACSBOOST Full Throttle Unlimited

A solo jet ski racing pinball table for [Tilt Arcade](https://tilt-arcade.com). Seven passes take you from the back of the pack to a four-ball finish.

![Full Throttle mountain lake race](cover.webp)

## Classic pinball cartridge 3.3.1

Shoot the left ramp with speed to enter the Whirlpool. Its elevated wire spiral descends through 2¼ turns and feeds the right inlane. The Dive hatch remains separate. Version 3.3.1 smooths both returns, aligns the cyan strips with the steel rails and eases the speed change at the Whirlpool entrance.

The lake racing playfield adds an alpine storm scene, a central rider, checkered gates and twin turbine graphics. Turquoise bumper lenses, polished posts and illuminated flipper inserts follow the original hardware. The numbered targets, physical ramps, launch and race rules retain their original positions and scoring.

The Studio adapter loads the finish from `studio/finish.js` and the embedded 500 × 1000 RGB artwork from `studio/playfield.rgb` at build time.

The Tilt v2 cartridge now uses the arcade’s classic cabinet, the gallery’s saved pinch zoom and the shared in-game Camera control. Use Standing (35°), Overhead (90°) or Page Up and Page Down. The Pump Room and Summit Run use their physical heights. When you return, the main table keeps your chosen angle. Headset tracking stays in control in VR.

The gallery loops ten frames from the race on the focused cabinet. The ramp beds, lights and wire paths align with the table in play. A piston and saddle support the ski above the center jump. The pump spinner, plunger spring and bonus-deck wires follow the simulation. During play, the race display refreshes independently of the ball, with extra updates for launch, scoring, deck changes and the final result.

## Play the release

Download [machine.json](https://raw.githubusercontent.com/macsboost/macsboost-full-throttle/main/machine.json). In [Creator Studio](https://tilt-arcade.com/?studio=1), choose **Open machine.json**, select the downloaded file and choose **Test play** or **Test in 3D**. Practice games stay private.

Hold Space or Launch, then release in the green band. Use Z and /, the arrow keys, the Shift keys or the two sides of the table to flip. B nudges. Each of three balls has one save in its opening five seconds.

| Place | Next pass |
| --- | --- |
| 8 | Launch. Release between 60% and 80% for a 10,000-point bonus. |
| 7 | Hit two different buoy bumpers. |
| 6 | Make either wake ramp. |
| 5 | Shoot an outer orbit or spin the jet pump. |
| 4 | Light three different BOOST targets. If already lit, hit a target again. |
| 3 | Make a ramp or orbit on each side. |
| 2 | Shoot the center jump to start King of the Lake. |

Complete BOOST and take the center jump for 15 seconds of 5× scoring. Three marina locks start three-ball play. During multiball, complete both ramps and both orbits, then take the center for a 250,000-point super jackpot. Reach 600 HP for a 100,000-point dyno bonus. Speed and horsepower are game values.

## Three playfields

In single-ball play, light both Dive inserts by hitting BOOST targets or completing ramps on each side. Shoot the center jump when Dive is ready. A lit 5× shot and the race finish take priority.

Hit both pumps in the Pump Room to ride the lift. On Summit Run, shoot through the checkered lock for 75,000 points and three-ball multiball. Hold only the right flipper at the lock to take the right wire. A miss on either deck returns your ball to the main table. Light three different switches for 10,000 and follow the numbered inserts in order for the chase bonus.

## Credits

Required Notice: Copyright 2026 Mac McAlpine (https://macsboost.com)

The SDTXX dealer mesh comes from [MACSBOOST Watercraft Racing](https://github.com/macsboost/watercraft-racing) with a custom MACSBOOST #16 livery. See [NOTICE.md](NOTICE.md) and [LICENSE.md](LICENSE.md) for the source asset terms. The owner authorized commercial display by Tilt Arcade for this release.

Tilt Arcade supplied the contact solver, wireforms and multi-level mechanisms. Full Throttle supplies its own table geometry, race rules, artwork and back display. The root machine.json contains the complete v3.3.1 cartridge.

## Rebuild and check

Use Node.js 24 and the checked-in SDK packer. The adapter reads the original 3.0.0 game program from the tagged Git object and checks its digest. It loads the Whirlpool guide from studio/guide.js and dealer model and replaces the main playfield artwork. Run these commands from the repository root with a full Git checkout.

```sh
git show v3.0.0:machine.json > studio/base.json
node studio/adapter.mjs studio/base.json
node studio/pack.mjs
node studio/pack.mjs --release v3.3.1
node --test studio/test.mjs
cmp machine.json studio/machine.json
```

The editable profile and gallery art live in `studio/cabinet.json`. The game program and machine file under `studio/` are generated. The arcade reads the packed file at the repository root.

The moving fittings live in `studio/hardware.js`. To refresh the gallery artwork, run `node studio/gallery.cjs machine.json` with @napi-rs/canvas installed. Merge the resulting gallery.json fields into the pinball section of studio/cabinet.json and repack. Normal builds use the checked-in artwork.
