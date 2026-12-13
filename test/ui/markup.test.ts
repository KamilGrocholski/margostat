import { describe, expect, test } from "bun:test";
import { composeMarkup } from "@/src/ui/markup.ts";

describe("composed markup", () => {
  test("escapes every value and keeps every literal", () => {
    expect(composeMarkup`<td title="${'a"b'}">${"<script>&'"}</td>`.html).toBe('<td title="a&quot;b">&lt;script&gt;&amp;&#39;</td>');
  });

  test("takes composed markup as it is, alone or in a list", () => {
    const cell = composeMarkup`<td>${"1 & 2"}</td>`;
    expect(composeMarkup`<tr>${cell}</tr>`.html).toBe("<tr><td>1 &amp; 2</td></tr>");
    expect(composeMarkup`<tr>${[cell, cell]}</tr>`.html).toBe("<tr><td>1 &amp; 2</td><td>1 &amp; 2</td></tr>");
    expect(composeMarkup`<p></p>`.html).toBe("<p></p>");
  });
});
