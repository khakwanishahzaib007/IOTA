# 3D asset credits

FireReady's own code is separate from these assets. Each asset set below keeps its own licence. Neither Microsoft nor Amazon made or endorses FireReady.

## People and motion capture: Microsoft Rocketbox (MIT)

Files: `people/*.glb`, `motions/*.glb`

Microsoft Rocketbox Avatar Library (https://github.com/microsoft/Microsoft-Rocketbox), Copyright (c) 2020 Microsoft, MIT License. The full licence text is in [`LICENSE-Rocketbox-MIT.md`](LICENSE-Rocketbox-MIT.md) and must be kept with any copy of these files.

Gonzalez-Franco, M. et al. (2020). *The Rocketbox library and the utility of freely available rigged avatars.* Frontiers in Virtual Reality. doi:10.3389/frvir.2020.561558

Avatars used: business-female-01 to 04, business-male-01 to 07, female-adult-05, female-adult-09, security-male-01, construction-male-08.
Clips used (f- and m- versions): idle-neutral-02, idle-look-around-01, idle-cough-01, sit-table-idle-neutral-01, sit-chair-idle-neutral-01, wave-01.

The files came from the GLB conversions published on Hugging Face as `codepawl/rocketbox-avatars-glb` and `codepawl/rocketbox-motions-glb`. For FireReady they were changed further: textures were re-encoded as WebP at 1024 px, geometry was meshopt-compressed, and the motion files were reduced to their animation tracks only. The walking movement is generated in code (`src/agents.js`) on top of these clips.

## Furniture: Amazon Berkeley Objects (CC BY 4.0)

Files: `furniture/*.glb`

3D models by **Amazon.com**, from the Amazon Berkeley Objects (ABO) dataset, licensed under Creative Commons Attribution 4.0 International (https://creativecommons.org/licenses/by/4.0/). The licence text is in [`LICENSE-ABO-CC-BY-4.0.txt`](LICENSE-ABO-CC-BY-4.0.txt).

Collins, J. et al. (2022). *ABO: Dataset and Benchmarks for Real-World 3D Object Understanding.* CVPR.

| File | ABO item |
|---|---|
| office_chair.glb | B01D7P5BFS |
| exec_chair.glb | B00XBC3BF0 |
| visitor_chair.glb | B072Y6Y96S |
| dining_chair.glb | B075ZZYH4B |
| sofa.glb | B07124WMX5 |
| bookcase.glb | B075Z6YS1Z |
| pedestal.glb | B01DJH73X2 |
| coffee_table.glb | B01M642Q91 |
| bin.glb | B07YPTDRLV |
| file_cabinet.glb | B082L1FGYP |

The files came from the GLB conversion published on Hugging Face as `codepawl/abo-glb`. Changes for FireReady: textures were re-encoded as WebP at 512 px, meshes were simplified to about 35% of their triangles, and geometry was meshopt-compressed.
