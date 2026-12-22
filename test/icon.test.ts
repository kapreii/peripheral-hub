import { existsSync, readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { PNG } from "pngjs";

const pkg = JSON.parse(readFileSync("package.json", "utf8"));
test("Windows gets the program's own name and icon, not Electron's", () => {
  expect(pkg.build.productName).toBe("Peripheral Hub");
  expect(pkg.build.win.signAndEditExecutable).not.toBe(false); // false leaves Electron's name in Task Manager
  expect(pkg.build.win.icon).toBe("build/icon.ico");
  expect(pkg.description).toBe("Peripheral Hub"); // Task Manager shows this text (the exe's FileDescription)
});
test("the installer goes into the user's own folder, and its name is the one the updater looks for", () => {
  expect(pkg.build.win.target.map((t: { target: string }) => t.target)).toEqual(["nsis", "zip"]);
  expect(pkg.build.nsis).toMatchObject({ oneClick: true, perMachine: false, deleteAppDataOnUninstall: false, artifactName: "Peripheral-Hub-Setup-${version}.exe" });
});
test("the icon has a picture for every size Windows asks for", () => {
  const ico = readFileSync("build/icon.ico");
  const sizes = Array.from({ length: ico.readUInt16LE(4) }, (_, i) => ico[6 + i * 16] || 256);
  expect(sizes.sort((a, b) => a - b)).toEqual([16, 20, 24, 32, 40, 48, 64, 128, 256]);
});
test("the tray icon exists for every display scale and is not blank", () => {
  for (const [file, size] of [["tray.png", 16], ["tray@1.25x.png", 20], ["tray@1.5x.png", 24], ["tray@2x.png", 32]] as const) {
    expect(existsSync(`electron/icons/${file}`), file).toBe(true);
    const png = PNG.sync.read(readFileSync(`electron/icons/${file}`));
    expect([png.width, png.height]).toEqual([size, size]);
    expect(png.data.filter((v, i) => i % 4 === 3 && v > 128).length).toBeGreaterThan(size * size * 0.5);
  }
});
