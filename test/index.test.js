import test from "node:test";
import assert from "node:assert/strict";
import { validatePassword, validateAlias, decideForward } from "../src/index.js";

test("password policy requires length and character classes", () => {
  assert.match(validatePassword("short"), /10/);
  assert.match(validatePassword("alllowercase1!"), /大写/);
  assert.match(validatePassword("ALLUPPERCASE1!"), /小写/);
  assert.match(validatePassword("NoDigitsHere!"), /数字/);
  assert.match(validatePassword("NoSymbol123"), /符号/);
  assert.equal(validatePassword("GoodPass123!"), "");
});

test("alias validation", () => {
  assert.equal(validateAlias("github"), "");
  assert.equal(validateAlias("bank-01"), "");
  assert.notEqual(validateAlias("-bad"), "");
  assert.notEqual(validateAlias("bad name"), "");
});

test("forward decision uses enabled aliases and catch-all policy", () => {
  const aliases = [
    { name: "github", target: "me@example.com", enabled: true },
    { name: "old", target: "me@example.com", enabled: false },
  ];
  assert.deepEqual(
    decideForward({ aliases, settings: { catchAllPolicy: "reject" }, recipient: "github+tag@domain.com" }),
    { action: "forward", target: "me@example.com", alias: "github" },
  );
  assert.equal(
    decideForward({ aliases, settings: { catchAllPolicy: "reject" }, recipient: "old@domain.com" }).action,
    "reject",
  );
  assert.deepEqual(
    decideForward({
      aliases,
      settings: { catchAllPolicy: "default", defaultTarget: "default@example.com" },
      recipient: "unknown@domain.com",
    }),
    { action: "forward", target: "default@example.com", alias: "unknown" },
  );
});
