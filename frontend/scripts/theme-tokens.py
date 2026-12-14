#!/usr/bin/env python3
"""Generate the dark theme from the light stylesheet.

Every literal colour in src/styles.css (outside the always-dark video player) is replaced by a
custom property.  Light values stay exactly as designed; dark values are derived by inverting
OKLab lightness with a curve tuned for this palette (hue kept, chroma clipped to sRGB) and can be
overridden by hand in DARK_OVERRIDES.  Re-run after adding colours:  python3 scripts/theme-tokens.py
"""
import math, re, sys
from pathlib import Path

CSS = Path(__file__).resolve().parent.parent / 'src' / 'styles.css'
START, END = '/* theme-tokens:start */', '/* theme-tokens:end */'
# Hand-picked dark values: elevation (page darker than cards) and validated chart colours.
DARK_OVERRIDES = {
    'ffffff': '#17221d', 'f7f8f5': '#111a16', '36844a': '#45ad6b', 'b8860b': '#d9a521',
    '7d8790': '#a5aeb6', 'a0623a': '#cf8a5c', '8a5a12': '#e5b25d', '2f6b3f': '#7fcf95',
}
# Brand panels that keep their light-theme colours in dark mode (the deep green hero).
LIGHT_ISLANDS = ['.hero', '.resume-card']
KEEP_SELECTOR = re.compile(r'player|video-stage|kbd|lightbox|::backdrop|overlay')
HEX = re.compile(r'#([0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b')

def norm(h):
    h = h.lower()
    if len(h) == 3: h = ''.join(c * 2 for c in h)
    return h

def to_lin(c): return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
def from_lin(c): return 12.92 * c if c <= 0.0031308 else 1.055 * c ** (1 / 2.4) - 0.055

def oklab(rgb):
    r, g, b = (to_lin(x / 255) for x in rgb)
    l = (0.4122214708*r + 0.5363325363*g + 0.0514459929*b) ** (1/3)
    m = (0.2119034982*r + 0.6806995451*g + 0.1073969566*b) ** (1/3)
    s = (0.0883024619*r + 0.2817188376*g + 0.6299787005*b) ** (1/3)
    return (0.2104542553*l + 0.7936177850*m - 0.0040720468*s,
            1.9779984951*l - 2.4285922050*m + 0.4505937099*s,
            0.0259040371*l + 0.7827717662*m - 0.8086757660*s)

def rgb_from(L, a, b):
    l = (L + 0.3963377774*a + 0.2158037573*b) ** 3
    m = (L - 0.1055613458*a - 0.0638541728*b) ** 3
    s = (L - 0.0894841775*a - 1.2914855480*b) ** 3
    lin = (4.0767416621*l - 3.3077115913*m + 0.2309699292*s,
           -1.2684380046*l + 2.6097574011*m - 0.3413193965*s,
           -0.0041960863*l - 0.7034186147*m + 1.7076147010*s)
    return [from_lin(c) for c in lin]

CURVE = [(0, .97), (.25, .93), (.35, .89), (.5, .78), (.6, .68), (.75, .5), (.85, .38),
         (.93, .31), (.97, .285), (1, .26)]

def dark(h):
    if h[:6] in DARK_OVERRIDES and len(h) == 6: return DARK_OVERRIDES[h]
    rgb = [int(h[i:i+2], 16) for i in (0, 2, 4)]
    L, a, b = oklab(rgb)
    if len(h) == 8 and L < 0.5: return '#' + h  # translucent shadows and scrims stay dark
    for (x0, y0), (x1, y1) in zip(CURVE, CURVE[1:]):
        if x0 <= L <= x1:
            nl = y0 + (y1 - y0) * (L - x0) / (x1 - x0); break
    C, hue = math.hypot(a, b), math.atan2(b, a)
    C *= 0.85 if nl < 0.45 else 1  # dark fills read calmer with a little less chroma
    while True:
        out = rgb_from(nl, C * math.cos(hue), C * math.sin(hue))
        if all(-1e-4 <= v <= 1.0001 for v in out) or C < 1e-4: break
        C *= 0.95
    hexed = ''.join(f'{round(min(1, max(0, v)) * 255):02x}' for v in out)
    return '#' + hexed + (h[6:] if len(h) == 8 else '')

def luminance(hexv):
    def f(c):
        c /= 255
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    r, g, b = (int(hexv[i:i+2], 16) for i in (1, 3, 5))
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)

def contrast(a, b):
    hi, lo = sorted((luminance(a), luminance(b)), reverse=True)
    return (hi + 0.05) / (lo + 0.05)

def with_lightness(hexv, delta):
    rgb = [int(hexv[i:i+2], 16) for i in (1, 3, 5)]
    L, a, b = oklab(rgb)
    out = rgb_from(min(1, max(0, L + delta)), a, b)
    return '#' + ''.join(f'{round(min(1, max(0, v)) * 255):02x}' for v in out)

# Text must reach WCAG AA (4.5:1) on the tinted panels it sits on, not only on pure white.
LIGHT_TEXT_ON, DARK_TEXT_ON, AA = '#e9eddd', '#2a2d26', 4.6
# Mid-tone text that sits on a dark brand fill rather than on a light panel (.hero p on --green).
TEXT_ON_FILL = {'a4bcb0': '173e35'}

def readable(value, background, step):
    while contrast(value, background) < AA:
        value = with_lightness(value, step)
    return value

def text_pair(h):
    """Light and dark values for a colour used as text."""
    light = '#' + h[:6]
    if h in TEXT_ON_FILL:
        fill = TEXT_ON_FILL[h]
        return readable(light, '#' + fill, 0.01), readable(dark(h)[:7], dark(fill)[:7], -0.01)
    if oklab([int(h[i:i+2], 16) for i in (0, 2, 4)])[0] > 0.84:
        return light, dark(h)  # light text on a dark fill (buttons, player): already designed
    return readable(light, LIGHT_TEXT_ON, -0.01), readable(dark(h)[:7], DARK_TEXT_ON, 0.01)

def main():
    css = CSS.read_text()
    if START in css:  # restore the literal light colours, then regenerate
        block = css[css.index(START):css.index(END) + len(END)]
        css = css.replace(block, '').rstrip() + '\n'
        css = re.sub(r'var\(--[ct]-([0-9a-f]+)\)', lambda m: '#' + m.group(1), css)
    used, text, out, selector = {}, {}, [], ''
    for line in css.split('\n'):
        stripped = line.strip()
        if stripped.endswith('{'): selector = stripped
        keep = bool(KEEP_SELECTOR.search(selector))
        if not keep and ':' in stripped and not stripped.endswith('{'):
            is_text = re.match(r'color\s*:', stripped) is not None
            def sub(m):
                h = norm(m.group(1))
                if is_text and len(h) == 6:
                    text[h] = True
                    return f'var(--t-{h})'
                used[h] = True
                return f'var(--c-{h})'
            line = HEX.sub(sub, line)
        out.append(line)
    css = '\n'.join(out)
    pairs = {h: text_pair(h) for h in sorted(text)}
    lightv = '\n'.join([f'  --c-{h}: #{h};' for h in sorted(used)] +
                       [f'  --t-{h}: {pairs[h][0]};' for h in sorted(text)])
    darkv = '\n'.join([f'  --c-{h}: {dark(h)};' for h in sorted(used)] +
                      [f'  --t-{h}: {pairs[h][1]};' for h in sorted(text)])
    root = css[css.index(':root {'):]
    root = root[:root.index('}')]
    aliases = '\n'.join(l for l in root.split('\n') if re.match(r'\s*--[\w-]+:\s*var\(--[ct]-', l))
    island = (f":root[data-theme='dark'] :is({', '.join(LIGHT_ISLANDS)}) {{\n{lightv}\n{aliases}\n}}\n")
    block = (f"{START}\n/* Generated by scripts/theme-tokens.py: edit DARK_OVERRIDES there, not here.\n"
             f"   --c-* are fills and borders; --t-* are text colours raised to WCAG AA where needed. */\n"
             f":root {{\n{lightv}\n}}\n:root[data-theme='dark'] {{\n  color-scheme: dark;\n{darkv}\n}}\n{island}{END}\n")
    css = css.replace('\n* {\n', '\n' + block + '* {\n', 1)
    CSS.write_text(css)
    changed = sum(1 for h in pairs if pairs[h][0] != '#' + h)
    print(f'{len(used)} fill colours, {len(text)} text colours ({changed} darkened for contrast)')

if __name__ == '__main__':
    main()
