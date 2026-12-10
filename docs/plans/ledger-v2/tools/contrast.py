# Contrast test for tokens.json: text roles 4.5:1, marks/controls 3:1, in every theme.
import json, sys, re
T = json.load(open(sys.argv[1]))
toks = {t["name"]: t["value"] for t in T["color"]["tokens"]}
themes = [t["id"] for t in T["color"]["themes"]]
def val(name, th):
    v = toks[name]; v = v.get(th, v[themes[0]]) if isinstance(v, dict) else v
    m = re.fullmatch(r"\{(.+)\}", v)
    return val(m.group(1), th) if m else v
def lum(h):
    h = h.lstrip("#")[:6]; c = [int(h[i:i+2], 16)/255 for i in (0, 2, 4)]
    c = [x/12.92 if x <= 0.03928 else ((x+0.055)/1.055)**2.4 for x in c]
    return 0.2126*c[0]+0.7152*c[1]+0.0722*c[2]
def ratio(a, b):
    la, lb = sorted([lum(a), lum(b)], reverse=True); return (la+0.05)/(lb+0.05)
grounds = ["color-bg", "color-surface", "color-surface-sunken"]
TEXT = [(t, g) for t in ["color-text", "color-text-muted", "color-accent-text", "color-rust-text", "color-danger-text", "color-cost-down-text", "color-cost-up-text"] for g in grounds]
TEXT += [("color-text", "color-accent-tint"), ("color-text", "color-surface-overlay"), ("color-text-muted", "color-surface-overlay"), ("color-accent-text", "color-accent-tint"),
         ("color-on-accent", "color-accent-fill"), ("color-danger-text", "color-danger-tint"), ("color-rust-text", "color-rust-tint"), ("color-text", "color-rust-tint"), ("color-text", "color-danger-tint"),
         ("color-json-key", "color-surface-sunken"), ("color-json-literal", "color-surface-sunken"), ("color-json-punct", "color-surface-sunken")]
MARKS = [(m, g) for m in ["color-border-strong", "color-accent", "color-rust", "color-focus", "color-cost-up", "color-cost-down", "color-cost-unknown"] + [f"color-series-{i}" for i in range(1, 9)] + [f"color-status-{s}" for s in ["success", "error", "interrupted", "denied", "unknown"]] for g in ["color-bg", "color-surface"]]
MARKS += [("color-border-strong","color-surface-overlay")] + [(f"color-status-{x}","color-accent-tint") for x in ["success","error","interrupted","denied"]]
# Meanings that must never share a value, and pairs that must differ in lightness (not hue alone).
GROUPS = {"status":["color-status-success","color-status-error","color-status-interrupted","color-status-denied"], "cost":["color-cost-up","color-cost-down"], "brand":["color-accent"]}
LIGHTNESS = [("color-cost-up","color-cost-down",1.6),("color-status-success","color-status-error",1.25)]
TEXT += [("color-on-accent","color-accent-fill-hover"),("color-on-accent","color-accent-fill-active")]
MARKS += [("color-danger-text","color-surface-sunken")]
PROMPT = [f"color-prompt-{x}" for x in ["identity","work","tools","style","yours","skills","memory","agents","workspace","other"]]
MARKS += [(p, g) for p in PROMPT for g in ["color-surface","color-bg"]]
fails = 0
for th in themes:
    vals = [val(p, th).lower() for p in PROMPT]
    if len(set(vals)) != len(vals): fails += 1; print(f"FAIL {th:5} two prompt categories share a color")
    seen = {}
    for g, names in GROUPS.items():
        for n in names:
            v = val(n, th).lower()
            if v in seen and seen[v][0] != g: fails += 1; print(f"FAIL {th:5} {n} shares {v} with {seen[v][1]}")
            seen.setdefault(v, (g, n))
    for a, b, need in LIGHTNESS:
        r = ratio(val(a, th), val(b, th))
        if r < need: fails += 1; print(f"FAIL {th:5} {a} vs {b} lightness {r:.2f} < {need}")
for th in themes:
    for pairs, need in ((TEXT, 4.5), (MARKS, 3.0)):
        for a, b in pairs:
            r = ratio(val(a, th), val(b, th))
            if r < need:
                fails += 1; print(f"FAIL {th:5} {a} on {b}: {r:.2f} < {need}")
# High contrast must reach AAA: 7:1 for text, 4.5:1 for marks and control edges.
if "contrast" in themes:
    for a in ["color-text","color-text-muted","color-accent-text","color-rust-text","color-danger-text","color-cost-down-text"]:
        for g in grounds:
            r = ratio(val(a,"contrast"), val(g,"contrast"))
            if r < 7: fails += 1; print(f"FAIL contrast AAA {a} on {g}: {r:.2f} < 7")
    for a,b in MARKS:
        r = ratio(val(a,"contrast"), val(b,"contrast"))
        if r < 4.5: fails += 1; print(f"FAIL contrast marks {a} on {b}: {r:.2f} < 4.5")
print("fails:", fails); sys.exit(1 if fails else 0)
