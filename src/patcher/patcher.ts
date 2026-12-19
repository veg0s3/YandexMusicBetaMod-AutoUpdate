import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "url";
import asar from "asar";
import { prettifyDirectory } from "./prettier";
const _7z = require("7zip-min");
import { $ } from "bun";

import { downloadBuild } from "./api";
import type { AppBuild } from "~/types/AppBuild";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const __projectRoot = path.resolve(__dirname, "..", "..");

export async function processBuild(build: AppBuild) {
  const isMacOS = process.platform === "darwin";

  const buildDir = path.resolve(path.join(__projectRoot, ".versions", build.version));
  const tempDir = path.join(buildDir, "temp");
  const buildBinaryPath = path.join(tempDir, "build.bin");
  const extractDir = path.join(tempDir, "extracted");
  const buildSourceDir = path.join(buildDir, "src");
  const buildModdedDir = path.join(buildDir, "mod");
  const modSorcesDir = path.join(__projectRoot, "src/mod");
  const modCompiledDir = path.join(__projectRoot, "src/mod/dist");
  const progressArray: string[] = [];

  const logProgress = (message: string) => {
    progressArray.push(message);
    console.log(progressArray.at(-1));
  };

  if (fs.existsSync(buildDir)) {
    fs.rmSync(buildDir, { recursive: true, force: true });
  }

  fs.mkdirSync(buildDir, { recursive: true });
  fs.mkdirSync(extractDir, { recursive: true });
  fs.mkdirSync(buildSourceDir, { recursive: true });
  fs.mkdirSync(buildModdedDir, { recursive: true });

  logProgress(`[1] Downloading build ${build.version}`);

  const downloadResult = await downloadBuild(build, buildBinaryPath);

  if (downloadResult.isErr()) {
    logProgress(`❌ Failed to download build ${build.version}: ${downloadResult.error}`);
    return;
  } else {
    logProgress(`✔️   Done`);
  }

  logProgress(`[2] Extracting build ${build.version} to ${extractDir}`);

  try {
    await _7z.unpack(buildBinaryPath, extractDir);
    logProgress(`✔️   Done`);
  } catch (error) {
    logProgress(`❌ Failed to extract build ${build.version}: ${error}`);
    return;
  }

  logProgress(`[3] Find and extract app.asar`);

  const appAsarPath = path.resolve(path.join(extractDir, "resources", "app.asar"));
  const appIconPath = path.resolve(path.join(extractDir, "resources", "assets", "icon.ico"));

  if (fs.existsSync(appAsarPath)) {
    logProgress(`✔️   Found app.asar`);
  } else {
    logProgress(`❌ app.asar was not found inside the extracted installer for ${build.version}`);
    return;
  }

  try {
    asar.extractAll(appAsarPath, buildSourceDir);
    logProgress(`✔️   Extracted app.asar`);
  } catch (error) {
    logProgress(`❌ Failed to extract app.asar: ${error}`);
    return;
  }

  try {
    fs.mkdirSync(path.join(buildModdedDir, "assets"), { recursive: true });
    fs.copyFileSync(appIconPath, path.join(buildModdedDir, "assets", "icon.ico"));
    fs.copyFileSync(path.join(__projectRoot, "yaicon.png"), path.join(buildModdedDir, "assets", "icon.png"));
    if (isMacOS) {
      fs.copyFileSync(path.join(__projectRoot, "yaicon.png"), path.join(buildModdedDir, "assets", "icon.icns"));
    }
    logProgress(`✔️   Extracted app icons`);
  } catch (error) {
    logProgress(`❌ Failed to extract app icons: ${error}`);
    return;
  }

  logProgress(`[4] Cleaning up temporary files`);

  try {
    fs.rmSync(tempDir, { recursive: true, force: true });
    logProgress(`✔️   Done`);
  } catch (error) {
    logProgress(`❌ Failed to clean up temporary files: ${error}`);
    return;
  }

  logProgress(`[5] Copy sources before modding`);

  try {
    fs.cpSync(buildSourceDir, buildModdedDir, { recursive: true });
    logProgress(`✔️   Done`);
  } catch (error) {
    logProgress(`❌ Failed to copy sources before modding: ${error}`);
    return;
  }

  logProgress(`[6] Patching app.asar`);

  // Key files for patching
  const staticFiles = {
    packageJson: path.join(buildModdedDir, "package.json"),
    indexJs: path.join(buildModdedDir, "index.js"),
    preloadJs: path.join(buildModdedDir, "preload.js"),
  };

  logProgress(`🛠️  Locate static files [${Object.keys(staticFiles).join(", ")}]`);

  for (const file of Object.keys(staticFiles) as (keyof typeof staticFiles)[]) {
    if (fs.existsSync(staticFiles[file])) {
      logProgress(`✔️   Found ${file}`);
    } else {
      logProgress(`❌ ${file} was not found inside the sources for ${build.version}`);
      return;
    }
  }

  logProgress(`🛠️  Patch package.json`);

  let packageJsonContents = JSON.parse(fs.readFileSync(staticFiles.packageJson, "utf8"));

  packageJsonContents.dependencies = packageJsonContents.dependencies || {};
  packageJsonContents.devDependencies = packageJsonContents.devDependencies || {};

  // This private package ships in the desktop ASAR and is unavailable on npm.
  // Use the untouched source tree so installation can replace mod/node_modules.
  const certificatePackage = "@yandex-music-int/electron-certificate-verification";
  if (packageJsonContents.dependencies[certificatePackage]) {
    const bundledPath = path.join(buildSourceDir, "node_modules", certificatePackage);
    if (!fs.existsSync(path.join(bundledPath, "package.json"))) {
      throw new Error(`Missing ${certificatePackage} in Yandex Music ${build.version}`);
    }
    const relativePath = path.relative(buildModdedDir, bundledPath).split(path.sep).join("/");
    packageJsonContents.dependencies[certificatePackage] = `file:${relativePath}`;
  }

  const bannedDependencies = ["@yandex-chats/signer"];
  packageJsonContents.dependencies = Object.fromEntries(
    Object.entries(packageJsonContents.dependencies).filter(([key]) => !bannedDependencies.includes(key)),
  );
  packageJsonContents.devDependencies = Object.fromEntries(
    Object.entries(packageJsonContents.devDependencies).filter(([key]) => !bannedDependencies.includes(key)),
  );
  packageJsonContents.name = "YandexMusicMod";
  packageJsonContents.author = "Stephanzion [github.com/Stephanzion]";
  packageJsonContents.build = {
    appId: "ru.yandex.desktop.music.mod",
    productName: "Яндекс Музыка",
    win: {
      icon: "assets/icon.ico",
      requestedExecutionLevel: "asInvoker",
    },
    mac: {
      icon: "assets/icon.icns",
      category: "public.app-category.music",
      target: "default",
    },
    linux: {
      icon: "assets/icon.png",
    },
    asarUnpack: ["node_modules/ffmpeg-static/ffmpeg.exe"],
    extraResources: [
      {
        from: "assets/",
        to: "assets/",
        filter: ["**/*"],
      },
    ],
  };

  logProgress(`🛠️  Merge dependencies`);

  const rootPackageJsonContents = JSON.parse(fs.readFileSync(path.join(__projectRoot, "package.json"), "utf8"));

  if (!packageJsonContents.dependencies) packageJsonContents.dependencies = {};
  for (const key of Object.keys(rootPackageJsonContents.dependencies)) {
    packageJsonContents.dependencies[key] = rootPackageJsonContents.dependencies[key];
  }

  if (!packageJsonContents.devDependencies) packageJsonContents.devDependencies = {};
  for (const key of Object.keys(rootPackageJsonContents.devDependencies)) {
    packageJsonContents.devDependencies[key] = rootPackageJsonContents.devDependencies[key];
  }

  fs.writeFileSync(staticFiles.packageJson, JSON.stringify(packageJsonContents, null, 2));

  logProgress(`✔️   Done`);

  logProgress(`🛠️  Apply patches to index.js`);

  let indexJsContents = fs.readFileSync(staticFiles.indexJs, "utf8");

  indexJsContents = require("./patch-main.cjs")(indexJsContents);

  fs.writeFileSync(staticFiles.indexJs, indexJsContents);

  logProgress(`✔️   Done`);

  logProgress(`🛠️  Remove startup video intro`);

  const splashScreenPath = path.join(buildModdedDir, "app", "media", "splash_screen");
  if (fs.existsSync(splashScreenPath)) {
    fs.rmSync(splashScreenPath, { recursive: true, force: true });
    logProgress(`✔️   Done`);
  } else {
    logProgress(`❌ Splash screen was not found inside the sources for ${build.version}`);
    return;
  }

  logProgress(`🛠️  Copy mods to build`);

  const modPreloadScript = path.join(modSorcesDir, "preload.ts");
  const modMainScript = path.join(modSorcesDir, "main.js");

  console.log(`\n---- 🚧 Building renderer.js ----`);

  await $`bun ui:build`;

  console.log(`\n---- 🚧 Building preload.js ----`);

  let buildResult = await Bun.build({
    target: "browser",
    format: "cjs",
    sourcemap: "linked",
    minify: false,
    entrypoints: [modPreloadScript],
    outdir: modCompiledDir,
  });

  let preloadJsContents =
    fs.readFileSync(staticFiles.preloadJs, "utf8") +
    `\n\n// yandexMusicMod preload.js\n(async () => {
        ${fs.readFileSync(path.join(modCompiledDir, "preload.js"), "utf8")}
      })();`;

  indexJsContents += `\n\n// yandexMusicMod main.js\n(async () => { 
        ${fs.readFileSync(modMainScript, "utf8")}
      })();`;

  logProgress(`🛠️  Copy discordRPC script to index.js`);

  indexJsContents = indexJsContents.replaceAll(
    'mod_require("discordRPC");',
    `\n\n// yandexMusicMod preload.js\n(async () => {
        ${fs.readFileSync(path.join(__projectRoot, "src/mod/features/utils/discordRPC.js"), "utf8")} 
      })();`,
  );

  logProgress(`✔️   Done`);

  fs.cpSync(path.join(modCompiledDir), path.join(buildModdedDir, "app", "yandexMusicMod"), {
    recursive: true,
  });

  let modRendererContents = fs.readFileSync(path.join(buildModdedDir, "app", "yandexMusicMod", "renderer.js"), "utf8");

  modRendererContents = `(function () {\n${modRendererContents}\n})()`;

  fs.writeFileSync(path.join(buildModdedDir, "app", "yandexMusicMod", "renderer.js"), modRendererContents);

  const appPath = path.join(buildModdedDir, "app");
  const htmlFiles = (fs.readdirSync(appPath, { recursive: true }) as string[]).filter((file) => file.endsWith(".html"));

  for (const htmlFile of htmlFiles) {
    const fullHtmlPath = path.join(appPath, htmlFile);
    console.log("patching html file", fullHtmlPath);
    const htmlFileContents = fs.readFileSync(fullHtmlPath, "utf8");
    fs.writeFileSync(
      fullHtmlPath,
      htmlFileContents.replace(
        "<head>",
        `<head><script src="/yandexMusicMod/renderer.js"></script>
        <link rel="stylesheet" href="/yandexMusicMod/renderer.css">`,
      ),
    );
  }

  fs.writeFileSync(staticFiles.indexJs, indexJsContents);
  fs.writeFileSync(staticFiles.preloadJs, preloadJsContents);

  logProgress(`✔️   Done`);

  logProgress(`🛠️  Prettify all files in ${buildModdedDir}`);

  await prettifyDirectory(buildModdedDir);

  if (process.platform === "win32") {
    const packageUpdater = path.join(__projectRoot, "src/updater/package.cjs");
    await $`node ${packageUpdater} ${buildModdedDir}`;
  }

  logProgress(`✔️   Done`);

  logProgress(`🛠️  Build modded app`);

  if (process.platform === "win32" && process.env.YM_USE_NPM === "1") {
    // Keep Bun for compilation when its Windows package installer fails with EBADF.
    await $`npm install --install-links --no-audit --no-fund`.cwd(buildModdedDir);
    await $`npx --yes electron-builder@26.0.12 --win nsis --x64`.cwd(buildModdedDir);
  } else {
    await $`bun install`.cwd(buildModdedDir);
    await $`bunx electron-builder`.cwd(buildModdedDir);
  }

  logProgress(`✔️   Done`);

  return progressArray;
}
