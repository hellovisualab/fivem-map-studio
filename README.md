# LABSEVE7 Tools

A visual minimap editor for FiveM (GTA V) servers. Design custom minimaps in the browser — zones, labels, images and markers — then export a drop-in FiveM resource as a ZIP.

![stack](https://img.shields.io/badge/React_19-TypeScript-blue) ![tailwind](https://img.shields.io/badge/TailwindCSS_4-38bdf8) ![konva](https://img.shields.io/badge/Konva-canvas-orange) ![supabase](https://img.shields.io/badge/Supabase-auth_%2B_db_%2B_storage-3ecf8e)

## Features

- **Landing page** with hero, feature grid and Free / Supporter plan cards
- **Auth & dashboard** – register / login, saved projects with thumbnails, activity history, plan & storage usage
- **Project creator** – name your project, choose a base map preset (GTA V Color, Original, Satellite, Real Map) or upload your own
- **Cayo Perico** – optionally add the heist island south-east of Los Santos (on project creation or later under *Map settings → Islands*). The canvas grows to include a stylized island in your map's colors; zones, markers and labels drawn on it export with real GTA coordinates, and the resource streams the island in-game (game build 2189+)
- **Canvas editor (Konva)** – zoom (wheel / pinch), pan (hand tool, space-drag, middle mouse), optional grid, live pixel + GTA world coordinates
- **Tools** – select, move, text, image, rectangle zone, line, polygon zone, marker, paint color, undo / redo, delete
- **Point editing** – double-click a zone or line (or press `Enter`) to drag its points, drag an edge's middle dot to add one, `Alt+click` / `Delete` to remove one; points snap to other zones' corners and edges so neighbouring territories share borders
- **Smart guides & snapping** – moving elements snaps their edges and centres to other elements and the map frame (pink guides), or to the grid; toggle *Snap* in the status bar, hold `Alt` to move freely
- **Copy / paste** – `Ctrl+C` / `Ctrl+X` / `Ctrl+V`, also between projects and tabs; pasting a screenshot from the clipboard adds it as an image
- **Easy-to-use workspace** – one side panel with *Design* and *Layers* tabs, collapsible property sections that remember their state, a floating quick-action bar above the selection (edit points, duplicate, copy, front / back, lock, delete), a right-click menu, a *Start your map* card on empty projects, hints for the active tool and a shortcuts sheet (`?`)
- **Layers panel** – show/hide, lock, drag to reorder, bring forward / send backward, search
- **Map styles & effects (Photoshop-like)**
  - One-click style presets: Clean, Neon Purple, Inferno, Blood, Ice, Miami, Gold, Noir, Toxic
  - Color grading: brightness, contrast, saturation, hue shift, grayscale, invert
  - Color tint and two-color gradient overlay, each with a blend mode (multiply, overlay, screen, soft light, color…)
  - Outer glow / aura around the island silhouette, with color, size, density and opacity
  - Sea removal by color key for opaque textures, and transparent background for alpha exports
  - Per-element effects: blend mode, drop shadow / glow, and **clip to map shape** (flags, textures and zones masked to the island)
- **Radar overlay effects** – 26 animated effects in four groups (*light*: neon glow, light trails, plasma, electric arcs, breathe, pulse, rgb flow, police lights · *radar*: radar sweep, sonar ping, tactical hud, heartbeat, hologram, digital rain · *weather*: fire, smoke, rain on glass, snowfall, frost · *screen*: glass shine, vignette, crt screen, night vision, vhs camcorder, signal loss, glitch), each with its own strength, plus 12 one-tap scenes that combine them. They play on the minimap, the expanded radar and the full-screen pause-menu blip map, previewed on in-game mock-ups of each and exported as a NUI page that follows whichever map is on screen
- **Elements**
  - Text: content, size, 20 fonts (Bebas Neue, Anton, Bangers, Permanent Marker, Great Vibes, Cinzel…), style, letter spacing, uppercase, color, outline, shadow, rotation, quick styles
  - Zones: gang / police / safe / custom with color, transparency, border, name, description
  - Images: PNG / JPG / WebP with scale, rotate, move
  - Lines: width, dashed, arrow head
  - Markers: police, hospital, bank, shop, garage, custom icon → mapped to FiveM blip sprites
- **Export FiveM Resource** – generates `fxmanifest.lua`, `client.lua`, `server.lua`, `config/` (Lua + JSON positions in world coordinates), `stream/` (the 2×3 map tiles as native `minimap_sea_R_C.ytd` files, ready for the game), `textures/` (the same map as PNG) and an optional `html/` NUI page that animates the chosen effects over the in-game minimap, expanded radar and pause-menu map, zipped for download
- **Import** – PNG / JPG / WebP / DDS (DXT1/3/5 decoded in-browser) and `.ytd` files, split tiles (`*_X_Y.*` auto-stitched) and ZIP archives; dropping an exported resource ZIP on the import page restores its whole project, images included
- **Autosave** on every change (debounced), `Ctrl+S` manual save, `beforeunload` guard
- **Plans** – Free (1 export / day) and Supporter (unlimited); limits enforced in the export dialog
- **Responsive** – desktop side panels, tablet toggles, mobile horizontal toolbar with bottom sheets

## YTD Optimizer

`/tools/ytd` opens `.ytd` dictionaries (and PNG / JPG / WebP / DDS files or ZIPs), shows every texture with its size and
format, and exports smaller `.ytd` files. Textures with mipmaps shrink by dropping the largest levels, without
recompressing; uncompressed or oversized ones are encoded to DXT1 / DXT5. Each texture can have its own limit.

## Handling Editor

`/tools/handling` starts from a preset or from your own `handling.meta` (any number of vehicles). Only the values you
change are rewritten: the other vehicles, `SubHandlingData` and extra fields of your file stay as they were. The exported
resource can include `/tryhandling`, which applies the values to the vehicle you are sitting in without a restart.

## Prop Creator (FiveM props)

`/tools/props` builds addon props and exports them as a ready-to-run FiveM resource.

- **Modeler (Blender-style)** – object / edit mode (`Tab`), vertex / edge / face selection (`1 2 3`), click, box and loop
  selection, `G R S` with axis constraints, typed values and snapping, extrude, inset, loop cut, subdivide, merge, fill,
  dissolve, separate / join, normals tools, primitives (`Shift+A`), material slots with colour, textures (box or mesh
  UVs), metallic, roughness, glow and opacity, undo / redo, a 3D cursor and a navigation gizmo. Objects can be marked
  **Collision** to draw the collision by hand, or **Helper** for boolean cutters that are not exported. Models save as
  `.l7model.json`; imported GLB / OBJ / FBX / STL props can be converted into editable meshes.
- **Modifiers** (non-destructive, applied on export) – Array, Radial Array, Bevel, Boolean (difference / union /
  intersect with another object), Decimate (collapse / planar), Mirror, Solidify, Subdivision Surface, Triangulate,
  Weld, Wireframe, Cast, Displace, Simple Deform (twist / bend / taper / stretch) and Smooth.
- **Phones and tablets** – the pack view shows the viewport first with Props / Prop / Collision / LODs tabs and
  foldable sections; the modeler has a bottom tab bar with a sliding properties sheet, tap to select, one-finger orbit,
  long press for the tools menu, touch drags for move / extrude / inset with Confirm / Cancel buttons. On wider screens
  the properties sidebar can be hidden with `N`.
- **Native export** – no Blender, Sollumz or CodeWalker step: every prop becomes a `stream/<prop>.ydr` (Z-up geometry,
  shaders, embedded DXT textures, optional LODs and the embedded collision – box, sphere, convex hull or BVH mesh with a
  chosen surface material) and the pack gets a `stream/<pack>.ytyp` with the archetypes (bounds, draw distance,
  static / dynamic flag), `fxmanifest.lua` (`DLC_ITYP_REQUEST`), spawn / delete commands, and CodeWalker XML + DDS,
  GLB and model sources for further editing. The writers in `src/lib/gta/` produce the same bytes as CodeWalker.

## Keyboard shortcuts

| Keys | Action |
| --- | --- |
| `V` `H` `T` `I` `Z` `L` `P` `M` `C` | Select · Move · Text · Image · Zone · Line · Polygon · Marker · Paint |
| `Ctrl+Z` / `Ctrl+Shift+Z` (`Ctrl+Y`) | Undo / Redo |
| `Ctrl+S` | Save |
| `Ctrl+C` / `Ctrl+X` / `Ctrl+V` | Copy / cut / paste (works across projects; pastes clipboard images too) |
| `Ctrl+D` | Duplicate selection |
| `Ctrl+A` | Select all |
| `Ctrl+E` | Export |
| `Delete` / `Backspace` | Delete selection (while editing points: the selected point) |
| `Esc` | Cancel drawing / stop editing points / clear selection |
| `Enter` | Finish polygon or line · edit the points of the selected zone or line |
| Double-click a zone or line | Edit its points (`Alt+click` a point to remove it) |
| `Alt` while dragging | Move without snapping |
| `G` | Toggle grid |
| `+` / `-` / `Ctrl+0` / `Shift+1` | Zoom in / out / 100% / fit |
| `[` / `]` (`Shift` = to back / front) | Reorder layer (`Shift` works on the whole selection) |
| `?` | Keyboard shortcuts sheet |
| Right-click | Context menu for the selection or the map |
| Arrow keys (`Shift` = 10px) | Nudge selection (or the selected point) |
| `Space` + drag / middle mouse | Pan |

## Getting started

```bash
npm install
npm run dev
```

Open <http://localhost:5173>. The app picks where to store accounts and projects when it starts: the PHP API if it answers, then Supabase if it is configured, and otherwise **local mode**, where everything stays in the browser (IndexedDB) and works offline out of the box. `VITE_DATA_MODE` forces one of them, and the status bar shows which is in use.

### Hosting with the PHP API (Apache + MariaDB / MySQL)

1. `npm run build` and upload the contents of `dist/` to the `fivem-map-studio/` folder of your site. For another folder or a domain of its own, build with `VITE_BASE_PATH=/folder/` (or `/`).
2. Give the API its database through the environment variables read in [`public/api/_bootstrap.php`](public/api/_bootstrap.php). Tables are created and upgraded on the first request.
3. Uploaded images go to a folder next to `dist/`, outside what a new build overwrites; `FMS_UPLOADS_DIR` changes it. PHP must be able to write there.

### Connecting Supabase

1. Create a Supabase project and run [`supabase/schema.sql`](supabase/schema.sql) in the SQL editor.
2. Create a **public** storage bucket named `assets`.
3. Copy `.env.example` to `.env.local` and set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
4. Restart `npm run dev`. The status bar will show "Supabase".

Auth uses Supabase email/password; enable it in *Authentication → Providers*. Disable "Confirm email" while developing if you want instant sign-in.

## Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the Vite dev server |
| `npm run build` | Type-check and build for production (`dist/`) |
| `npm run preview` | Preview the production build |
| `npm run lint` | Run oxlint |

## Project structure

```
src/
├─ components/
│  ├─ editor/      MapCanvas (Konva), Toolbar, LayersPanel, PropertiesPanel, TopBar, StatusBar, Export/Import dialogs
│  ├─ landing/     Hero backdrop
│  ├─ layout/      Navbar
│  ├─ modeler/     Prop Creator modeler: viewport, panels, menus
│  └─ ui/          Button, Modal, Toast, Logo
├─ hooks/          useShortcuts
├─ lib/
│  ├─ gta/         Native GTA V writers: RSC7 resources, .ydr drawables, bounds (.ybn data), .ytyp, .ytd, DXT
│  ├─ modeler/     Modeler document, mesh editing operations, primitives, modifiers, three.js conversion
│  ├─ data/        DataService interface + PHP API, Supabase and IndexedDB implementations
│  ├─ basemaps.ts  Procedural base-map presets (rendered in-browser, no external assets)
│  ├─ exporter.ts  FiveM resource ZIP generator
│  ├─ importer.ts  PNG / tiles / ZIP import & stitching
│  ├─ render.ts    2D renderer used for textures and thumbnails
│  └─ geometry.ts  Pixel ⇄ GTA world coordinate conversion
├─ pages/          Landing, Auth, Dashboard, NewProject, Editor
├─ store/          Zustand stores (auth, editor document + history)
└─ types.ts        Document model
```

## Exported resource layout

```
<name>/
├─ fxmanifest.lua
├─ client.lua            zone + marker blips, map overlay driver, /minimapoverlay
├─ server.lua
├─ config/
│  ├─ config.lua         Config.Zones / Config.Markers / Config.Labels (vector2/vector3)
│  ├─ zones.json · markers.json · labels.json · positions.json
│  └─ project.json       re-importable studio project (its images in images/)
├─ stream/
│  └─ minimap_sea_0_0.ytd … minimap_sea_2_1.ytd
├─ textures/
│  ├─ minimap_full.png
│  ├─ minimap_sea_0_0.png … minimap_sea_2_1.png
│  ├─ cayo_perico.png    only when the project includes Cayo Perico
│  └─ README.txt
└─ html/                 optional map overlay: index.html · overlay.js · script.js · style.css
```

The `.ytd` files are written in the browser (`src/lib/gta/ytd.ts`) with DXT1 or DXT5 textures and mipmaps, up to 2048 px per tile. Turn *Game-ready .ytd files* off to pack the PNG tiles yourself.

Pixel ↔ world conversion uses the vanilla minimap grid from `minimap.ymt`: six 4500-unit tiles starting at X −4140 / Y 8400, i.e. X −4140…4860 and Y −5100…8400 (editable per project under *World bounds*). Projects saved with the old approximate bounds are migrated automatically when opened.

### Radar overlay

The effects are painted by one plain-JS runtime (`src/lib/overlayRuntime.js`) that both the editor preview and the exported `html/overlay.js` run, so the preview matches the game. They play on three maps, each switchable in the editor (*Plays on*) and in `Config.Overlay` (`Radar`, `Bigmap`, `PauseMap`):

- **Minimap** – the radar in the bottom-left corner (size as measured by [fivem-minimap-anchor](https://github.com/glitchdetector/fivem-minimap-anchor)).
- **Expanded radar** – the bigger radar shown while `IsBigmapActive` (Z in GTA Online; size as used by [Boost-DynamicHud](https://github.com/boostless/Boost-DynamicHud)).
- **Pause map** – the full-screen blip map on the pause menu's MAP tab. Where the game reports the map page's context (`MAP_CanZoom`) the effects hide on the other tabs; otherwise they stay while the pause menu is open.

Every 150 ms `client.lua` works out which map is on screen, computes its rectangle from the screen resolution and safe zone (on screens wider than 16:9 the HUD stays in a centred 16:9 area) and sends it to the NUI page, which draws the effects on a canvas right over that map at 30 fps (`Config.Overlay.FPS`), lowering its resolution when a PC can't keep up. The overlay hides with a hidden HUD or radar, player switches and screen fades, and can be toggled per player with `/minimapoverlay`. Everything is configurable in `Config.Overlay` (maps, effects, intensity, strength per effect, speed, both colors, and an `Adjust` offset for servers that move the radar). The NUI page draws on top of the game's maps; it cannot recolour the map pixels themselves.

### Cayo Perico

The island lies outside the `minimap_sea` grid, so the game shows it with its own island map. When a project includes Cayo Perico the export adds `Config.CayoPerico` and a client thread that, within 2000 m of the island, calls `SET_ISLAND_ENABLED("HeistIsland")` and `SET_USE_ISLAND_MAP` (the same switch GTA Online uses). The `minimap_sea` tiles contain only Los Santos; your island design goes to `textures/cayo_perico.png`, and island zones / markers become blips tagged `region = "cayo_perico"`. The server needs `sv_enforceGameBuild 2189` (or newer) in `server.cfg`.

## Notes

- Base map presets are generated procedurally at runtime (stylized San Andreas silhouette) to avoid shipping copyrighted Rockstar textures. To use the **real GTA V maps**, drop your own textures (a single image or the `minimap_sea_*.dds` / `.png` tiles exported from OpenIV) into `public/maps/Color/`, `original/`, `satellite/`, `real-map/`, `real-map-down/` — the build decodes, stitches and optimizes them, and they replace the stylized presets automatically. See [`public/maps/README.md`](public/maps/README.md) for details, or upload a minimap per project via *Custom Upload*.
- Payments are not wired up; the Supporter upgrade in the dashboard simulates a successful checkout so the plan logic can be tested.
- LABSEVE7 Map Studio is a community tool and is not affiliated with Rockstar Games or Cfx.re.
