[English](README.md) · **Українська**

# Шаблон для GitHub Pages

Чистий HTML. Без бібліотек і без збирання: Yarn потрібен лише для локального dev-сервера.

**Превʼю:** https://vakhula.github.io/github-pages-starter/

```
index.html     головна сторінка
404.html       сторінка «не знайдено»
package.json   dev-сервер (five-server)
.nvmrc         версія Node.js (26)
.nojekyll      каже GitHub публікувати файли як є
```

## Dev-сервер

Потрібні Node.js 26 і Yarn. Якщо у вас nvm, перемкніться на потрібну версію Node.js у папці проєкту:

```sh
nvm use
```

Один раз встановіть залежності:

```sh
yarn install
```

Потім запускайте:

```sh
yarn dev
```

Відкриється `http://localhost:5500`, і сторінка перезавантажуватиметься щоразу, коли ви зберігаєте файл.

## Нова сторінка

1. Скопіюйте наявну сторінку: `cp index.html about.html`
2. У новому файлі змініть `<title>`, `<h1>` і текст.
3. Додайте на неї посилання в `index.html`: `<a href="about.html">Про нас</a>`

## Публікація

Один раз:

1. Створіть публічний репозиторій на github.com і запуште файли:
   ```sh
   git init -b main
   git add -A && git commit -m "Перша версія"
   git remote add origin https://github.com/<логін>/<репозиторій>.git
   git push -u origin main
   ```
2. На GitHub відкрийте Settings → Pages → *Deploy from a branch* → `main` → `/ (root)` → Save.

Сайт з'явиться на `https://<логін>.github.io/<репозиторій>/` приблизно за хвилину.

Далі публікуйте кожну зміну так:

```sh
git add -A && git commit -m "Що змінилось" && git push
```

## Корисне

- **Інша назва репозиторію:** посилання в `404.html` ведуть на `/github-pages-starter/`. Замініть на `/<репозиторій>/`, а для власного домену чи сайту на корені на `/`.
- **Картинки:** кладіть поруч зі сторінками і вставляйте так: `<img src="photo.jpg" alt="…">`.
- **Свій домен:** додайте файл `CNAME` з доменом, наприклад `example.com`.
- **Сайт на корені** `https://<логін>.github.io/`: назвіть репозиторій `<логін>.github.io`.
