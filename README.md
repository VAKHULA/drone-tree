**English** · [Українська](README.uk.md)

# GitHub Pages starter

Plain HTML. No libraries and no build step: Yarn is only used for the local dev server.

**Live preview:** https://vakhula.github.io/github-pages-starter/

```
index.html     home page
404.html       "page not found" page
package.json   dev server (five-server)
.nvmrc         Node.js version (26)
.nojekyll      tells GitHub to publish the files as they are
```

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

## Add a page

1. Copy an existing page: `cp index.html about.html`
2. In the new file, change the `<title>`, the `<h1>` and the text.
3. Link to it from `index.html`: `<a href="about.html">About</a>`

## Publish

Once:

1. Create a public repository on github.com and push the files:
   ```sh
   git init -b main
   git add -A && git commit -m "First version"
   git remote add origin https://github.com/<username>/<repository>.git
   git push -u origin main
   ```
2. On GitHub, open Settings → Pages → *Deploy from a branch* → `main` → `/ (root)` → Save.

The site goes live at `https://<username>.github.io/<repository>/` in about a minute.

After that, publish every change with:

```sh
git add -A && git commit -m "Describe the change" && git push
```

## Tips

- **Different repository name:** the links in `404.html` point to `/github-pages-starter/`. Replace it with `/<repository>/`, or with `/` for a custom domain or a site at the root.
- **Images:** put them next to the pages and use `<img src="photo.jpg" alt="…">`.
- **Custom domain:** add a file named `CNAME` that contains the domain, for example `example.com`.
- **Site at the root** `https://<username>.github.io/`: name the repository `<username>.github.io`.
