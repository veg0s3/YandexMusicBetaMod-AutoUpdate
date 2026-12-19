// Shared by the initial build and the Windows updater. Fail closed on incompatible clients.
module.exports = function patchMain(indexJsContents) {
  indexJsContents =
    `
    const yandexMusicMod_fs = require("fs");
    const yandexMusicMod_path = require("path");
    const yandexMusicMod_electron = require("electron");
    const yandexMusicMod_appFolder = yandexMusicMod_electron.app.getPath("userData");
    const yandexMusicMod_settingsFilePath = yandexMusicMod_path.join(yandexMusicMod_appFolder, "mod_settings.json");
    let enableSystemToolbar = false;
    try {
      enableSystemToolbar = JSON.parse(yandexMusicMod_fs.readFileSync(yandexMusicMod_settingsFilePath, "utf8"))["devtools/systemToolbar"];
    } catch (e) {}\n\n` + indexJsContents;

  if (/constructor\(\)\s+{\s+this\.logger = new Logger\("UpdateLogger"\)/g.test(indexJsContents)) {
    indexJsContents = indexJsContents.replace(
      /constructor\(\)\s+{\s+this\.logger = new Logger\("UpdateLogger"\)/g,
      "constructor() { return \n",
    );
  } else {
    throw new Error(`❌ Updater class is not found in index.js`);
  }

  if (/minWidth:\s768/g.test(indexJsContents)) {
    indexJsContents = indexJsContents.replace(/minWidth:\s768/g, "minWidth: 360");
  } else {
    throw new Error(`❌ "minWidth: 768" is not found in index.js`);
  }

  if (/minHeight:\s650/g.test(indexJsContents)) {
    indexJsContents = indexJsContents.replace(/minHeight:\s650/g, "minHeight: 550");
  } else {
    throw new Error(`❌ "minHeight: 650" is not found in index.js`);
  }

  if (/titleBarStyle:\s"hidden"/g.test(indexJsContents)) {
    indexJsContents = indexJsContents.replace(
      /titleBarStyle:\s"hidden"/g,
      "titleBarStyle: !enableSystemToolbar ? 'hidden' : 'default'",
    );
  } else {
    throw new Error(`❌ "titleBarStyle: 'hidden'" is not found in index.js`);
  }

  if (/const window = new electron.BrowserWindow\({\s+show: false/g.test(indexJsContents)) {
    indexJsContents = indexJsContents.replace(
      /const window = new electron.BrowserWindow\({\s+show: false/g,
      "const window = new electron.BrowserWindow({\n show: true",
    );
  } else {
    throw new Error(`❌ "const window = new electron.BrowserWindow({ show: false" is not found in index.js`);
  }

  if (/const webPreferences = {/g.test(indexJsContents)) {
    indexJsContents = indexJsContents.replace(
      /const webPreferences = {/g,
      "const webPreferences = {\n devTools: true, \n",
    );
  } else {
    throw new Error(`❌ "const webPreferences = {" is not found in index.js`);
  }

  if (/webSecurity: true/g.test(indexJsContents)) {
    indexJsContents = indexJsContents.replace(/webSecurity: true/g, "webSecurity: false \n");
  } else {
    throw new Error(`❌ "webSecurity: true" is not found in index.js`);
  }

  // Автоматически открывать devtools при запуске приложения
  if (/return window/g.test(indexJsContents)) {
    if (process.env.AUTO_OPEN_DEVTOOLS?.toLowerCase() === "true")
      indexJsContents = indexJsContents.replace(
        /return window/g,
        "window.webContents.openDevTools();\n" + "return window",
      );
  } else {
    throw new Error(`❌ "return window" is not found in index.js`);
  }

  if (/window.once\("ready-to-show", \(\) => {/g.test(indexJsContents)) {
    indexJsContents = indexJsContents.replace(
      /window.once\("ready-to-show", \(\) => {/g,
      'window.once("ready-to-show", () => {' +
        `
           // Register Ctrl+Shift+I to open DevTools
            electron.globalShortcut.register("CommandOrControl+Shift+I", () => {
              const focusedWindow = electron.BrowserWindow.getFocusedWindow();
              if (focusedWindow) {
                focusedWindow.webContents.toggleDevTools();
              }
            });
          `,
    );
  } else {
    throw new Error(`❌ "window.once("ready-to-show", () => {" is not found in index.js`);
  }

  // Отключить аналитику
  if (/return window/g.test(indexJsContents)) {
    const blockedAnalyticsUrls = [
      "https://yandex.ru/clck/*",
      "https://mc.yandex.ru/*",
      "https://api.music.yandex.net/dynamic-pages/trigger/*",
      "https://api.music.yandex.net/lyric-views",
      "https://log.strm.yandex.ru/*",
      "https://api.acquisition-gwe.plus.yandex.net/*",
      "https://api.events.plus.yandex.net/*",
      "https://events.plus.yandex.net/*",
      "https://plus.yandex.net/*",
      "https://yandex.ru/ads/*",
      "https://strm.yandex.ru/ping",
      "https://yandex.ru/an/*",
    ];

    indexJsContents = indexJsContents.replace(
      /return window/g,
      `
      window.webContents.session.webRequest.onBeforeRequest(
        {
          urls: ${JSON.stringify(blockedAnalyticsUrls)},
        },
        (details, callback) => {
          callback({ cancel: true });
        },
      );

      window.webContents.session.webRequest.onBeforeSendHeaders(
      {
        urls: ["https://api.music.yandex.net/*"],
      },
      (details, callback) => {
        const bannedHeaders = ["x-yandex-music-device", "x-request-id"];
        bannedHeaders.forEach((header) => {
          details.requestHeaders[header] = undefined;
        });
        callback({ requestHeaders: details.requestHeaders });
      },
    );` + "return window",
    );
  } else {
    throw new Error(`❌ "return window" is not found in index.js`);
  }

  return indexJsContents;
};
