> Research report written by a research agent on 2026-12-05 for the v1.16 plan. Kept as delivered.
> Each claim is marked by the report itself as read from the source or taken from a search snippet;
> nothing here was tested on a phone. Paths under `/tmp/...` were temporary and no longer exist.

# Raising model and world fidelity: asset sources, pipeline, scripted modelling, real NZ terrain

Date checked: 2026-12-05. No project files were changed; temporary measurement files in the scratchpad were deleted.

**Access limit that affects confidence.** This session's network policy blocked most provider sites (kenney.nl, quaternius.com, polyhaven.com, ambientcg.com, poly.pizza, sketchfab.com, kaylousberg.com, linz.govt.nz, opengameart.org, wikipedia, teara.govt.nz, registry.opendata.aws). For those, licence statements come from search snippets of the providers' own pages, not full reads. Fully read: github.com, raw.githubusercontent.com, and the LINZ public S3 buckets. I also fetched real DEM data from this container. Every source below is marked [read] or [snippet].

## Headline findings

1. **Real 1 m LiDAR terrain for the Awhitu Peninsula exists, is CC BY 4.0, and needs no account or API key.** I read a 1 km window around the Manukau Heads area from this container (elevations -1.9 m to 256.5 m, no nodata).
2. **Two LiDAR surveys cover the peninsula:** Auckland South 2016-2017 and Auckland Part 1 2024, each with both DEM and DSM.
3. **Cheapest loading path is GLB + Meshopt:** about 30 KB of extra loader code after compression (measured from the three r170 npm package). KTX2 adds about 290 KB; Draco about 80 KB.
4. **No CC0 NZ-native flora models were found.** A few CC-BY photogrammetry models exist on Sketchfab (pōhutukawa, ponga/mamaku tree fern, NZ flax). Nothing free-licensed turned up for cabbage tree, toetoe, mānuka or gorse.
5. **A real heightmap is small.** Measured on the real data: a 4.1 km square costs about 0.35 MB at a 4 m grid, about 0.9-1.1 MB at 2 m.

## (a) Asset sources by object class

| Class | Recommended source | Licence | Notes |
|---|---|---|---|
| Sheep, cattle (rigged) | Quaternius "LowPoly Animated Animals" / "Farm Animal Pack" | CC0 [snippet] | FBX/OBJ/Blend only, so convert via headless Blender. The itch listing names cow, horse, llama, pig, pug; the OpenGameArt copy is tagged "sheep" but a sheep is not confirmed. One commenter reported fewer animations than advertised. |
| Generic trees, rocks, bushes, grass | Quaternius "Stylized Nature MegaKit" (40 trees, 35 plants, 27 rocks) | CC0 [snippet] | Ships glTF. Stylised look. |
| Pine / macrocarpa shelter belts | ez-tree, run at build time | MIT, code [read] | About 15 presets including pine, oak, ash, aspen; GLB export, `generateLODs()`. Licence of its bundled bark/leaf textures is not stated, so swap in ambientCG/Poly Haven textures. |
| Pōhutukawa, ponga, flax | Sketchfab: "Pohutukawa tree 10" and "Tree Fern 1" by b_nealie; "NZ Flax" by toAflame | CC Attribution [snippet] | Photogrammetry: heavy, realistic, clashes with low-poly. Needs decimation and a credit line. Downloading needs a Sketchfab account. |
| Cabbage tree, toetoe, mānuka, gorse | None free found | n/a | Generate by script. Cabbage tree, flax and toetoe are structurally simple (trunk plus strap-leaf rosettes or plumes). |
| Utes, trucks | Kenney "Car Kit" (40+ vehicles: cars, trucks, vans) | CC0 [snippet] | OBJ/FBX/glTF. A tractor is not confirmed in any CC0 pack I found. |
| Sheds, barns | Quaternius "Farm Buildings" | CC0 [snippet] | Tagged "medieval", not NZ corrugated iron. Better to keep procedural sheds and add textures. |
| Fences, gates, troughs, drums | Keep procedural | n/a | Easy hard-surface shapes; improve with bevels, AO and textures. |
| Ground, grass, bark, rock, sand, corrugated iron (PBR) | ambientCG, Poly Haven | CC0 [snippet] | Download at 1k, ship at 512-1024. |
| HDRI sky | Poly Haven | CC0 [snippet] | 16k sources; ship a small LDR sky or keep the procedural sky. |
| Misc props | Poly Pizza, Kenney "Nature Kit" (330 assets), "Survival Kit" | per-model / CC0 [snippet] | Poly Pizza is mostly CC-BY, licence shown per model; its API needs a free key. |
| KayKit "Forest Nature Pack" (200+ models) | Free / pay-what-you-want | Licence not confirmed | Check the licence file in the download before use. |

**Licence terms and attribution**
- **Kenney:** CC0, attribution not required; optional credit "Kenney"; the logo is reserved. [snippet of kenney.nl/support]
- **Quaternius:** CC0, "free to use in personal, educational and commercial projects". [snippet of itch.io/quaternius.com]
- **Poly Haven:** all assets CC0; you may not claim authorship or re-license. If you build on their live API, a "Powered by Poly Haven" credit is requested. [snippet]
- **ambientCG:** CC0 1.0, redistribution allowed. Optional wording: "Created using <asset> from ambientCG.com, licensed under the Creative Commons CC0 1.0 Universal License." [snippet]
- **Sketchfab:** per model. Everything except CC0 requires credit; the download dialog gives copyable credit text. Avoid NC and ND variants. [snippet]
- **OpenGameArt:** per asset. Prefer CC0 or OGA-BY. Avoid CC-BY-SA and GPL art for a closed game. The current FAQ was not read. [snippet]

**Style consistency.** Kenney (flat toy-like), Quaternius (gradient low-poly) and photogrammetry (realistic) do not mix. The game is already vertex-coloured, so the consistent route is stylised low-poly with a palette and baked AO: use Quaternius and Kenney, recolour with `gltf-transform palette`, and script the NZ flora in the same style.

**Suggested credits screen** (CC0 lines are courtesy only):
> Models: Quaternius (CC0), Kenney (CC0). Textures/HDRI: ambientCG (CC0), Poly Haven (CC0). Tree generator: EZ-Tree © 2024 Daniel Greenheck (MIT). [CC-BY model title] by [author], CC BY 4.0, via Sketchfab. Elevation and imagery: see (d).

## (b) Recommended pipeline

**Per-asset optimise (Node, MIT):**
```
npm i -D @gltf-transform/cli
gltf-transform optimize in.glb out.glb --compress meshopt --texture-compress webp --texture-size 512
gltf-transform inspect out.glb
# individual steps when needed
gltf-transform simplify in.glb lod1.glb --ratio 0.4 --error 0.005
gltf-transform palette in.glb out.glb        # merge flat-colour materials into one palette texture
gltf-transform resample in.glb out.glb       # drop redundant animation keyframes
gltf-transform meshopt in.glb out.glb --level medium
```
`optimize` defaults (read from the CLI source): dedup, prune, weld, join, flatten, instance, palette, simplify, resample, sparse; compress = meshopt; texture size 2048.

**Alternative:** `gltfpack -i in.glb -o out.glb -cc -si 0.5 -kn` (MIT). `-tc` gives KTX2, `-mi` gives instancing.

**KTX2 (optional, not recommended as the first step).**
- `gltf-transform etc1s` / `uastc` shell out to the `ktx` binary (`ktx create`); KTX-Software 4.4.0+ must be installed.
- Khronos guidance: ETC1S for base colour, UASTC for normal and ORM maps; dimensions must be multiples of 4, power-of-two preferred.
- GPU memory benefit in the Khronos example: a 512² PNG takes 1.5 MB on the GPU versus 277 KB as ETC1S.
- With 256-512 px textures, WebP is simpler. Move to KTX2 only if texture memory becomes the limit.

**Draco vs Meshopt.** Sources agree Draco files are somewhat smaller but decode much slower. zeux's desktop benchmark shows 1.9 ms vs 169 ms on Sponza. For many small props, use Meshopt. I found no controlled phone benchmark.

**Measured runtime code cost (three@0.170.0 npm package, raw / gzip -9):**

| File | Raw | Gzip |
|---|---|---|
| GLTFLoader.js | 110.3 KB | 23.5 KB |
| meshopt_decoder.module.js | 24.9 KB | 6.5 KB |
| BufferGeometryUtils.js (GLTFLoader dependency) | 31.8 KB | 6.9 KB |
| KTX2Loader.js + ktx-parse + zstddec + WorkerPool | about 88 KB | about 30 KB |
| basis_transcoder.js + .wasm | 585 KB | 260 KB |
| DRACOLoader.js + draco wasm + wrapper | 265 KB | 79 KB |

**Loading without a bundler.** The addons import from the bare specifier `'three'`, so add an import map pointing `three` at the vendored `three.module.min.js` and `three/addons/` at a vendored subset. Then:
```js
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
```
I confirmed in the r170 source that `setMeshoptDecoder`, EXT_meshopt_compression, EXT_mesh_gpu_instancing, EXT_texture_webp and EXT_texture_avif are present. KTX2Loader needs `setTranscoderPath()` and `detectSupport(renderer)` and fetches the .wasm, so it needs an http(s)-style origin in the WebView (my knowledge, not sourced).

**Instancing and batching.**
- Load each GLB once, take geometry and material, and build one `InstancedMesh` per kind.
- For many different static props sharing one palette or atlas material, use `BatchedMesh` (in r170): one material, per-object frustum culling and sorting, with a slower fallback when `WEBGL_multi_draw` is missing.
- `gltf-transform instance` writes EXT_mesh_gpu_instancing.

**LOD.** Use `simplify` at ratios of about 0.4 and 0.15 per prop, ez-tree `generateLODs()` for trees, and billboards for far trees (my recommendation).

**Budgets (rule of thumb only; no authoritative per-prop source found).**
- Forum and PlayCanvas guidance: about 100-200 draw calls on low-end mobile; 50-100k triangles is an Oculus-era figure.
- My suggestion for mid-range phones:
  - small props 200-1,500 triangles
  - animals 1-3k at LOD0, 300-600 at LOD1
  - trees 1.5-4k at LOD0, under 500 at LOD1
  - vehicles 3-8k
  - textures 256-512 per prop set, 1024 for terrain tiles, one 2048 atlas
- Measure with `renderer.info.render.calls` on a real device.

## (c) Scripted modelling vs downloads vs improved procedural code

1. **Improve the existing procedural code (best return, lowest risk).**
   - Chamfer box edges and smooth lathe normals.
   - Bake per-vertex AO at build time and add vertex-colour gradients.
   - Add 6-10 small tiling textures (corrugated iron, timber, bark, grass, wool noise, rock), triplanar-mapped, plus normal maps on a few.
   - Cost is roughly 1-3 MB. Fences, gates, sheds, troughs, drums and tanks reach "good stylised" quality this way.
2. **Build-time generation to GLB.**
   - Headless Blender (`blender -b -P script.py`) with Bevel, Subdivision, Decimate and Weighted Normal modifiers.
   - AO to vertex colours: `scene.render.bake.target = 'VERTEX_COLORS'`, then `bpy.ops.object.bake(type='AO')` (Cycles).
   - Tree generators:
     - Sapling Tree Gen: GPL-2.0-or-later, now an extension for Blender 4.2+, with mixed reports on 4.4-5.x.
     - tree-gen: GPL-3.0 code; its README says generated models are free to use.
     - Modular Tree: add-on GPLv3, core MIT.
     - ez-tree: MIT, runs in Node/three.js, so it fits the existing stack best.
   - GPL covers the tool; the tree-gen README treats output as free, but I did not verify output terms for Sapling.
   - Caveats:
     - The `bpy` pip wheel is locked to one Python version per Blender release (4.5.x wheels are CPython 3.11). This container has Python 3.13, so use the official Blender tarball.
     - Blender 4.1+ changed vertex-colour glTF export: COLOR_0 is written only when a material uses the colour attribute. Test the export.
3. **Realistic quality of agent-written modelling.**
   - The LL3M paper (2025) says naive LLM-written Blender scripts give low-quality or failing output, and that plan/critique/refine loops help.
   - Expect good results for hard-surface props and rule-based plants (flax, cabbage tree, toetoe, gorse clumps, shelter-belt trees).
   - Expect mediocre results for animals and vehicles. A render-and-look loop is essential.
   - Infinigen (BSD-3) shows procedural Blender can reach photorealism, but it is a large research system, not a hobby pipeline.
4. **Downloaded assets.** Best for animals (rig and animation included) and vehicles. The cost is style mismatch and conversion work.

**Recommendation:** tier 1 for all hard-surface props, ez-tree plus scripted NZ flora for vegetation, CC0 downloads for animals and utes, all unified by palette and AO.

## (d) Path to real elevation for this location

**What exists (all read directly from the LINZ STAC catalogue).** Bucket `s3://nz-elevation`, region ap-southeast-2, public, no account needed.

| Collection | Captured | Licensor | Licence | Peninsula tiles |
|---|---|---|---|---|
| `auckland/auckland-part-1_2024/dem_1m/2193/` (also `dsm_1m`) | 2024-04-29 to 2024-06-26 | Regional Software Holdings Limited (producer Woolpert) | CC-BY-4.0 | BB31_10000_0101-0305, 0402-0405, 0503-0505; BC31_10000_0103-0105 |
| `auckland/auckland-south_2016-2017/dem_1m/2193/` (also `dsm_1m`) | 2016-09-21 to 2017-06-21 | Auckland Council (producer AAM NZ) | CC-BY-4.0 | BB31 0104-0105, 0201-0305, 0402-0405, 0503-0505; BC31 0103-0105 |
| `new-zealand/new-zealand/dem_1m/2193/BB31.tiff` (national mosaic) | 2008-2026 | LINZ listed as licensor | CC-BY-4.0 | Whole sheet, 705 MB |
| `new-zealand/new-zealand-contour/dem_8m/2193/BB31.tiff` | 2011 | LINZ (producer Geographx) | CC-BY-4.0 | 12.8 MB; described as "cartographic visualisation only… Not suitable for terrain analysis" |

- **Sheet coverage.** Topo50 sheet BB31 spans about lon 174.486-174.756, lat -36.945 to -37.271 (derived from item bboxes). That covers the peninsula down to about Waiuku; BC31 covers the southern end.
- **Tile format.** Each 1:10k tile is 4800 x 7200 px at 1 m, float32, LERC-compressed COG, nodata -9999, EPSG:2193, about 35 MB. The vertical datum is NZVD2016 and is not recorded in the file.
- **Lighthouse tile.** BB31_10000_0202 has bbox 174.5377, -37.0759, 174.5930, -37.0103. The lighthouse coordinates I used (about -37.0497, 174.5447, giving NZTM E 1737356, N 5898498) are my own approximation; confirm them.
- **Missing tiles.** Tiles 0401, 0501 and 0502 are absent in both surveys; I infer that is open sea.

**Steps**
1. Pick the play area as an NZTM2000 bounding box.
2. Read straight from S3 (verified working here with `pip install rasterio`, wheel 1.5.2 / GDAL 3.12.2, LERC supported):
```
BASE=/vsicurl/https://nz-elevation.s3-ap-southeast-2.amazonaws.com/auckland/auckland-part-1_2024/dem_1m/2193
gdalbuildvrt dem.vrt $BASE/BB31_10000_0202.tiff $BASE/BB31_10000_0203.tiff
gdalwarp -te 1736800 5896000 1740896 5900096 -tr 2 2 -r average -dstnodata -9999 dem.vrt dem_2m.tif
gdalinfo -mm dem_2m.tif
gdal_translate -ot UInt16 -scale <min> <max> 0 65535 -of PNG dem_2m.tif height.png
```
   Listing without an account: `aws s3 ls --no-sign-request s3://nz-elevation/` or `s5cmd --no-sign-request ls`.
3. Repeat with `dsm_1m`. DSM minus DEM gives canopy and building height: a real mask for shelter belts, tree clumps and sheds.
4. Derive slope, aspect and flow accumulation (`gdaldem slope/aspect`, or numpy) for scatter masks.
5. Ship the heightmap as raw little-endian Uint16 with a 2D predictor, or as an 8-bit PNG with height split across two channels. Browser canvas decoding of 16-bit PNG is 8-bit (my knowledge, not sourced).
6. Fill nodata and decide sea level. In my 1 km test window there was no nodata and the minimum was -1.9 m; I did not check how sea is represented further offshore.

**Precision.** Uint16 over the measured 286 m range is a 4.4 mm step, far finer than the roughly 20 cm LiDAR accuracy LINZ cites. 8-bit would give 1.1 m steps and visible terracing; do not use it for geometry.

**Licence obligations.**
- LINZ says it does not own the copyright to elevation or imagery, so the licensor must be named. Template [snippet]: "Sourced from the LINZ Data Service and licensed by (insert the licensor), for re-use under the Creative Commons Attribution 4.0 International licence."
- Short web form [snippet]: "Sourced from LINZ. CC BY 4.0", with a link to LINZ's attribution page.
- Proposed credit for the 2024 data: "Elevation: Sourced from the LINZ Data Service and licensed by Regional Software Holdings Limited, for re-use under the Creative Commons Attribution 4.0 International licence."
- CC BY 4.0 also needs a licence link and a note that the data was modified.
- I could not open the LINZ attribution page, and the template says "LINZ Data Service" although the data here comes from the AWS bucket. Check the wording before release.

**LINZ Data Service alternative.** Downloads need a free registration; web services need an API key; cropping to an area is offered. [snippet] The S3 route avoids both.

**Aerial imagery** (bucket `s3://nz-imagery`, CC-BY-4.0, read from STAC)
- **Auckland 0.075m Urban Aerial Photos (2024-2025):** licensor Auckland Council. Despite the name, its bbox spans the whole region (174.157 to 175.556, -37.295 to -36.023). A tile at the lighthouse area exists (BB31_1000_1711, 82 MB for one 480 x 720 m tile).
- **Auckland 0.25m Rural Aerial Photos (2024):** licensor NIWA. Its bbox stops at -37.173 south, so by that bound it cannot reach the southern third of the peninsula; 55 BB31 tiles exist.
- **Auckland 0.5m Rural (2010-2012):** licensor Auckland Council; covers BB31 and BC31.

**Is aerial imagery advisable as the ground texture?** Not as the close-up texture.
- 7.5 cm per texel is blurry at ground level.
- It bakes in shadows, parked vehicles, flattened trees and one season's colour.
- A 4 km square at native resolution is about 2.8 gigapixels.
- Use it downsampled to 1-2 m per pixel as a macro tint map, and offline as a source for masks (tracks, gorse patches, bare ground, paddock edges), blended with tiling detail textures. Attribution is required.

**Vector data**
- LINZ "NZ Building Outlines" is CC BY 4.0. [snippet]
- LINZ "NZ Fence Centrelines (Topo, 1:50k)" exists but holds only a selection of fences, so real paddock fencing must be traced from imagery or generated. [snippet]
- I did not confirm a shelter-belt layer.
- OpenStreetMap is ODbL: a game using it needs a credit (a splash or credits screen is accepted, and the URL openstreetmap.org/copyright must be printed). Shipping extracted OSM data may trigger share-alike on that data. [snippet] LINZ topo layers avoid that.
- LCDB v5.0 land cover (Manaaki Whenua, LRIS portal) is CC BY 4.0, 33 mainland classes. [snippet] The exact class names were not confirmed.

## World-building techniques (mostly my own knowledge; sources where marked)

- **Erosion.** With real 1 m LiDAR, gullies, farm tracks, dams and slips are already in the data, so simulation is only needed if you stay on noise terrain. In that case use droplet hydraulic erosion (Sebastian Lague's implementation, MIT; its example shows 70k iterations).
- **Scatter rules from masks.**
  - gorse on steep north-facing or neglected slopes
  - mānuka/kānuka and tree ferns in gullies (high flow accumulation)
  - rushes in wet flats
  - pōhutukawa on coastal cliffs
  - toetoe and flax on stream and dune margins
- **Shelter belts.** Lines along fence lines, across the prevailing wind. Te Ara: most are radiata pine or macrocarpa, and macrocarpa was preferred on coastal farms for wind and salt tolerance. [snippet] Shape the crowns wind-pruned.
- **Terracettes (sheep tracks).** A contour-aligned shader stripe from `fract(height / spacing)`, masked to slopes of roughly 25-40 degrees, with a small normal perturbation. No extra geometry; 1 m LiDAR will not resolve them.
- **Decals and vertex-colour stains.** Pugged mud at gateways and troughs, tyre ruts on tracks, bare stock camps under trees, slip scars on steep faces. Te Ara notes landslips on hill-country pasture as a signature NZ feature. [snippet]
- **Tracks.** Flatten the heightmap along splines and blend a gravel or dirt texture.
- **Ambient life.** Scrolling cloud-shadow texture multiplied over terrain, wind sway in the vertex shader for grass, toetoe and flax, bird flocks as instanced quads, surf line on the black-sand beach.

## Animal animation

- Core three.js `InstancedMesh` does not support skinning; each `SkinnedMesh` is its own draw call plus CPU bone updates. Forum reports put the bottleneck at skeleton updates for 100-1,000 skinned meshes. [snippet]
- **Under about 20-30 nearby animals:** plain glTF skins with `SkeletonUtils.clone`, a shared material, and animation resampled with `gltf-transform resample`.
- **Flocks:**
  - Bake bone matrices per frame into a data texture and sample it in an instanced vertex shader. One game-studio write-up notes the texture is sized by bone count, not vertex count (16 joints gives a 32 px tall texture). [snippet]
  - Or use `@three.ez/instanced-mesh` (MIT), which offers per-instance skeletons (`initSkeleton`, `setBonesAt`), LOD, shadow LOD and per-instance culling. Its internals and supported three.js version were not confirmed.
- **Distance LOD:** skinned near, 2-4 frame baked mid-range, static far.
- No phone benchmark was found for any of these.
- Free rigged farm animals: the Quaternius packs above (CC0). An OpenGameArt rigged sheep exists but is CC-BY-SA 3.0; avoid it.

## (e) Size impact

**Measured**
- Loader code: about +30 KB (GLB + Meshopt), +290 KB more for KTX2, +80 KB for Draco, all after compression.
- Heightmap for a 4.1 km square of the real 2024 DEM, Uint16 with 2D predictor and zlib:

| Grid | Samples | Size |
|---|---|---|
| 8 m | 512² | 0.13 MB |
| 4 m | 1024² | 0.35 MB |
| 2 m | 2048² | 1.13 MB (0.85 MB at 5-10 cm vertical steps) |
| 1 m | 4096² | 7.3 MB |

Plain gzip of raw Uint16 is about twice as large (2.63 MB at 2 m).

**Estimates (mine, not measured)**
- 110 stylised props with palette/vertex colours: 1-4 MB.
- 3-5 rigged animals with clips: 0.5-2 MB.
- 6-10 tree and plant species with LODs and 512 px textures: 1-3 MB.
- 5-6 terrain materials at 1024 px (colour + normal) in WebP: 2-4 MB.
- Macro colour map at 2048²: 0.3-0.8 MB.
- Small LDR sky: 0.2-0.4 MB.
- Likely total: the app grows from about 0.74 MB to roughly 6-15 MB. A photogrammetry or 2k-PBR route would be 30 MB or more.

## (f) Sources

**Read**
- https://github.com/linz/elevation (bucket, public access, MIT code / CC-BY-4.0 metadata)
- https://raw.githubusercontent.com/linz/elevation/master/docs/usage.md
- https://raw.githubusercontent.com/linz/elevation/master/docs/naming.md
- https://raw.githubusercontent.com/linz/elevation/master/docs/tiff-specification.md
- https://github.com/linz/elevation/tree/master/stac/auckland
- https://nz-elevation.s3-ap-southeast-2.amazonaws.com/catalog.json
- https://nz-elevation.s3-ap-southeast-2.amazonaws.com/auckland/auckland-south_2016-2017/dem_1m/2193/collection.json
- https://nz-elevation.s3-ap-southeast-2.amazonaws.com/auckland/auckland-part-1_2024/dem_1m/2193/collection.json (plus items BB31_10000_0202.json and BB31_10000_0402.json, and the 0202 .tiff read with rasterio)
- https://nz-elevation.s3-ap-southeast-2.amazonaws.com/auckland/auckland-part-2_2024/dem_1m/2193/collection.json (no BB31 tiles; not the peninsula)
- https://nz-elevation.s3-ap-southeast-2.amazonaws.com/new-zealand/new-zealand/dem_1m/2193/collection.json
- https://nz-elevation.s3-ap-southeast-2.amazonaws.com/new-zealand/new-zealand-contour/dem_8m/2193/collection.json
- https://github.com/linz/imagery
- https://nz-imagery.s3-ap-southeast-2.amazonaws.com/catalog.json (first 100k characters only)
- https://nz-imagery.s3-ap-southeast-2.amazonaws.com/auckland/auckland_2024_0.25m/rgb/2193/collection.json
- https://nz-imagery.s3-ap-southeast-2.amazonaws.com/auckland/auckland_2024_0.075m/rgb/2193/collection.json (start and end only, plus item BB31_1000_1711.json)
- https://nz-imagery.s3-ap-southeast-2.amazonaws.com/auckland/auckland_2010-2012_0.5m/rgb/2193/collection.json
- https://github.com/donmccurdy/glTF-Transform
- https://raw.githubusercontent.com/donmccurdy/glTF-Transform/main/packages/cli/src/cli.ts
- https://raw.githubusercontent.com/donmccurdy/glTF-Transform/main/packages/cli/src/transforms/toktx.ts
- https://github.com/zeux/meshoptimizer
- https://raw.githubusercontent.com/zeux/meshoptimizer/master/js/README.md
- https://raw.githubusercontent.com/zeux/meshoptimizer/master/gltf/README.md
- https://github.com/KhronosGroup/KTX-Software
- https://github.com/KhronosGroup/3D-Formats-Guidelines/blob/main/KTXArtistGuide.md
- three.js r170 docs: https://raw.githubusercontent.com/mrdoob/three.js/r170/docs/examples/en/loaders/GLTFLoader.html, .../loaders/KTX2Loader.html, https://raw.githubusercontent.com/mrdoob/three.js/r170/docs/api/en/objects/BatchedMesh.html
- npm package three@0.170.0 (file sizes and GLTFLoader source inspected locally)
- https://github.com/dgreenheck/ez-tree, https://raw.githubusercontent.com/dgreenheck/ez-tree/main/LICENSE, .../main/README.md
- https://github.com/agargaro/instanced-mesh
- https://github.com/SebLague/Hydraulic-Erosion
- https://github.com/princeton-vl/infinigen
- https://raw.githubusercontent.com/OSGeo/gdal/master/doc/source/programs/gdal_translate.rst
- https://github.com/KayKit-Game-Assets (repo list only; no licence shown)

**Search snippet only**
- https://kenney.nl/support, https://kenney.nl/assets/nature-kit, https://kenney.nl/assets/car-kit, https://kenney-assets.itch.io/car-kit, https://kenney-assets.itch.io/survival-kit
- https://quaternius.itch.io/lowpoly-animated-animals, https://opengameart.org/content/lowpoly-animated-farm-animal-pack, https://quaternius.itch.io/stylized-nature-megakit, https://quaternius.com/packs/stylizednaturemegakit.html, https://quaternius.itch.io/lowpoly-farm-buildings
- https://polyhaven.com/license, https://polyhaven.com/faq, https://docs.polyhaven.com/en/faq, https://github.com/Poly-Haven/Public-API
- https://docs.ambientcg.com/license, https://ambientcg.com
- https://poly.pizza/docs/press and third-party descriptions of its API
- https://kaylousberg.itch.io/kaykit-forest
- https://sketchfab.com/3d-models/pohutukawa-tree-10-5caf8c258c83483491b36301e7862ba5, https://sketchfab.com/3d-models/tree-fern-1-c6bc31d122c043a19346c90f5cbde40e, https://sketchfab.com/3d-models/nz-flax-10ec8061ccc04a9a92760ed1fff3d7eb
- https://help.sketchfab.com/en/articles/16152215-crediting-users-for-3d-model-downloads, https://sketchfab.com/developers/download-api/guidelines
- https://opengameart.org/content/oga-by-30-faq
- https://www.linz.govt.nz/products-services/data/licensing-and-using-data/attributing-elevation-or-aerial-imagery-data, https://www.linz.govt.nz/guidance/data-service/linz-data-service-guide/getting-started-lds, https://www.linz.govt.nz/guidance/data-service/linz-data-service-guide/web-services
- https://catalogue.data.govt.nz/dataset/nz-fence-centrelines-topo-1-50k2, https://catalogue.data.govt.nz/dataset/nz-building-outlines1
- LCDB: https://www.landcareresearch.co.nz/assets/Events/Link-series/LCDB_5.pdf, NIWA metadata record
- https://osmfoundation.org/wiki/Licence_and_Legal_FAQ, https://osmfoundation.org/wiki/Attribution
- https://extensions.blender.org/add-ons/sapling-tree-gen/, https://github.com/friggog/tree-gen, https://extensions.blender.org/add-ons/modular-tree/
- https://pypi.org/project/bpy/
- Blender bake docs (https://docs.blender.org/api/3.0/bpy.ops.object.html) and the glTF vertex-colour issue https://projects.blender.org/blender/blender-addons/issues/105278
- https://arxiv.org/abs/2508.08228 (LL3M)
- https://gist.github.com/zeux/b48678a44944187c16f55ad6cca45e78 and blog comparisons of Draco vs Meshopt
- three.js forum threads: https://discourse.threejs.org/t/animated-instanced-skinned-meshes-gltf/41958, https://discourse.threejs.org/t/optimization-of-large-amounts-100-1000-of-skinned-meshes-cpu-bottlenecks/58196
- https://developer.playcanvas.com/user-manual/optimization/guidelines/
- https://teara.govt.nz/en/shelter-on-farms, https://teara.govt.nz/en/soil-erosion-and-conservation, https://en.wikipedia.org/wiki/Terracette
- ez-tree coverage: https://www.cgchannel.com/2025/04/ez-tree-is-a-lightweight-free-open-source-tree-generator

## (g) Not verified

- Full licence pages of Kenney, Quaternius, Poly Haven, ambientCG, Poly Pizza, Sketchfab, OpenGameArt and KayKit (hosts blocked). The KayKit Forest pack licence is unconfirmed.
- Whether any Quaternius pack contains a sheep, and its real animation list; whether any CC0 pack has a tractor.
- Licences and triangle counts of the individual Sketchfab NZ plant models; whether a CC-licensed cabbage tree exists there (several cabbage tree models appeared without licence information).
- Exact LINZ attribution wording, and whether it differs for data taken from the AWS bucket or for the national mosaic.
- The AWS Open Data registry page itself (blocked); public access was confirmed by the LINZ README and by actual anonymous downloads.
- Why the Auckland South 2016-17 and Part 1 2024 collections differ, and which is better over the peninsula. I only sampled one 2024 tile.
- How the DEM represents sea, cliffs and the harbour edge.
- Whether the 0.075 m imagery covers the entire peninsula (one tile confirmed; the collection bbox reaches -37.295).
- The licence of ez-tree's bundled bark and leaf textures; its triangle counts.
- Whether Blender, GDAL binaries or KTX-Software install cleanly in this container. Only the rasterio wheel was tested.
- Any controlled phone benchmark for Draco vs Meshopt decode, skinned vs baked-animation crowds, or per-prop triangle budgets.
- LCDB class names, a LINZ shelter-belt layer, and LINZ Data Service export formats.
- NZ farm visual references for pugging, troughs and kānuka gullies (those points are from my own knowledge).

To re-check the provider licences directly, these hosts would need allowing in the session's network settings: kenney.nl, quaternius.com, polyhaven.com, docs.ambientcg.com, poly.pizza, sketchfab.com, kaylousberg.com, opengameart.org, www.linz.govt.nz, registry.opendata.aws.
