// Reads a recipe web page and returns its name, ingredient lines and total time.
// Most recipe sites publish this as schema.org "Recipe" JSON-LD for search engines.
// Only signed-in members of a family can use it. Also returns the steps, for the clean recipe view.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });

// ISO 8601 duration (PT1H30M) to minutes
function minutes(d: unknown): number | null {
  if (typeof d !== "string") return null;
  const m = d.match(/P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?/i);
  if (!m) return null;
  const v = (+(m[1] || 0)) * 1440 + (+(m[2] || 0)) * 60 + (+(m[3] || 0));
  return v || null;
}
const isRecipe = (o: any) => o && (o["@type"] === "Recipe" || (Array.isArray(o["@type"]) && o["@type"].includes("Recipe")));
function findRecipe(o: any): any {
  if (!o || typeof o !== "object") return null;
  if (Array.isArray(o)) { for (const x of o) { const r = findRecipe(x); if (r) return r; } return null; }
  if (isRecipe(o)) return o;
  for (const k of ["@graph", "mainEntity", "itemListElement"]) { const r = findRecipe(o[k]); if (r) return r; }
  return null;
}
const decode = (s: string) => s.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;|&#039;|&apos;/g, "'")
  .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).trim();
function blockedHost(h: string) {
  return /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|0\.|\[?::1\]?$)/i.test(h) || h.endsWith(".internal") || h.endsWith(".local");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "Use POST" }, 405);

  const auth = req.headers.get("Authorization") || "";
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } } });
  const { data: fam } = await sb.rpc("my_household");
  if (!fam) return json({ error: "Not signed in to a family" }, 401);

  let url: URL;
  try { url = new URL((await req.json()).url); } catch { return json({ error: "That doesn't look like a link" }, 400); }
  if (!/^https?:$/.test(url.protocol) || blockedHost(url.hostname)) return json({ error: "That link can't be opened" }, 400);

  let html = "";
  try {
    const r = await fetch(url, {
      headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36", "Accept": "text/html" },
      redirect: "follow", signal: AbortSignal.timeout(12000),
    });
    if (!r.ok) return json({ error: "The site answered " + r.status, url: url.href }, 200);
    html = (await r.text()).slice(0, 3_000_000);
  } catch { return json({ error: "Couldn't reach that site", url: url.href }, 200); }

  let recipe: any = null;
  for (const m of html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try { recipe = findRecipe(JSON.parse(m[1].trim())); } catch { /* skip bad blocks */ }
    if (recipe) break;
  }
  const og = html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i)?.[1]
    || html.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1] || "";
  if (!recipe) return json({ url: url.href, name: decode(og), ingredients: [], minutes: null, found: false });

  const ing = (Array.isArray(recipe.recipeIngredient) ? recipe.recipeIngredient : Array.isArray(recipe.ingredients) ? recipe.ingredients : [])
    .map((x: unknown) => decode(String(x))).filter(Boolean).slice(0, 60);
  const mins = minutes(recipe.totalTime) ?? ((minutes(recipe.prepTime) || 0) + (minutes(recipe.cookTime) || 0) || null);
  // steps come as text, a list of strings, HowToStep objects, or HowToSection groups of steps
  const steps: string[] = [];
  const walk = (x: any) => {
    if (!x) return;
    if (typeof x === "string") { decode(x).split(/\n+/).map((t) => t.trim()).filter(Boolean).forEach((t) => steps.push(t)); return; }
    if (Array.isArray(x)) { x.forEach(walk); return; }
    if (typeof x === "object") {
      if (x.itemListElement) { if (x.name) steps.push(decode(String(x.name)) + ":"); walk(x.itemListElement); return; }
      if (x.text) { steps.push(decode(String(x.text))); return; }
      if (x.name) steps.push(decode(String(x.name)));
    }
  };
  walk(recipe.recipeInstructions);
  return json({ url: url.href, name: decode(String(recipe.name || og)), ingredients: ing, steps: steps.filter(Boolean).slice(0, 80), minutes: mins, found: true });
});
