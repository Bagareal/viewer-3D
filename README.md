# Viewer 3D

A 3D viewer that runs entirely in the browser: load a 3D file, pick the point of view and save an image of that view with its masks, export a camera move as keyframes with their masks and a reference video, or place the product in a photo, in its perspective. Handy as a position reference for AI image and video generation.

**👉 Open the tool: https://bagareal.github.io/viewer-3D/**

## Privacy
Files are read and converted locally, by your browser. Nothing is sent to GitHub or to any server, and the file is gone when you close the tab. Only the page's code is public. The one exception is a STEP file above the browser limit when the page is served by a conversion server (see [Installing the conversion server](#installing-the-conversion-server-on-your-own-server-optional)): the page asks first, and the file goes only to that server.

## Supported formats
STEP / STP, IGES, GLB / GLTF, OBJ, STL. Photos for the Photo mode: JPEG, PNG, WebP.

**STEP: up to about 100 MB.** Above that the browser runs out of memory to read the file (the page warns you before trying). First convert the STEP to **GLB**, for example with [STEP2GLB](https://github.com/Bagareal/step2glb) (portable, no installation), keeping the parts separate: the GLB opens instantly, even when heavy, and keeps the parts list and the exploded view.

## How to use
The panel on the right has two tabs. **Model** is about the product: how it looks, how it stands, which parts are shown. **Create** is about what you export, in three modes: **Packshot** (an image of the product), **Photo** (the product placed in a photo) and **Video** (camera moves). The **?** button opens the built-in help, and the menu next to it switches the language (English, French or Italian; the last one picked is remembered).

The screenshots use a small example cube made of three parts (Body, Lid, Knob) and an example photo.

### 1. Load a file
**Load a 3D file** (button), or drag and drop the file onto the window.

![The start screen](docs/img/1-load.png)

Then move around: hold left click to orbit, scroll to zoom (or use the zoom card at the bottom), hold the wheel button to pan, right click for the menu on the model (see below). Click a part on the model to find it in the list. The **orientation cube** at the top right turns with the view: click a face, an edge or a corner to look at the product from that side.

### 2. Model tab: look, position, parts
![The Model tab, with the exploded view at 75%](docs/img/2-model.png)

- **Look**: the **Image type** is the shaded **Render** (neutral grey or the file's colours), the **Depth** map (white = near) or the **Lines** drawing. **Background**: grey, white or transparent, used for the saved images and videos (in the view it always stays dark). **Show the floor** adds a floor under the product in Render images.
- **Product position**: **This is the front** (turn the camera until you see the front of the product, upright, then click; it is remembered for this file name, in this browser), **Turn by 90°** to straighten a product that comes in lying down, and **Left drag turns** to turn it on a single axis (X, Y or Z, with Reset). Axes follow the CAD convention: Z is vertical. **Original orientation** gives back the file's own. **Real height of the product** (in cm) sets the size of the mannequin of the scale reference (see below); the page guesses the unit of the file (STEP and STL in mm, GLB and OBJ in m), so check the value and correct it if needed. It is kept for this file name, in this browser.
- **Parts**: the list shows the file's tree, with a search box. Untick to hide a part, **Solo** to isolate it, **Show all** to go back; hovering a name lights the part up in orange.
- **Part opacity**: click a name in the list (or the part on the model), then move the slider to make it see-through and show what is inside it (a clear bowl, a cover). Each part keeps its own opacity, shown next to its name; **Make all opaque again** resets them. Clicks on the model go through parts below 50%, to reach what is inside. The shaded render and its exports follow the opacity; the **Depth** map and the **Lines** drawing draw those parts solid (a part at 0% is left out).
- **Interior light**: for the chosen part, **Off** darkens what is seen through its openings (slits, holes), like in a closed cabinet, so an AI reads them as openings; the rest of that part and the other parts do not change. It is done by looking, around each point of the part, for closer surfaces on two opposite sides (above and below a slit); **Radius** is how far it looks, in % of the product's size (at least half the width of the opening). It applies to the shaded render, the saved images, the transparent PNG and the video frames; the masks, Depth and Lines are not affected.
- **Exploded view**: like a technical exploded drawing. The largest part (the body) stays; every other part leaves along one of the product's six axes, on the side it sticks out of the body the most (a part underneath goes down, a handle on top goes up). Parts leaving on the same side keep their order, the outer ones going further, without going through each other. The directions follow the product, even turned. Parts fully inside the body leave by the nearest side, through its wall. **All parts** explodes everything, **Chosen parts** only the parts or groups marked ✦ in the list. A part always moves as one piece, even when the GLB stores it in several pieces (one per colour, or one per face in files made by STEP2GLB before 1.2).
- **Groups and moving parts**: parts that go together (a door with its handle and screws, a shelf with its plates and screws, a drawer) become one **group**, which can be hidden in one click and moved. **+ New group**, then choose the parts in one of two ways. **Click**: click a part on the model (or its name in the list) to put it in or take it out; left drag still orbits. **Rectangle**: left drag a rectangle on the view, the parts lying fully inside it go in; with **Visible parts only** (on by default) only those that can be seen there, not the back panel hidden behind a door. With **Add screws and attached parts by themselves** (on by default), the small parts holding on to the chosen ones come in too, chain after chain (the screws, then the handle they hold): a part comes in when it is much smaller (under 35% of the size) than the chosen part it touches and touches no big part left out of the group. A small part that also holds on to a big part left out (a hinge, a screw into the side panel) is shown in **purple**: click it, or **Also add the unsure ones**. Blue = in the group. **Create the group** (Esc cancels). The eye button next to a group hides or shows all its parts; **Edit the parts** chooses them again; **Delete the group** frees them (one part belongs to one group at most).
- **Move** of a group: **Still**, **Door** (turns on a vertical hinge: on the side where the hinges are, otherwise the side away from the handle, otherwise the outer edge of the body; it opens outwards, on the outer face; **Other hinge side** and **Reverse** fix the guess; **Angle at 100%**, 100° by default), **Flap** (turns on its bottom edge, 90° by default; **Other hinge side** puts the hinge at the top), **Drawer** (slides out on the side where it is flush with the body; **Travel at 100%** in % of its own depth, **Other direction** tries the next of the six directions), **Free** (a 3D handle on the model: arrows to move, rings to turn, **Put it back** to start again; that position is the 100%; **Pivot: click on the model** sets the point the rings turn the group around, snapping to a nearby corner, and the group keeps its pose when the pivot changes; **Pivot at the centre** goes back to the middle of the group; the pivot is kept with the group and used by the video's in-between frames). **Amount** goes from 0% (at rest) to 100%: the view, the Packshot image, the Photo scene and every mask follow it; **All at rest (0%)** closes everything. The moves are computed in the product's own axes, so they stay right when the product is turned, and they come on top of the exploded view. Groups, moves and amounts are remembered for this file name, in this browser.

### 3. Create tab, Packshot: an image with its masks
![The Packshot mode, 4:5 frame](docs/img/3-packshot.png)

- **Quick views**: front, back, and 3/4, side, high angle and low angle, each one from the left and from the right (plus back 3/4 left and right). They keep the zoom you chose, so the same framing can be taken from another angle.
- **Zoom card** at the bottom of the view: **−** and **+** zoom in steps, the percentage is the current zoom (100% = the product fitted in the frame) and a click on it goes back to 100%. The mouse wheel works as before and updates the percentage.
- **Focal lengths** from 24 to 105 mm, and an **image format** (free, 1:1, 4:5, 3:2, 16:9, 9:16) shown as a frame on screen: what is inside the frame is what is saved.
- **Saved views** keep a framing so you can apply it to other products; they can be exported and imported as a file.
- **Save the image** (under Export): what is inside the frame, 2000, 3000 or 4000 px on the long side. JPEG, or PNG for transparent background, depth and lines. Each image comes with two **masks**, always PNG, with the same camera, framing and size in pixels as the image: `<name>_mask.png`, the visible parts opaque on a transparent background (the main one, ready for cutting out), and `<name>_mask_bw.png`, the same in black on white. Edges are antialiased: the mask is drawn as if at twice the size, in four tiles at the image's own size with the very same camera (its view split in four), and every 2 × 2 pixels are averaged, so edge pixels get in-between values that follow how much of them the product covers. Nothing is zoomed, centred or cropped on the silhouette. Openings where the background shows through the product stay transparent (white in the black and white one). Hidden parts and the exploded view are followed. Use the masks as exported: a threshold or a selection without antialiasing brings the jagged edges back. When a part is see-through (Part opacity), `_mask.png` and `_mask_bw.png` count it as solid (a part at 0% is left out) and a third mask is added, `<name>_mask_alpha.png`: the same, where each part covers as much as it lets through in the render (a closed see-through part is crossed twice, front and back wall, so a part at 25% with nothing behind it gives about 44%). The image and its masks come in one ZIP file, `<name>.zip`, together with the scale reference (see below).

### 4. Create tab, Video: camera moves for AI video
![The Video mode: camera moves, keyframes and export](docs/img/4-video.png)

The framing block (focal length, image format, saved views) is the same as in Packshot. Then:

- **Camera moves**: 10 ready-made moves (orbits, push in, pull back, crane up, top to 3/4, side tracking, low hero, descending arc), defined relative to the product: 0° = the front view, distance 1 = whole product in the frame. Picking a move plays it at once (**Preview** to play it again), the keyframe buttons show each keyframe. For push in and pull back, first click the part to aim at on the model.
- **Export**: three buttons. **Frames** downloads the keyframes (with the chosen format, image type and size) and the two masks of each keyframe (same as for Save the image), **Video** only the MP4 reference video, **Everything** both. Each export downloads one ZIP file: `<file>_PUSH_frames.zip`, `<file>_PUSH_video.zip` or `<file>_PUSH_all.zip`. The MP4 covers the whole move (1080p or 4K, 5 s per clip, 30 fps, rendered frame by frame so it is always smooth; solid background, as MP4 has no transparency; Chrome, Edge or Brave). Inside the ZIP, file names follow the 3D file and the move: `<file>_PUSH_1.jpg`, `<file>_PUSH_1_mask.png`, `<file>_PUSH_1_mask_bw.png` (and `<file>_PUSH_1_mask_alpha.png` when a part is see-through), `<file>_PUSH_2.jpg`…, `<file>_PUSH_video.mp4` (a move of My moves uses its name).
- **Aimed point**: by default a move aims at the middle of the product (or at the clicked part for push in and pull back). Set the height aimed at the start and at the end of the move (0% = base, 100% = top), or click **On model** and then a point of the product (the slider then fine-tunes its height). The keyframes in between go from one point to the other, so a different start and end point gives a tilt; **Auto** gives back the move's own. Numbered dots on the view show where each keyframe aims (green = start, red = end); they never appear in the exported images.
- **Distance**: the camera distance at the start and at the end of the move, from 10% to 250% (100% = the whole product fills the frame, less = closer, more = farther). The keyframes in between go from one distance to the other; **Auto** gives back the move's own. The camera dollies in or out: the focal length does not change, so the perspective does.
- **My moves**: camera moves made by hand. **+ New move**, frame with the mouse and press **+ Keyframe** at each position (it is added after the selected keyframe; **Replace**, **Delete** and the **Distance** slider act on the selected one). **Aim at a point** turns the camera towards a clicked point without moving it. **Copy this move** starts from a ready-made move, with its aimed points and distances. Saved moves are relative to the product's size and front, so they fit any product; they stay in the browser and can be exported / imported as a JSON file (dropping the file on the window works too). Export works as for the ready-made moves.
- **Moving parts**: when a group has a move, this box appears under the keyframes. Click a keyframe, then set how far each group is at that keyframe (e.g. the door at 0% at the start, 100% at the end). Every camera move has its own amounts, and every keyframe of it keeps its own value for each group: changing one changes only that keyframe of that move; a move nobody has set starts with every part at rest. **All at rest in this move** (under the parts) puts every part at rest in all the frames of the current move only. A new keyframe starts from the values of the previous one, so changes in the Model tab do not touch frames that already have values. Between two keyframes the parts move with the camera, with the same smoothness; the keyframe pictures, the exported frames, their masks and the MP4 follow them. The amounts belong to the groups of the file and follow their keyframe when keyframes are added, deleted or moved. Outside the Video mode, the amount of the Model tab is used again. The framing of the moves is measured with every part at rest, so an opening door does not shift the camera.

### 5. Create tab, Photo: the product in a photo
![The Photo mode: the perspective square on an example photo](docs/img/5-photo.png)

Puts the grey product into a photo of a setting, with the photo's perspective. See the next section.


### Scale reference (in every export)
Every export also holds one more picture, `<file>_scale.jpg`: the product and a grey mannequin 175 cm tall side by side, seen from the front (orthographic view, so heights compare exactly), with a dashed line at the height of the mannequin and one at the height of the product, and a ground line. It is meant for the AI generator, to give it the size of the product next to a person of average height. It is always the neutral grey render, whatever the Look panel says, in its own framing (not the one of the view), and it follows the product as it stands: parts hidden, exploded view, groups and moving parts, orientation. The mannequin never appears in the other images, the masks, the video or the photo scene. Its size comes from the **Real height of the product** field of the Model tab (Product position).
- Packshot: `<name>_scale.jpg` in the image's ZIP. Video: `<file>_scale.jpg` in each ZIP (frames, video or everything), made once for the whole export. Photo: `<name>_SCENE_scale.jpg` in the scene ZIP, at the product's real size (the Size slider of the scene does not change it).

## Undo and selection
- **Ctrl + Z** undoes the last change, **Ctrl + Y** (or **Ctrl + Shift + Z**) does it again; the **↶ ↷** buttons at the top left of the view do the same. It covers hidden parts, opacity, interior light, the exploded view, the product's position, groups and their moves (including the amounts at each keyframe), saved views, My moves, the keyframes being edited and the Photo scene. The camera (orbit, zoom) and the look settings are not part of it. One slider drag is one step. Opening another file starts the list again.
- **Ctrl + click** (Cmd + click on a Mac) or **Shift + click** on a part of the model adds it to the choice or takes it out; in the list, **Ctrl + click** on a name does the same and **Shift + click** chooses the range from the last one clicked. The part opacity and the interior light then act on all the chosen parts, and **New group** in the right-click menu takes them all.

### Shortcuts
| Keys | What it does |
| --- | --- |
| Ctrl + Z | Undo |
| Ctrl + Y, Ctrl + Shift + Z | Redo |
| Ctrl (Cmd) or Shift + click on the model, Ctrl + click in the list | Add a part to the choice, or take it out |
| Shift + click on a name | Choose the range of parts from the last one clicked |
| Esc | End what you were doing (group being made, pivot, handles, menu) |
| Left drag, wheel, wheel button, right click | Orbit, zoom, pan, menu |
| Space + drag (Scene) | Move the photo |
| Enter in a name field | Confirm (group, view, move) |

The same list is in the **?** help, under **Shortcuts**.

## Right-click menu

Right click on the model (Model tab, Packshot, Photo and Video) opens a radial menu around the cursor; what it offers depends on what is under the cursor. The wheel button pans; in Photo, right drag still turns the product. Each side card opens right beside its button, on the line from the middle of the menu through the button (below Interior light, up and to the right for Groups), centred on it, and stays inside the view.

- **New group** (then a naming bar at the bottom of the view), **Groups ›** (choose or add this part to a group), **Movement ›** and **Pivot** (groups only: a single part that must move first becomes a group), **Opacity ›**, **Interior light ›**, **Solo**, **Hide**, **Show all** (in Video: **New frame**), **Cancel**.
- Side menus open on hover. The switch in the middle chooses **Piece** or **Group** as the target when the part belongs to a group.
- In Video, **Movement** sets the amount for the selected frame only.
- In Video, moving a group with its arrows sets it at the selected frame (or at the frame you add next if none is selected); the other frames keep their values. The arrows are hidden while a frame or the preview plays.
- **Free** shows the 3D arrows on the model, in every mode. **Pivot** shows only a cross cursor: click the point on the model and the rings to turn the group around it appear. A click in the empty (or Esc) takes the arrows, rings and cross off the view; the pivot stays with the group.
- Like in Fusion, a click in the empty (or Esc) ends what you were doing: nothing stays chosen. Clicking a part of a group chooses that group, clicking any other part leaves the previous group; changing tab leaves nothing chosen.
- **Pivot** works on any group: a still group becomes a free move at once, then click the point and the rings to turn it appear (a door, flap or drawer asks first, because it loses its own settings). On a group that is already a free move, a click on **Pivot** brings the rings back at once around the pivot it already has, in every tab. Pointing at **Pivot** opens its own menu: **Show the rings**, **New pivot** (a bar at the top says to click the point on the model; Esc cancels) and **Back to the centre**. A small orange ball marks the pivot of the chosen free group, and the Model tab says whether the pivot was chosen by you or is at the centre. **Movement › Move / Turn** show the arrows or the rings. This is the same in every tab (Model, Packshot, Photo, Video): clicking a part of a free group also shows its handle, and in Photo a click on the model picks the pivot without moving the product.
- **Parts left behind:** in the Model tab, when a group is chosen, small parts that sit in its space but belong to no group are listed (**Show them** marks them in purple, **Add them** puts them in). In the list of parts, **⊕** puts a part in a group or a new one; in the menu, **Groups ›** also has **Remove from group**.
- **Group names** are unique (capitals and spaces do not count): a name already used shows a notice under the name field and the group is not made. In the right-click menu, a side card stays open until the pointer comes back inside the ring (between the hub and the buttons) or goes to another button; the ring is only an outline in the accent colour.
- **Right click on several chosen parts** keeps the choice and acts on all of them (opacity, interior light, solo, hide, **Add these parts to… (n)**, remove from their groups). Pivot no longer asks for confirmation: it turns a door, flap or drawer into a free move at once (Ctrl + Z brings the old settings back).
- **Video, free move**: with a frame selected, the 3D handle sets the pose of that group in that frame only; the other frames keep theirs (start, end or in between), and the preview and the video go smoothly from one pose to the next. Selected parts stay orange on the model until you click in the empty or take them out with Ctrl + click.
- **Movement › Put the group back as it was** (every mode): the group goes back to its starting position, at rest in the Model tab and in every camera move (for a free move, the pose is undone). In Video, **All at rest in this move** only empties the current camera move.
- The menu is a ring of ten wedges, each with an icon and a name; the one under the pointer fills with the accent colour, and while a side menu is open the rest of the ring fades. A short accent line joins the ring to the side card. The name on the wedge for the group's movement is **Move**.

## Product in a photo (Photo mode)
Puts the grey product into a photo of a setting (a kitchen, a worktop, a table), with the photo's perspective, so that an AI can then generate the final image with the product exactly where you want it.

1. Load the 3D file, then open **Create**, then **Photo**, and **Load a photo** (JPEG, PNG, WebP; dropping it on the window works too). The photo becomes the background, framed exactly as it will be exported, and the camera follows the photo: orbiting, the orientation cube and the camera moves are off in this panel.
2. **Perspective square**: drag the **four corners** onto a rectangle lying on the surface where the product will stand: the edges of the worktop, a tile, a table, a mat. Corners 1 to 4 go round the rectangle in order. The rectangle only has to be a real rectangle in the room: its proportions do not matter, and the product can stand beyond it, anywhere on the same plane.
   - The corners can go **anywhere, also far outside the photo** (close-ups and portrait photos often leave the corners of the surface out of the frame). The **wheel** zooms the view out and in around the pointer, **Space + drag** or the **middle button** moves it, and the bar at the bottom left has **−**, **+** and **Fit**. The zoom only changes the view on screen: the exported images are always the photo, at its size.
   - While a corner is dragged, a **magnifier** shows the photo under it with a crosshair.
   - The square's sides are carried on in dotted lines to where they meet (marked with a ring), and the **horizon** (dashed white line) and a grid inside the square show the plane it gives, under the product; untick **Grid and horizon** to hide them.
   - If the corners make a shape that crosses itself, or that cannot lie on a plane seen from above, the outline turns red and dashed, a message says so and the camera keeps its last valid position. **Reset the square** puts it back to the start.
3. **Focal length** (for a 24 × 36 sensor on the photo's short side, as everywhere in the viewer): **Auto** works it out from the square when both pairs of its sides converge in the photo. When one pair is parallel (a worktop seen straight on, its front and back edges both horizontal), it cannot be worked out: the panel says so and uses the slider, to be set by hand until the product looks right (phone photos are usually 24–30 mm). Moving the slider switches Auto off; **Auto** switches it back on.
4. **Product**: it always rests on the plane. **Drag** on the photo to slide it, **right drag** to turn it around the vertical axis, or use the **Rotation** slider; the **Size** slider makes it bigger or smaller (the wheel zooms the view). **Face the camera** turns it back towards the camera, **100%** gives back its starting size, **Back to the middle of the square** puts it back in the middle of the square. Its base stays on the same point of the photo when the corners are moved. The **Opacity** slider makes the product see-through to show what is under it; it only applies to the preview in the app, every export is always at 100%. Straighten the product first in the Product panel (front, quarter turns): that orientation is the one placed in the photo. Hidden parts and the exploded view are followed.
5. **Export the scene** downloads one ZIP file, `<file>_SCENE.zip`, with everything at the photo's size in pixels:
   - `<file>_SCENE_photo.<ext>`: the photo, the very file loaded (re-saved as JPEG at the exported size only when the photo is larger than the graphics card can render; the panel then says so).
   - `<file>_SCENE_composite.jpg`: the photo with the grey product resting on it, the input for the AI.
   - `<file>_SCENE_grey.png`: the grey product alone, on a transparent background, at its exact place (for checking the position after the AI, by laying it at 50% over the result).
   - `<file>_SCENE_mask.png` and `<file>_SCENE_mask_bw.png`: the product's silhouette, as for Save the image (opaque on transparent, and black on white; smooth edges), and `<file>_SCENE_mask_alpha.png` when a part is see-through.
   - `<file>_SCENE.json`: the square's corners, the focal length, the product's position, turn and size, and the camera (focal length, vertical field of view, world matrix).

   There are no shadows and no contact shadow on purpose: the AI makes them. The render is always the neutral grey shaded one, whatever the Look panel says.
6. **Opening a scene again**: drop the `_SCENE.json` on the window (or load it with the photo already loaded): the square, the focal length and the product's position come back. Load the same photo, or a photo with the same proportions. Files from v13 and v14 still open.

Leaving the Photo mode gives the 3D view back exactly as it was (camera, focal length, image format, look, no zoom); the photo and the scene stay ready for when you come back, until the page is closed. Nothing is stored in the browser and nothing is sent anywhere.

Limits: the camera is worked out from the photo, so the result is as accurate as the corners placed on it (a large rectangle gives a steadier result than a small one; zoom out to reach its real corners); the photo's centre is taken as the lens axis (true unless the photo was cropped off-centre); a lens with strong distortion (very wide phone lenses) bends straight lines and the grid cannot follow that. Objects in front of the product (a plant, a bowl in the foreground) are not cut out: the grey product is drawn over the photo, and the AI or the mask can take care of it.

## Versions
The version number is shown at the bottom of the right panel.
- **v1**: first version, with the conversion server for big STEP files (see below).
- **v2**: groups and moving parts (door, flap, drawer, free move with a 3D handle), used by the packshot, the photo and the masks, with an amount per keyframe in the video. To go back to v1, revert the commit "Add groups and moving parts" (the last commit of v1 is `ff7812e`).
- **v3**: scale reference: every export also holds `_scale.jpg`, the product next to a grey mannequin 175 cm tall, with height lines, from a real height set in the Model tab. To go back to v2, revert the commit "v3: scale reference with a mannequin".

## Installing the conversion server on your own server (optional)
The page opens STEP files up to about 100 MB in the browser. For bigger ones it can use a conversion server, `step2glb-server`, in this repository: it converts the file with [STEP2GLB](https://github.com/Bagareal/step2glb) and sends the GLB back. The same server also serves the viewer, so people just open its address. Nothing changes without a server, and the GitHub Pages version never uses one.

What the server does: the page sends the STEP in pieces (50 MB by default), one conversion runs at a time in a separate process (a heavy file cannot freeze the server, and a conversion that runs out of memory fails with a message), the others wait in a queue, and the files are deleted automatically: the STEP as soon as the conversion ends, the GLB after `FILE_TTL_HOURS` (2 hours by default). It asks for a shared passphrase.

**Requirements**: Linux with systemd and Python 3.10 to 3.12 (STEP2GLB does not support 3.13 yet). Tested with Python 3.12 on Ubuntu 24.04. Internet access is needed only to install and update (GitHub and PyPI).

**Install** (Debian or Ubuntu; for another system, change the first command). Replace `v1` with the release you want to install: the list is at https://github.com/Bagareal/viewer-3d/releases.

1. Packages, a user with no login for the service, and the folders:
```
sudo apt update
sudo apt install -y python3 python3-venv git
sudo useradd --system --no-create-home --shell /usr/sbin/nologin step2glb
sudo mkdir -p /opt/step2glb-server/app
```
2. The viewer and the server (they are in the same release), then the Python environment with STEP2GLB at the version fixed in `requirements.txt`:
```
sudo git clone --depth 1 --branch v1 https://github.com/Bagareal/viewer-3d.git /opt/step2glb-server/app
sudo python3 -m venv /opt/step2glb-server/venv
sudo /opt/step2glb-server/venv/bin/pip install -r /opt/step2glb-server/app/step2glb-server/requirements.txt
```
3. The settings. Open the file and change at least `PASSPHRASE` (the server does not start while it is empty or still `CHANGE_ME`). The server listens only on its own machine by default: set `HOST` as described in the table below to reach it from the network.
```
sudo install -m 600 /opt/step2glb-server/app/step2glb-server/step2glb-server.env.example /etc/step2glb-server.env
sudo nano /etc/step2glb-server.env
```
4. The service, started now and at every boot:
```
sudo cp /opt/step2glb-server/app/step2glb-server/step2glb-server.service /etc/systemd/system/step2glb-server.service
sudo systemctl daemon-reload
sudo systemctl enable --now step2glb-server
```
5. Check that it runs (the answer is a line of JSON with `"ok":true`; use your port if you changed it), and read its log if it does not:
```
curl http://127.0.0.1:8000/api/health
sudo systemctl status step2glb-server
sudo journalctl -u step2glb-server -n 50
```

The service file expects the paths above (user `step2glb`, folder `/opt/step2glb-server`). If you install somewhere else, change `User`, `WorkingDirectory` and `ExecStart` in it.

**Settings** (in `/etc/step2glb-server.env`; after a change, `sudo systemctl restart step2glb-server`):

| Setting | Default | Meaning |
|---|---|---|
| `PASSPHRASE` | none, required | Shared passphrase asked by the viewer. Empty or `CHANGE_ME`: the server does not start. |
| `HOST` | `127.0.0.1` | Address to listen on. `127.0.0.1`: only this machine (use it behind a reverse proxy). `0.0.0.0`: every network interface. Or the machine's own address, to listen on one interface only. |
| `PORT` | `8000` | Port to listen on. |
| `DATA_DIR` | `/var/lib/step2glb-server` | Where uploads and converted files are kept. The service file creates the default folder; for another one, create it and give it to the `step2glb` user. |
| `VIEWER_DIR` | the viewer next to the server | Folder with the viewer files. Only `index.html`, `css`, `js` and `vendor` are served from it, never the rest (no `.git`, README or server files). Set but empty: no viewer, only the API. |
| `MAX_FILE_MB` | `1024` | Largest STEP accepted, in MB. |
| `CHUNK_MB` | `50` | Size of each upload piece, in MB. A reverse proxy must accept request bodies at least this big (nginx: `client_max_body_size`). |
| `MAX_ACTIVE_JOBS` | `5` | Jobs alive at the same time (uploading, waiting or converting). |
| `FILE_TTL_HOURS` | `2` | Hours a converted file is kept before it is deleted. |
| `JOB_TIMEOUT_HOURS` | `2` | Hours after which a conversion is stopped. |
| `QUALITY` | `normal` | Mesh quality: `draft`, `normal` or `fine`. |
| `CORS_ORIGINS` | empty | Addresses allowed to call the API from another website (comma separated). Leave empty when the viewer is served by this same server. |
| `TRUST_PROXY` | off | Set to `1` only behind a reverse proxy or tunnel you trust: the real client address is then read from its headers (used for the limits below). |
| `ALLOW_NO_PASSPHRASE` | off | Set to `1` to run with an empty `PASSPHRASE`, only on a network where everyone who can reach the server may use it. |

Limits per client address: 30 uploads per hour, and 10 wrong passphrases per 15 minutes.

**Update**: stop the service, move the folder to the new release, install the requirements again and start it. The settings in `/etc` stay as they are. Replace `v2` with the release you are moving to (the one after v1 will be v2):
```
sudo systemctl stop step2glb-server
sudo git -C /opt/step2glb-server/app fetch --depth 1 origin tag v2
sudo git -C /opt/step2glb-server/app checkout v2
sudo /opt/step2glb-server/venv/bin/pip install -r /opt/step2glb-server/app/step2glb-server/requirements.txt
sudo systemctl start step2glb-server
```

**Without systemd** (a quick try, or a container): from the `step2glb-server` folder, with the requirements installed in a Python environment:
```
PASSPHRASE='your passphrase' HOST=0.0.0.0 DATA_DIR=/tmp/step2glb-data python -m server
```

## What the service does on the network
- **The page** (served by the server) asks only for files stored in this repository: no CDN, no external font, no analytics, no tracking. All its requests go to the address it was opened from. Browser storage holds only saved views, saved moves and the interface language; the passphrase, if you type one, is kept for the current tab only.
- **When the page calls the server**: only when a STEP or STP file above the browser limit (about 100 MB) is opened, the page asks its own address for `/api/health` to know whether a conversion server is there. If there is one, it asks you whether to send the file to it; nothing is sent before you agree. Then it uses `/api/upload` (the pieces), `/api/jobs/<id>` (progress, every second or two), `/api/jobs/<id>/glb` (the result) and `DELETE /api/jobs/<id>`. Smaller files and every other format never leave the browser.
- **The server** makes no outgoing connection: no update check, no telemetry, no external service. The conversion runs on the machine, in a local process. The interactive API documentation is turned off.
- **Checked in a browser**: a test with the browser's developer tools (Network tab), loading the page and converting a STEP file of more than 100 MB through a running server, showed requests only to the address that hosts the service. No other host appeared, at any point. To repeat it, open the developer tools, run the conversion, and type this in the Console; the answer is a list with one address:
```js
[...new Set(performance.getEntriesByType('resource').map(e => new URL(e.name).host))]
```
- **Access**: the shared passphrase is sent in the `X-Passphrase` header, and the server speaks plain HTTP. On a company network, put it behind your reverse proxy with HTTPS, or reach it only from the internal network or through a VPN.

## Licenses and commercial use
Both libraries allow commercial use: three.js (MIT license) and occt-import-js / OpenCascade (LGPL-2.1, used unmodified). Their license texts are included in `vendor/`. Images saved with the tool are not covered by these licenses.

## Under the hood
No build step: plain HTML, CSS and JavaScript modules, with every dependency stored in the repository (the page works without any external server).
- `index.html`, `css/style.css`: the page.
- `js/viewer.js`: scene, camera, framing, render styles and image export. `js/model.js`: materials, parts list, exploded view, picking (parts and exact surface points). `js/loaders.js` and `js/step-worker.js`: file reading. `js/i18n.js`: texts. `js/moves.js`: camera moves (keyframes, aimed point, distance, keyframes from the current view). `js/video.js`: MP4 reference video (WebCodecs). `js/gizmo.js`: orientation cube. `js/zip.js`: ZIP of the camera move and scene exports (files stored as they are, no extra library). `js/scene.js`: product in a photo (grid, camera from the photo, product on the plane, scene export). `js/poses.js`: groups and moving parts (choosing the parts, hinge / flap / drawer / free moves, amounts per keyframe, 3D handle). `js/scale.js`: scale reference (mannequin, real size of the product, the `_scale.jpg` picture). `js/main.js`: interface wiring.
- Photo mode: the square's opposite sides meet at two vanishing points, the images of the plane's two directions; seen from the camera they give its rotation (made exactly perpendicular), and, when both are finite, the focal length (f² = −(x₁x₂ + y₁y₂), from the photo centre). The camera is put at a fixed height above the plane (three times the product's radius), so only the product's size in the photo is a free choice, made with Size; the product's base is kept as a point of the photo. The view's zoom and shift (`zoom2d` in `viewer.js`) move the frame on the stage and the lens axis with it (`setViewOffset`); the capture clears it, so images never depend on it. Scene JSON: `{ "viewer3d": 1, "scene": { "photo", "corners" (corners 1 to 4, [x, y] in fractions of the photo, may be below 0 or above 1), "focal": { "auto", "mm" }, "product": { "u", "v" (its base, in fractions of the photo), "rotation", "size" }, "file" }, "camera": { "focal_mm", "focal_auto", "fov_vertical_deg", "matrix_world" (three.js, Y up), "product_radius" }, "export": { "width", "height" } }`.
- Camera moves are lists of keyframes: `az` (degrees around the product, 0 = front), `el` (degrees above the aimed point), `d` (distance, 1 = whole product in the frame) and the aimed point, either `ty` (height, 0 to 1) or `t` (`[x, y, z]` inside the product's box, 0 to 1). Moves made by hand use `t`. Everything is relative to the product's size and front, so a move fits any product.
- Browser storage (`localStorage`): `viewer3d.views` (saved views), `viewer3d.moves` (my moves), `viewer3d.groups.<file name>` (groups of moving parts: mesh indices in file order, move, amount, amounts per keyframe), `lang` (interface language). Exported files are JSON: `{ "viewer3d": 1, "views": [...] }` and `{ "viewer3d": 1, "moves": [...] }`.
- `vendor/three`: [three.js](https://threejs.org) 0.170 for display (with its OrbitControls and TransformControls, the 3D handle of the free move).
- `vendor/occt`: [occt-import-js](https://github.com/kovacsv/occt-import-js) (OpenCascade compiled to WebAssembly) to read STEP and IGES files, in a Web Worker.

To run it locally, serve the folder with any static server, for example `python -m http.server`, and open the address it prints.
