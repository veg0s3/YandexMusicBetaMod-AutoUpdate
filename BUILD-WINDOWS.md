# MusicMod 5.132.0 AutoUpdate для Windows x64

Репозиторий содержит исходники мода, патчера, обновлятора и упаковки MSI. Базовый проект [Stephanzion/YandexMusicBetaMod](https://github.com/Stephanzion/YandexMusicBetaMod/tree/917a2f75f59bf78c7ff3ac61b4c26d45a0c65c58), ветка master на момент клонирования. Изменения локальной ветки development включены прямо в файлы. Инструкции исходного проекта сохранены в README-UPSTREAM.md и MODDING_GUIDE.md.

## Состав

- src/mod — интерфейс, preload и основной процесс мода.
- src/patcher — получение официального клиента и подготовка сборки. patch-main.cjs применяется также при обновлении.
- src/updater — запуск, скачивание, проверка подписи, подготовка новой версии, переход и откат. В vendor есть готовый 7za.exe для x64 и сведения о лицензиях.
- msi/music.wxs — исходный файл WiX использованного установщика. msi/make-update.cjs создаёт новый файл WiX по дереву приложения и генерирует новые GUID.
- msi/release-5.132.0.yml — имя, размер и SHA-512 официального установщика, на котором основана сборка.

Исходники проприетарного клиента Яндекса, его установщик, папка node_modules и инструменты сборки в репозиторий не включены. Вендорные файлы 7-Zip перечислены выше. Файл .env из публичного проекта содержит параметры интерфейса и публичный DSN Sentry.

## Подготовка и тестирование

На Windows x64 использовались Node.js 24, npm 11, Bun 1.5.0, Vite 7.1.3, esbuild 0.25.12, js-yaml 4.3.3, Electron 37.10.3, electron-builder 26.0.12 и WiX 4.0.6. Из корня распакованного архива в PowerShell выполните

```powershell
npm install --ignore-scripts --no-save --package-lock=false vite@7.1.3 esbuild@0.25.12 js-yaml@4.3.3
node --test src/updater/updater.test.cjs
bun run ui:build
```

Команда bun start получает последнюю стабильную версию и по умолчанию собирает NSIS. Для установки зависимостей клиента через npm вместо bun install задайте $env:YM_USE_NPM='1'. Патчер заново создаёт каталог .versions соответствующей версии, поэтому не храните там ручные изменения.

## Как повторить упаковку 5.132.0

Для фиксированной версии используйте в src/patcher/index.ts данные из msi/release-5.132.0.yml вместо getStableBuild(). Передайте processBuild объект AppBuild с полями version, path, size, hash (значение sha512), releaseDate, updateProbability 100 и deprecatedVersions "<5.131.0". Официальный каталог — https://music-desktop-application.s3.yandex.net/stable/ . Доступность старого файла зависит от Яндекса. Проверьте SHA-512 до распаковки.

Для получения распакованной сборки в ветке YM_USE_NPM замените аргументы --win nsis --x64 на --win --dir --x64. Для исходной сборки использовались раздельные этапы, локально скачанный Electron и установка зависимостей через npm. Проверьте наличие ресурсов updater, приложения app.asar и FFmpeg в app.asar.unpacked.

Из корня архива после получения .versions/5.132.0/mod/dist/win-unpacked выполните в чистом каталоге упаковки

```powershell
New-Item -ItemType Directory -Force msi/check/mod/dist | Out-Null
Copy-Item -Recurse .versions/5.132.0/mod/dist/win-unpacked msi/check/mod/dist/
Set-Location msi
# Если состав файлов изменился, сначала выполните node make-update.cjs
wix build music.wxs -arch x64 -o MusicMod-5.132.0-AutoUpdate-x64.msi -intermediateFolder obj -pdbtype none
```

Для исходного MSI SHA-256 равен ED9F63EFE080A7332635C31C914E3B56512AB98EF5DC69EBA262ED423B076D48. Повторная сборка может отличаться из-за версий зависимостей, времени упаковки и GUID. Из экспортированного кода проверены шесть тестов обновлятора и совпадение его собранного worker.cjs с упакованным. Полную повторную сборку MSI из архива не проводили.
