# PrismSide Design System

A calm, reading-first design system crafted for narrow browser side panels (`340px–520px`) with full CJK typography support and multi-theme customization.

## Visual Direction
- **Quiet reading-first shell**: Default `Pure Minimal` theme pairs a crisp neutral canvas (`#fafafa`) and elevated white surfaces (`#ffffff`) with subtle tonal fills (`#f3f4f6` / `#e7e9ed`), complemented by 10 curated light and dark Theme Studio presets (`Pure Minimal`, `Warm Paper`, `Ocean Slate`, `Sakura Mist`, `Obsidian Ink`, etc.).
- **Ink & contrast hierarchy**: High-legibility charcoal ink (`#17191c`) with muted (`#586069`) and subtle (`#8c959f`) secondary tiers; primary actions use deep graphite (`#181a1f`) while accent tokens (`#0f766e` default teal, or user-defined hex with automatic WCAG foreground contrast calculation) highlight active badges, context chips, and Agent indicators.
- **Hairline discipline**: 1px soft hairlines (`#e3e6ea`, `#eef0f3`) separate surfaces cleanly without heavy borders; subtle shadows are reserved for floating popovers, modals, and the composer focus ring.
- **Customizable craft**: Users can adjust surface material (`glass` / `crisp` / `minimal`), corner radius (`sharp` / `balanced` / `rounded`), typography style (`modern` / `editorial` / `mono`), font size (`sm` / `md` / `lg`), ambient glow, custom accent color, and local wallpaper overlay.

## Typography (CJK Adapted)
- **Interface Sans** (`--font-sans`): `"Segoe UI Variable Text", "Inter", "PingFang SC", "HarmonyOS Sans SC", "MiSans", "Noto Sans SC", "Microsoft YaHei UI", system-ui, sans-serif` — body at `14px` with `line-height: 1.68` and `tabular-nums`.
- **Editorial Serif** (`--font-serif`): `"Source Han Serif SC", "Noto Serif SC", "Songti SC", "Segoe UI Variable Display", "PingFang SC", sans-serif` — optional serif heading voice.
- **Code Mono** (`--font-mono`): `"JetBrains Mono", "Cascadia Code", ui-monospace, SFMono-Regular, Consolas, monospace` — used for code blocks, model IDs, and technical identifiers.

## Radii & Layout Rules
- **Narrow-rail ergonomics**: Every popover, segmented control, settings row, and inline card is tested at `420×820` with zero horizontal overflow.
- **Crisp interaction boundaries**: UI chrome and buttons suppress accidental text selection and stray Caret Browsing (`F7`) cursors (`user-select: none; caret-color: transparent`), while message bodies, code blocks, reasoning panels, and diagnostic notices remain cleanly selectable for copying.
- **Vector consistency**: All iconography uses `lucide-react` at a uniform `1.65px` stroke width.
- **Shadow DOM isolation**: All in-page injected surfaces (selection toolbar, inline quick-answer popup, edge radial dock, region cropper) live inside isolated Shadow DOM roots synced with active theme tokens.
