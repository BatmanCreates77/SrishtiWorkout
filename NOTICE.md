# Third-party notices

This app is licensed under the **GNU AGPL v3.0** (see `LICENSE`) because it uses openGym's exercise catalogue text.
It is a personal, non-commercial project.

## Exercise data: openGym
`vendor/openGym` is a git submodule of [DuarteSantos8/openGym](https://github.com/DuarteSantos8/openGym)
(Copyright (C) 2026 Duarte Santos, AGPL-3.0). `scripts/build-data.mjs` reads its catalogue
(`catalogue/exercises/*.json`: names, muscles, descriptions, instructions) at build time. Entries marked
`"textSource": "exercisedb"` originate from ExerciseDB v1 via hasaneyldrm/exercises-dataset (MIT).

openGym's exercise **media** (stills and animations, licensed to openGym by Gym visual) is **not used, copied or
served** by this app.

## Exercise demo photos: free-exercise-db
`vendor/free-exercise-db` is a git submodule of [yuhonas/free-exercise-db](https://github.com/yuhonas/free-exercise-db),
released under the Unlicense (public domain). The build copies the start/end photos of mapped exercises to
`public/demo/`. The mapping (openGym id → free-exercise-db id) is hand-checked in `coach-skill/content/media-map.json`.

## Exercise videos
Short clips in `public/video/` are trimmed and compressed from videos on [wger.de](https://wger.de)
by their authors (credited on each clip and in `src/data/video-credits.json`), licensed
[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Changes: trimmed, scaled to 480×270, re-encoded, audio removed.
Mapping and segments: `coach-skill/content/video-map.json`; rebuild with `node scripts/build-videos.mjs`.

## 3D exercise demos
`public/3d/` and `src/lib/player3d/` come from [TalktoFit 3D Exercises](https://github.com/cihataykas/talktofit-3d-exercises)
(commit f28f0b3), MIT License, Copyright (c) 2026 Mustafa Cihat Aykaş: see `public/3d/LICENSE-talktofit.txt`.
Gym machine meshes in `public/3d/equipment/gym-*` come from gym3d, MIT License: see `public/3d/equipment/gym3d-LICENSE.txt`.
The looping clips in `public/clips/` are rendered from those same models (same MIT License) with `node scripts/build-clips.mjs`.
Only the exercises in `coach-skill/content/model3d-map.json` are copied; rebuild with `node scripts/build-3d.mjs <checkout>`.
