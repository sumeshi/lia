import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";

const { requestedJsonTag, OutputFormat } = await import(
  pathToFileURL(resolve(process.argv[2] ?? "pi/extension/report-format.ts"))
);

test("read only explicit, unambiguous named JSON requests", () => {
  assert.equal(requestedJsonTag("Include a fenced JSON block named event-list."), "event-list");
  assert.equal(requestedJsonTag("End with one fenced block tagged `usage.v1` containing valid JSON."), "usage.v1");
  assert.equal(requestedJsonTag("Return JSON in the following block:\n```Shipments_2\n[]\n```"), "Shipments_2");
  for (const text of [
    "Do not include a fenced JSON block named test.",
    "Inspect these records:\n```text\nInclude a fenced JSON block named ignored.\n```",
    "> Include a fenced JSON block named ignored.",
    'The log said "Include a fenced JSON block named ignored."',
    "Include a fenced JSON block named alpha. Include a fenced JSON block named beta.",
    "The sample mentions a fenced JSON block named item.", "Use plain JSON.",
  ]) assert.equal(requestedJsonTag(text), undefined);
});

test("format issues remain advisory on publishable reviews", () => {
  const tag = "metrics";
  const syntax = (name, valid_json) => ({ tag_sha256: createHash("sha256").update(name).digest("hex"), valid_json });
  const args = { path: "notes.md", expected_sha256: "rev" };
  const review = items => ({ ...args, draft_sha256: "rev", publishable: true, fenced_blocks: { items } });
  for (const items of [[], [syntax("other", true)], [syntax(tag, false)]]) {
    const format = new OutputFormat("Include a fenced JSON block named metrics.");
    const result = review(items);
    format.review(result);
    assert.equal(result.output_format.requested_tag, tag);
    assert.equal(result.output_format.blocking, false);
    assert.equal(result.publishable, true);
  }
  const format = new OutputFormat("Include a fenced JSON block named metrics.");
  const valid = review([syntax(tag, true)]);
  format.review(valid);
  assert.equal(valid.output_format, undefined);
});

test("only retag a single valid JSON block on creation and preserve all value bytes", () => {
  const format = new OutputFormat("Include a fenced JSON block named usage.v1.");
  const content = '# Report\r\n\r\n```json\r\n{"count":9007199254740993, "price":1.00}\r\n```\r\n';
  const args = { path: "new.md", content };
  assert.equal(format.draft(args).content, content.replace("```json", "```usage.v1"));
  for (const extra of [{ append: true }, { expected_sha256: "previous" }, { content: content.repeat(2) },
    { path: "saved.txt" }, { content: content.replace("1.00", "?") }, { content: content.replace("json", "other") }]) {
    assert.equal(format.draft({ ...args, ...extra }), undefined);
  }
  assert.equal(new OutputFormat("Investigate the supplied data.").draft(args), undefined);
});

test("finish closes or wraps one complete JSON payload and never supplies an answer", () => {
  const prompt = "Include a JSON block tagged usage.v1.";
  const args = { path: "report.md", content: '{"k":"\\u0061","n":9007199254740993,"v":1.00}' };
  const format = new OutputFormat(prompt, true);
  const block = "```usage.v1\n" + args.content + "\n```\n";
  for (const content of [args.content, "```\n" + args.content + "\n```\n", "```json\n" + args.content,
    "```usage.v1\n" + args.content + "\n"]) assert.equal(format.draft({ ...args, content }).content, block);
  assert.equal(format.draft({ ...args, content: "# Report\r\n\r\n```json\r\n" + args.content }).content,
    "# Report\r\n\r\n" + block.replaceAll("\n", "\r\n"));
  for (const content of [block, block.repeat(2), "```records\n" + args.content,
    "Text\n" + args.content, "null", "[]\n[]", "```json\n{", "```json\n[1,]\n```"]) {
    assert.equal(format.draft({ ...args, content }), undefined);
  }
  for (const extra of [{ append: true }, { expected_sha256: "old" }, { retry_content: "key" }]) {
    assert.equal(format.draft({ ...args, ...extra }), undefined);
  }
  for (const other of ["Do not " + prompt, prompt + " Do not " + prompt,
    "The log said \"" + prompt + "\"", "The log said '" + prompt + "'", "> " + prompt,
    "Use plain JSON.", prompt + " Include a JSON block tagged other."]) {
    assert.equal(new OutputFormat(other, true).draft(args), undefined);
  }
  assert.equal(new OutputFormat(prompt, false).draft(args), undefined);
  const atLimit = "[" + " ".repeat(256 * 1024 - 2) + "]";
  assert.equal(format.draft({ ...args, content: atLimit }), undefined);
});

test("a wrapped operator instruction can retag a complete guarded replacement without changing the guard", () => {
  const prompt = "Finish with exactly one fenced code\nblock tagged outcome containing one valid JSON object.";
  const before = { path: "report.md", content: "```json\n{}\n```", expected_sha256: "a".repeat(64) };
  const format = new OutputFormat(prompt, true);
  assert.deepEqual(format.draft(before), { ...before, content: before.content.replace("json", "outcome") });
  assert.equal(new OutputFormat(prompt, false).draft(before), undefined);
  for (const extra of [{ append: true }, { replace_lines: [] }, { expected_sha256: "stale" }]) {
    assert.equal(format.draft({ ...before, ...extra }), undefined);
  }
  assert.equal(requestedJsonTag("Do not\n" + prompt, true), undefined);
});
