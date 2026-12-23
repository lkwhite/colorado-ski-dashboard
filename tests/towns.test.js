// What the starting point box makes of ZIP codes, towns and addresses. Run it with: node --test tests/towns.test.js
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const site = path.join(__dirname, "../site");
const data = JSON.parse(fs.readFileSync(path.join(site, "data/towns.json"), "utf8"));
const Towns = vm.runInNewContext(`${fs.readFileSync(path.join(site, "towns.js"), "utf8")}; Towns`, { Data: { file: async () => data } });
const names = (text) => [...Towns.find(text)].map((town) => town.name).sort();

test.before(() => Towns.load());

for (const [text, town] of [
  ["Frisco, CO", "Frisco, CO"], ["frisco co", "Frisco, CO"], ["Frisco Colorado", "Frisco, CO"], [" FRISCO , Co., USA", "Frisco, CO"],
  ["100 Main St, Frisco, CO", "Frisco, CO"], ["100 W Main Street Unit 5 Frisco Colorado", "Frisco, CO"], ["1200 Broadway, Denver, CO", "Denver, CO"],
  ["1200 Broadway Denver CO", "Denver, CO"], ["1 Ski Hill Rd, Breckenridge, Colorado, United States", "Breckenridge, CO"],
  ["Mt. Crested Butte, CO", "Mount Crested Butte, CO"], ["Copper Mountain", "Copper Mountain, CO"], ["Steamboat Springs", "Steamboat Springs, CO"],
  ["Denver", "Denver, CO"], ["100 Main St, Denver", "Denver, CO"], ["Chicago", "Chicago, IL"], ["Seattle", "Seattle, WA"], ["Park City, Utah", "Park City, UT"],
  ["Big Sky MT", "Big Sky, MT"], ["New York", "New York, NY"], ["Charleston, West Virginia", "Charleston, WV"], ["Fort Collins", "Fort Collins, CO"],
]) {
  test(`"${text}" is ${town}`, () => assert.deepStrictEqual(names(text), [town]));
}

test("a name in several states lists them all", () => {
  for (const text of ["Frisco", "100 Main St Frisco", "100 Main St, Frisco"]) assert.deepStrictEqual(names(text), ["Frisco, CO", "Frisco, NC", "Frisco, TX"]);
  assert.ok(names("Jackson").includes("Jackson, WY"));
});

test("St. Louis and Saint Louis are the same", () => {
  assert.strictEqual(names("St. Louis, MO").length, 1);
  assert.deepStrictEqual(names("St. Louis, MO"), names("saint louis missouri"));
});

test("a street without a town isn't taken for a town", () => {
  for (const text of ["1200 Broadway", "100 Main Street", "100 Main St, CO", "Nowhereville", "Nowhereville, CO", ",", "?"]) assert.deepStrictEqual(names(text), [], text);
});

test("a ZIP code is found alone or at the end of an address", () => {
  for (const text of ["80443", "80443-1234", "100 Main St, Frisco, CO 80443", "Frisco CO 80443 USA"]) assert.strictEqual(Towns.zipIn(text), "80443", text);
  for (const text of ["8044", "804433", "80443 Main St, Frisco", "Frisco"]) assert.strictEqual(Towns.zipIn(text), null, text);
});
