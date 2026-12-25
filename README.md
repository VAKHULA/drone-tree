**English** · [Українська](README.uk.md)

# Drone tree

A tree of drones drawn in the browser with Three.js. The root tips light up as a ring on the ground. The light runs in along the swirling roots, climbs the twisted trunk and spreads out along the branches, and then the crown fills with rainbow lights and twinkles. After a while every drone goes dark and the show starts again. One loop takes 29 seconds.

Inspired by [this video](https://www.youtube.com/shorts/_TXD1Lwf-rQ).

Plain HTML with no build step for the site: Three.js loads from a CDN, and the drones are baked in advance into `tree.bin`. Yarn is only used for the local dev server and for rebuilding the tree.

**Live:** https://vakhula.github.io/drone-tree/

<p align="center">
  <a href="https://vakhula.github.io/drone-tree/">
    <picture>
      <source srcset="tree.avif" type="image/avif">
      <img src="tree.jpg" alt="Drone tree, a white trunk and swirling roots under a rainbow crown: open the live version" width="100%">
    </picture>
  </a>
</p>

```
index.html               the page
src/main.js              camera, glow and playback
src/drones.js            loads tree.bin and animates the drones on the GPU (shaders)
tree.bin                 the baked tree: where every drone hangs, its colour and when it lights
scripts/build-tree.mjs   builds tree.bin
scripts/tree/            its parts: settings, skeleton, crown, colours
tree.avif, tree.jpg      looped animation for this README and its still picture
preview.jpg              picture for link previews
404.html                 "page not found" page
package.json             dev server (five-server) and the tree build
.nvmrc                   Node.js version (26)
.nojekyll                tells GitHub to publish the files as they are
```

## Watching

- **Mouse:** drag to turn the tree, scroll to zoom, right-drag to move it.
- **Touch:** drag with one finger to turn the tree, pinch or drag with two fingers to zoom and move it.
- **`?t=12`** starts the show at second 12. Add `&still` to freeze it there, for example for a screenshot: `?t=14&still`.
- **Reduced motion:** if it is turned on in the system settings, the page shows the finished tree without animation.
- Needs WebGL, which any current Chrome, Safari, Firefox or Edge has.

## How it works

`scripts/build-tree.mjs` grows the tree from fixed random seeds, so every build gives the same tree:

- **Roots and trunk.** 20 strands start as roots that spiral in along the ground. They sweep into the foot of the trunk and climb it with a twist.
- **Branches.** 40 main branches peel off the upper part of the trunk at five angles, from almost upright to drooping. Forks and short twigs grow off them, and two loose tendrils curl off the trunk.
- **Line drones.** About 2,500 white drones are spaced evenly along all of these lines. Each one lights when the light running along its line reaches it.
- **Crown.** The other ~13,400 drones fill a flattened dome. Some hug its upper edge, some sit in clumps, and the rest fill the inside, sparser low down so the branches show through. The colours come in patches of a rainbow map, warm at the top and the sides, green in the middle, and cyan, violet and pink lower down. A crown drone never lights before the branch next to it.
- **Timeline.** The tree is complete at 8.5 s and twinkles for 14 s. Then the drones go dark one by one over 3.5 s, and after a 3 s pause the show starts again.

The result is saved to `tree.bin` (343 KB). `src/drones.js` loads it into a single `THREE.Points` object, and a shader works out the brightness of every drone, so each frame only passes in the current time. A bloom pass adds the glow.

## Dev server

Requires Node.js 26 and Yarn. With nvm, switch to the right Node.js version in the project folder:

```sh
nvm use
```

Install once:

```sh
yarn install
```

Then start it:

```sh
yarn dev
```

It opens `http://localhost:5500` and reloads the page every time you save a file.

## Change the tree

The settings are in `scripts/tree/settings.mjs`:

- `TOTAL_DRONES`, `LINE_DRONES`: how many drones there are in all, and how many of them are on the lines
- `STRANDS`, `LIMBS`: how many strands make up the trunk, and how many main branches there are
- `TRUNK`, `CROWN`: the size and shape of the trunk and the crown, in metres
- `GROW`, `SPEED`, `TWINKLE_DURATION`, `FADE_DURATION`, `PAUSE_DURATION`: the timing of the show, in seconds and metres per second

Then rebuild `tree.bin` and reload the page:

```sh
yarn build:tree
```

The glow, the background and the camera are set in `src/main.js`, and the drone sizes at the top of `src/drones.js`.

## Publish

GitHub Pages publishes the `main` branch as it is. To set it up once: on GitHub, open Settings → Pages → *Deploy from a branch* → `main` → `/ (root)` → Save.

The site goes live at `https://vakhula.github.io/drone-tree/` in about a minute.

After that, publish every change with:

```sh
git add -A && git commit -m "Describe the change" && git push
```

If you changed anything in `scripts`, run `yarn build:tree` first, so the new `tree.bin` gets published with it.

## Tips

- **`tree.bin` format:** little-endian. A float32 header of five numbers (drone count, line drone count, time the tree is complete, show length, position scale), then four int16 blocks with values for every drone, stored as fractions of 32767: position (x, y, z, times the position scale), colour (r, g, b, linear), timing (light on, light off, times the show length) and glow (brightness, twinkles per second, twinkle phase). Line drones come first.
- **New preview picture:** open `?t=14&still` in a 1200 × 630 window, take a screenshot and save it as `preview.jpg`.
- **Three.js version:** it is set in `index.html` (the import map and the `modulepreload` links) and in `package.json`. Change them together.
- **Different repository name:** the link in `404.html` and the `og:` addresses in `index.html` point to `/drone-tree/`. Replace them with the new name, or with `/` for a custom domain.
- **Custom domain:** add a file named `CNAME` that contains the domain, for example `example.com`.
