import { describe, expect, test } from "vitest";
import { latestWootingFirmware, parseListedVersions } from "../src/core/firmware-source.ts";

// Built from wooting.io/wootility/changelogs pages as fetched 2026-12-20:
// the newest stable (5.4.3) and 5.4.2 list no firmware; 5.4.0 has
// "Firmware 2.14.0" as an h2 heading.
const VERSIONS_BLOCK = `
<h3>Versions</h3><p>Latest Version</p>
<a href="/wootility/changelogs/5.4.3">v5.4.3 - Changelog in Wootility</a> Released: 25 November 2026
<p>Other Versions</p>
<a>v5.5.0-beta.3 - More reliable downloads and UI fixes</a> Released: 08 December 2026
<a>v5.4.2 - Wooting 80HE+ support</a> Released: 09 September 2026
<a>v5.4.1 - App Linking bug fix</a> Released: 13 July 2026
<a>v5.4.0 - App Linking, Guided Restore flow, Advanced Key presets</a> Released: 13 July 2026
<a>v5.4.0-beta.4 - Polishing up</a> Released: 11 July 2026
<a>v5.3.2 - Lekker Tikken Light Support</a> Released: 10 July 2026`;

const PAGES: Record<string, string> = {
  "5.4.0-beta.2": `<h2><strong>Firmware 2.14.0-beta.6</strong></h2>${VERSIONS_BLOCK}`,
  "5.4.3": `<h1>v5.4.3 - Changelog in Wootility</h1>${VERSIONS_BLOCK}`,
  "5.4.2": `<h1>v5.4.2 - Wooting 80HE+ support</h1>${VERSIONS_BLOCK}`,
  "5.4.1": `<h1>v5.4.1 - App Linking bug fix</h1>${VERSIONS_BLOCK}`,
  "5.4.0": `<h2><strong>Firmware 2.14.0</strong></h2><p><strong>Changes since 2.13.4</strong></p>${VERSIONS_BLOCK}`,
};

function site() {
  const fetched: string[] = [];
  const fetchText = async (url: string) => {
    const version = url.split("/changelogs/")[1];
    fetched.push(version);
    const page = PAGES[version];
    if (page === undefined) throw new Error(`404 ${url}`);
    return page;
  };
  return { fetched, fetchText };
}

describe("parseListedVersions", () => {
  test("lists stable versions newest first, skipping betas", () => {
    expect(parseListedVersions(VERSIONS_BLOCK)).toEqual(["5.4.3", "5.4.2", "5.4.1", "5.4.0", "5.3.2"]);
  });
});

describe("latestWootingFirmware", () => {
  test("walks back from the latest stable release to the first firmware line", async () => {
    const { fetched, fetchText } = site();
    const result = await latestWootingFirmware(fetchText);
    expect(result).toEqual({ firmware: "2.14.0", wootility: "5.4.0", url: "https://wooting.io/wootility/changelogs/5.4.0" });
    expect(fetched).toEqual(["5.4.0-beta.2", "5.4.3", "5.4.2", "5.4.1", "5.4.0"]);
  });

  test("gives up after the fetch budget instead of crawling forever", async () => {
    const fetchText = async () => `<p>Latest Version</p><a>v9.0.0 - x</a>${VERSIONS_BLOCK.replace(/Firmware/g, "")}`;
    const result = await latestWootingFirmware(fetchText, { maxPages: 3 });
    expect(result.firmware).toBeNull();
  });

  test("a network failure on the first page reports no firmware rather than throwing", async () => {
    const result = await latestWootingFirmware(async () => { throw new Error("offline"); });
    expect(result.firmware).toBeNull();
    expect(result.error).toMatch(/offline/);
  });
});
